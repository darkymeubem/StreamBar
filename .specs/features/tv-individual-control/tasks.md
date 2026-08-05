# Controle Individual por TV — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir parar/iniciar o mpv em uma TV específica via MQTT sem afetar o stream global.

**Architecture:** Backend publica `tv/{id}/command` via MQTT; agent assina e gerencia mpv localmente. Novo stream global envia `start` para todas as TVs conhecidas. Estado reflete na UI via Socket.io sem polling.

**Tech Stack:** Node.js + TypeScript + Express (backend), MQTT (paho/mqtt.js), Python 3.11 (tv-agent), React + Tailwind (frontend)

---

## Mapa de arquivos

| Arquivo | Ação |
|---|---|
| `server/src/types/index.ts` | Modificar — adicionar `MqttCommandPayload` |
| `server/src/services/mqtt.ts` | Modificar — guardar referência ao client, expor `publish()` |
| `server/src/routes/tv.ts` | Criar — rotas `POST /api/tv/:id/stop` e `/start` |
| `server/src/index.ts` | Modificar — registrar `tvRouter` |
| `server/src/routes/source.ts` | Modificar — publicar start para todas as TVs ao iniciar stream |
| `tv-agent/agent.py` | Modificar — assinar command topic, handle stop/start mpv |
| `client-setup/mock-agent.js` | Modificar — assinar command topic, simular estado |
| `client/src/components/TVCard.tsx` | Modificar — botões ■/▶ com loading state |

---

## Task 1: Tipo e método publish no MqttService

**Files:**
- Modify: `server/src/types/index.ts`
- Modify: `server/src/services/mqtt.ts`

- [ ] **Step 1: Adicionar `MqttCommandPayload` em `server/src/types/index.ts`**

Acrescenta ao final do arquivo (após `MqttMetricsPayload`):

```typescript
export interface MqttCommandPayload {
  action: 'stop' | 'start';
}
```

- [ ] **Step 2: Refatorar `MqttService` para guardar referência ao client e expor `publish()`**

Substitui a classe inteira em `server/src/services/mqtt.ts`:

```typescript
import mqtt from 'mqtt';
import { upsert } from './tv-store';
import { telemetryBus } from './bus';
import { insertMetric, insertEvent } from './db';
import { MqttStatusPayload, MqttMetricsPayload } from '../types/index';

const BROKER_URL = process.env.MQTT_BROKER ?? 'mqtt://localhost:1883';

function ts(): string { return new Date().toISOString(); }

class MqttService {
  private client: mqtt.MqttClient | null = null;

  publish(topic: string, payload: object): void {
    this.client?.publish(topic, JSON.stringify(payload));
  }

  connect(): void {
    const client = mqtt.connect(BROKER_URL, {
      reconnectPeriod: 3000,
      connectTimeout: 10000,
    });

    this.client = client;

    client.on('connect', () => {
      console.log(`[${ts()}] [MqttService] conectado a ${BROKER_URL}`);
      client.subscribe(['tv/+/status', 'tv/+/metrics'], (err) => {
        if (err) {
          console.error(`[${ts()}] [MqttService] [ERRO] -> subscribe: ${err.message}`);
        }
      });
    });

    client.on('message', (topic: string, payload: Buffer) => {
      const parts = topic.split('/');
      if (parts.length !== 3) return;
      const id = parts[1];
      const type = parts[2];

      try {
        const data: unknown = JSON.parse(payload.toString());

        if (type === 'status') {
          const p = data as MqttStatusPayload;
          const wasOnline = upsert(id, {}).status === 'online';
          const state = upsert(id, { status: 'online', isStreaming: Boolean(p.isStreaming) });
          telemetryBus.emit('tv:update', state);
          if (!wasOnline) void insertEvent(id, 'tv:online');
        } else if (type === 'metrics') {
          const p = data as MqttMetricsPayload;
          const cpu = Number(p.cpu);
          const temperature = Number(p.temperature);
          const state = upsert(id, { cpu, temperature });
          telemetryBus.emit('tv:update', state);
          void insertMetric(id, cpu, temperature);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[${ts()}] [MqttService] [ERRO] -> parse "${topic}": ${msg}`);
      }
    });

    client.on('error', (err: Error) => {
      console.error(`[${ts()}] [MqttService] [ERRO] -> ${err.message}`);
    });

    client.on('reconnect', () => {
      console.log(`[${ts()}] [MqttService] tentando reconectar...`);
    });

    client.on('offline', () => {
      console.log(`[${ts()}] [MqttService] broker inacessível`);
    });
  }
}

export const mqttService = new MqttService();
```

- [ ] **Step 3: Verificar compilação**

```bash
cd server && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 4: Commit**

```bash
git add server/src/types/index.ts server/src/services/mqtt.ts
git commit -m "feat(mqtt): expor publish() para envio de comandos às TVs"
```

---

## Task 2: Criar rota `POST /api/tv/:id/stop` e `/start`

**Files:**
- Create: `server/src/routes/tv.ts`

- [ ] **Step 1: Criar `server/src/routes/tv.ts`**

```typescript
import { Router, Request, Response } from 'express';
import { getAll } from '../services/tv-store';
import { mqttService } from '../services/mqtt';

const router = Router();

function ts(): string { return new Date().toISOString(); }

router.post('/:id/stop', (req: Request, res: Response): void => {
  const { id } = req.params;
  const tv = getAll().find(t => t.id === id);
  if (!tv) {
    res.status(404).json({ error: 'TV não encontrada' });
    return;
  }
  if (tv.status === 'offline') {
    res.status(409).json({ error: 'TV offline' });
    return;
  }
  mqttService.publish(`tv/${id}/command`, { action: 'stop' });
  console.log(`[${ts()}] [TVRoute] stop → ${id}`);
  res.json({ ok: true });
});

router.post('/:id/start', (req: Request, res: Response): void => {
  const { id } = req.params;
  const tv = getAll().find(t => t.id === id);
  if (!tv) {
    res.status(404).json({ error: 'TV não encontrada' });
    return;
  }
  if (tv.status === 'offline') {
    res.status(409).json({ error: 'TV offline' });
    return;
  }
  mqttService.publish(`tv/${id}/command`, { action: 'start' });
  console.log(`[${ts()}] [TVRoute] start → ${id}`);
  res.json({ ok: true });
});

export default router;
```

- [ ] **Step 2: Verificar compilação**

```bash
cd server && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 3: Commit**

```bash
git add server/src/routes/tv.ts
git commit -m "feat(routes): POST /api/tv/:id/stop e /start"
```

---

## Task 3: Registrar tvRouter no servidor

**Files:**
- Modify: `server/src/index.ts`

- [ ] **Step 1: Adicionar import e rota em `server/src/index.ts`**

Adiciona o import após os imports existentes:

```typescript
import tvRouter from './routes/tv';
```

Adiciona o `app.use` após `app.use('/api/search', searchRouter)`:

```typescript
app.use('/api/tv', tvRouter);
```

- [ ] **Step 2: Verificar compilação**

```bash
cd server && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 3: Testar manualmente**

Com o servidor e o mock-agent rodando, executar:

```bash
# Verifica rota de TV existente
curl -s -X POST http://localhost:3000/api/tv/tv-notebook/stop
# Esperado: {"ok":true}

# Verifica TV inexistente
curl -s -X POST http://localhost:3000/api/tv/nao-existe/stop
# Esperado: {"error":"TV não encontrada"}
```

E no terminal do mock-agent, verificar se aparece:
```
[MockAgent] Comando recebido: stop
```

- [ ] **Step 4: Commit**

```bash
git add server/src/index.ts
git commit -m "feat(server): registrar tvRouter em /api/tv"
```

---

## Task 4: Publicar start para todas as TVs ao iniciar stream global

**Files:**
- Modify: `server/src/routes/source.ts`

- [ ] **Step 1: Adicionar imports em `server/src/routes/source.ts`**

Adiciona ao bloco de imports existente:

```typescript
import { getAll } from '../services/tv-store';
import { mqttService } from '../services/mqtt';
```

- [ ] **Step 2: Publicar start após iniciar stream bem-sucedido**

Localiza o bloco que chama `ffmpegService.startYouTube` ou `ffmpegService.startIPTV` e adiciona o broadcast logo após, antes do `res.status(200)`:

```typescript
    if (source.type === 'youtube') {
      ffmpegService.startYouTube(source.url);
    } else {
      ffmpegService.startIPTV(source.url);
    }

    // Notifica todas as TVs para reconectar ao novo stream
    for (const tv of getAll()) {
      mqttService.publish(`tv/${tv.id}/command`, { action: 'start' });
    }

    void insertEvent(null, 'stream:start', { type: source.type, url: source.url });
    res.status(200).json({ ok: true, type: source.type, url: source.url });
```

- [ ] **Step 3: Verificar compilação**

```bash
cd server && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/source.ts
git commit -m "feat(source): broadcast start a todas as TVs ao iniciar stream global"
```

---

## Task 5: TV Agent — assinar command topic e gerenciar mpv

**Files:**
- Modify: `tv-agent/agent.py`

- [ ] **Step 1: Adicionar import `subprocess` e constante `STREAM_URL`**

Adiciona `subprocess` ao bloco de imports existente:

```python
import subprocess
```

Adiciona a constante após a definição de `MQTT_PORT`:

```python
STREAM_URL    = os.environ.get("STREAM_URL", f"tcp://{MQTT_HOST}:1234")
TOPIC_COMMAND = f"tv/{TV_ID}/command"
```

- [ ] **Step 2: Adicionar função `handle_command()`**

Adiciona após a função `get_temperature()`:

```python
def handle_command(payload: dict) -> None:
    action = payload.get("action")
    if action == "stop":
        subprocess.run(["pkill", "-f", "mpv"], check=False)
        log.info("mpv encerrado por comando remoto")
    elif action == "start":
        subprocess.Popen(
            ["mpv", STREAM_URL, "--demuxer-max-bytes=500K", "--fullscreen"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        log.info(f"mpv iniciado por comando remoto — {STREAM_URL}")
```

- [ ] **Step 3: Assinar `TOPIC_COMMAND` e despachar handler**

Dentro de `build_client()`, adiciona subscrição ao conectar. Substitui a função `build_client()` inteira:

```python
def build_client() -> mqtt.Client:
    client = mqtt.Client(client_id=f"tv-agent-{TV_ID}")

    def on_connect(c, _userdata, _flags, rc):
        if rc == 0:
            log.info(f"Conectado ao broker {MQTT_HOST}:{MQTT_PORT}")
            c.subscribe(TOPIC_COMMAND)
        else:
            log.warning(f"Falha na conexão MQTT (rc={rc})")

    def on_disconnect(c, _userdata, rc):
        if rc != 0:
            log.warning("Desconectado inesperadamente — reconectando...")

    def on_message(_c, _userdata, msg):
        try:
            payload = json.loads(msg.payload.decode())
            handle_command(payload)
        except Exception as e:
            log.error(f"Erro ao processar comando: {e}")

    client.on_connect    = on_connect
    client.on_disconnect = on_disconnect
    client.on_message    = on_message
    client.reconnect_delay_set(min_delay=3, max_delay=30)
    return client
```

- [ ] **Step 4: Verificar sintaxe**

```bash
cd tv-agent && python -m py_compile agent.py && echo "OK"
```

Esperado: `OK`

- [ ] **Step 5: Commit**

```bash
git add tv-agent/agent.py
git commit -m "feat(tv-agent): assinar tv/{id}/command e gerenciar mpv remotamente"
```

---

## Task 6: Mock Agent — assinar command topic e simular estado

**Files:**
- Modify: `client-setup/mock-agent.js`

- [ ] **Step 1: Substituir o arquivo `client-setup/mock-agent.js` inteiro**

```javascript
/**
 * StreamBar — Mock TV Agent (Windows)
 * Simula o tv-agent Python para testes no Windows.
 * Publica status e métricas via MQTT a cada 5s.
 * Assina tv/{TV_ID}/command e simula stop/start do mpv.
 *
 * Uso:
 *   node mock-agent.js [IP_SERVIDOR] [TV_ID]
 */

const path = require('path');
const os   = require('os');

let mqtt;
try {
  mqtt = require('mqtt');
} catch {
  mqtt = require(path.join(__dirname, '..', 'server', 'node_modules', 'mqtt'));
}

const SERVER_IP = process.argv[2] || 'localhost';
const TV_ID     = process.argv[3] || 'tv-notebook';
const BROKER    = `mqtt://${SERVER_IP}:1883`;
const INTERVAL  = 5000;

let simulatedStreaming = true;

console.log(`\n[MockAgent] TV_ID=${TV_ID}  Broker=${BROKER}\n`);

const client = mqtt.connect(BROKER, { reconnectPeriod: 3000 });

client.on('connect', () => {
  console.log(`[MockAgent] Conectado ao broker`);
  client.subscribe(`tv/${TV_ID}/command`);
  publish();
  setInterval(publish, INTERVAL);
});

client.on('message', (_topic, message) => {
  try {
    const { action } = JSON.parse(message.toString());
    console.log(`[MockAgent] Comando recebido: ${action}`);
    simulatedStreaming = action === 'start';
  } catch {
    console.error('[MockAgent] Payload de comando inválido');
  }
});

client.on('error', (err) => {
  console.error(`[MockAgent] Erro MQTT: ${err.message}`);
});

client.on('reconnect', () => {
  console.log(`[MockAgent] Reconectando...`);
});

function getCpu() {
  const cpus  = os.cpus();
  const total = cpus.reduce((acc, c) => {
    const t = Object.values(c.times).reduce((a, b) => a + b, 0);
    return { idle: acc.idle + c.times.idle, total: acc.total + t };
  }, { idle: 0, total: 0 });
  return Math.round((1 - total.idle / total.total) * 100);
}

function publish() {
  const status = {
    status:      'online',
    isStreaming: simulatedStreaming,
    timestamp:   Date.now(),
  };

  const metrics = {
    cpu:         getCpu(),
    temperature: Math.round(45 + Math.random() * 15),
  };

  client.publish(`tv/${TV_ID}/status`,  JSON.stringify(status));
  client.publish(`tv/${TV_ID}/metrics`, JSON.stringify(metrics));

  console.log(`[MockAgent] Publicado — CPU: ${metrics.cpu}%  Temp: ${metrics.temperature}°C  Streaming: ${simulatedStreaming}`);
}
```

- [ ] **Step 2: Testar manualmente**

Com mock-agent rodando, publicar um comando stop no broker:

```bash
mosquitto_pub -h localhost -t "tv/tv-notebook/command" -m '{"action":"stop"}'
```

Esperado no terminal do mock-agent:
```
[MockAgent] Comando recebido: stop
[MockAgent] Publicado — ... Streaming: false
```

- [ ] **Step 3: Commit**

```bash
git add client-setup/mock-agent.js
git commit -m "feat(mock-agent): assinar command topic e simular stop/start"
```

---

## Task 7: Frontend — botões ■/▶ no TVCard

**Files:**
- Modify: `client/src/components/TVCard.tsx`

- [ ] **Step 1: Substituir `client/src/components/TVCard.tsx` inteiro**

```tsx
import { useState } from 'react';
import type { TVState } from '../types';

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="h-[3px] rounded-full bg-surface-2 overflow-hidden">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  );
}

function metricColor(v: number, warn: number, crit: number) {
  if (v >= crit) return '#DC2626';
  if (v >= warn) return '#D97706';
  return '#16A34A';
}

export function TVCard({ tv }: { tv: TVState }) {
  const online    = tv.status === 'online';
  const streaming = tv.isStreaming && online;
  const [loading, setLoading] = useState<'stop' | 'start' | null>(null);

  async function sendCommand(action: 'stop' | 'start') {
    setLoading(action);
    try {
      await fetch(`/api/tv/${tv.id}/${action}`, { method: 'POST' });
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className={['card p-4 flex flex-col gap-4 transition-all duration-400', !online ? 'opacity-50' : ''].join(' ')}
         style={streaming ? { borderColor: 'rgba(219,39,119,0.4)', boxShadow: '0 2px 12px rgba(219,39,119,0.08)' } : undefined}>

      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-sans font-bold text-sm text-text uppercase tracking-wide">{tv.id}</span>
        <div className="flex items-center gap-1.5">
          <span className={['w-1.5 h-1.5 rounded-full', online ? 'bg-green animate-dot_pulse' : 'bg-[#D0C8E8]'].join(' ')} />
          <span className={`text-[11px] font-mono font-medium ${online ? 'text-green' : 'text-muted'}`}>
            {online ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>

      {/* Live badge */}
      {streaming ? (
        <span className="inline-flex items-center gap-1.5 self-start
                         bg-pink-dim border border-[rgba(219,39,119,0.3)]
                         text-pink text-[11px] font-semibold uppercase tracking-widest
                         rounded-md px-2.5 py-1 animate-live_ring">
          <span className="w-1.5 h-1.5 rounded-full bg-pink animate-dot_pulse" />
          Ao Vivo
        </span>
      ) : (
        <span className="text-[11px] text-[#C4BAD8] font-mono uppercase tracking-wider">Sem sinal</span>
      )}

      {/* Controle individual */}
      {online && (
        <div className="pt-1">
          {streaming ? (
            <button
              onClick={() => sendCommand('stop')}
              disabled={loading !== null}
              className="w-full py-1.5 rounded-lg text-[11px] font-semibold border transition-all
                         border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.06)] text-[#DC2626]
                         hover:bg-[rgba(220,38,38,0.15)] disabled:opacity-40 disabled:cursor-not-allowed">
              {loading === 'stop' ? '…' : '■ Parar'}
            </button>
          ) : (
            <button
              onClick={() => sendCommand('start')}
              disabled={loading !== null}
              className="w-full py-1.5 rounded-lg text-[11px] font-semibold border transition-all
                         border-[rgba(22,163,74,0.3)] bg-[rgba(22,163,74,0.06)] text-[#16A34A]
                         hover:bg-[rgba(22,163,74,0.15)] disabled:opacity-40 disabled:cursor-not-allowed">
              {loading === 'start' ? '…' : '▶ Ligar'}
            </button>
          )}
        </div>
      )}

      {/* Metrics */}
      <div className="flex flex-col gap-3 pt-3 border-t border-border">
        {[
          { label: 'CPU',  val: tv.cpu,         max: 100, warn: 70, crit: 85 },
          { label: 'Temp', val: tv.temperature, max: 90,  warn: 60, crit: 75 },
        ].map(row => (
          <div key={row.label} className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-muted font-mono uppercase tracking-wider">{row.label}</span>
              {row.val !== null
                ? <span className="font-mono font-semibold" style={{ color: metricColor(row.val, row.warn, row.crit) }}>
                    {row.label === 'CPU' ? `${row.val}%` : `${row.val}°C`}
                  </span>
                : <span className="text-[#D0C8E8] font-mono">—</span>}
            </div>
            {row.val !== null && <Bar value={row.val} max={row.max} color={metricColor(row.val, row.warn, row.crit)} />}
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verificar compilação TypeScript**

```bash
cd client && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 3: Verificar visualmente**

Inicia frontend e backend:
```bash
# Terminal 1
cd server && npm run dev

# Terminal 2
cd client && npm run dev

# Terminal 3
node client-setup/mock-agent.js localhost tv-notebook
```

Abre `http://localhost:5173` → aba Monitores.
- TV online com `isStreaming: true` → botão vermelho "■ Parar" visível
- Clica "■ Parar" → mock-agent loga `Comando recebido: stop` → UI atualiza para "▶ Ligar" no próximo ciclo (≤5s)
- Clica "▶ Ligar" → mock-agent loga `Comando recebido: start` → UI volta para "■ Parar"
- TV offline → nenhum botão visível

- [ ] **Step 4: Commit**

```bash
git add client/src/components/TVCard.tsx
git commit -m "feat(ui): botões parar/ligar por TV no TVCard"
```
