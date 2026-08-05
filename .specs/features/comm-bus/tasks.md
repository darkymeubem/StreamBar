# Barramento de Comunicação e Telemetria — Plano de Implementação

> **Para agentes:** Use `superpowers:subagent-driven-development` ou `superpowers:executing-plans` para executar este plano task-a-task.

**Goal:** Conectar o backend ao Mosquitto MQTT e expor estado das TVs em tempo real via Socket.io e REST.

**Architecture:** TelemetryBus (EventEmitter singleton) desacopla MqttService de SocketService. TVStateStore mantém estado em memória com watchdog de 15s por TV.

**Tech Stack:** socket.io v4, mqtt.js (MQTT.js), Node.js EventEmitter, TypeScript strict

---

## Mapa de arquivos

| Ação | Arquivo | Responsabilidade |
|---|---|---|
| Criar | `server/src/services/bus.ts` | EventEmitter singleton tipado |
| Criar | `server/src/services/tv-store.ts` | Map + watchdog por TV |
| Criar | `server/src/services/mqtt.ts` | Cliente MQTT, parseia tópicos |
| Criar | `server/src/services/socket.ts` | Servidor Socket.io |
| Modificar | `server/src/types/index.ts` | Adicionar TVState e payloads MQTT |
| Modificar | `server/src/index.ts` | httpServer + initSocket + mqttService |
| Criar | `infra/mosquitto/mosquitto.conf` | Config do broker |
| Criar | `server/test-comm-bus.js` | Teste de integração |

---

## Task 1: Instalar dependências e configurar Mosquitto

**Files:**
- Modify: `server/package.json`
- Create: `infra/mosquitto/mosquitto.conf`

- [ ] **1.1 Instalar mqtt e socket.io**

```bash
cd server
npm install socket.io mqtt
npm install -D @types/mqtt
```

- [ ] **1.2 Verificar que tsc ainda passa**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída (zero erros)

- [ ] **1.3 Criar configuração do Mosquitto**

Criar `infra/mosquitto/mosquitto.conf` com este conteúdo:
```conf
listener 1883
allow_anonymous true
```

- [ ] **1.4 Testar Mosquitto manualmente**

```bash
mosquitto -c infra/mosquitto/mosquitto.conf &
mosquitto_pub -h localhost -t "test/hello" -m "ok"
mosquitto_sub -h localhost -t "test/hello" -C 1
# deve imprimir: ok
pkill mosquitto
```

- [ ] **1.5 Commit**

```bash
git add server/package.json server/package-lock.json infra/mosquitto/mosquitto.conf
git commit -m "feat(comm-bus): instalar mqtt + socket.io e configurar mosquitto"
```

---

## Task 2: Adicionar tipos ao `src/types/index.ts`

**Files:**
- Modify: `server/src/types/index.ts`

- [ ] **2.1 Adicionar interfaces de TVState e payloads MQTT**

Adicionar ao final de `server/src/types/index.ts`:
```typescript
export interface TVState {
  id: string;
  status: 'online' | 'offline';
  isStreaming: boolean;
  cpu: number | null;
  temperature: number | null;
  lastSeen: Date;
}

export interface MqttStatusPayload {
  status: 'online' | 'offline';
  isStreaming: boolean;
  timestamp: number;
}

export interface MqttMetricsPayload {
  cpu: number;
  temperature: number;
}
```

- [ ] **2.2 Verificar tsc**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída

- [ ] **2.3 Commit**

```bash
git add server/src/types/index.ts
git commit -m "feat(comm-bus): adicionar tipos TVState e payloads MQTT"
```

---

## Task 3: TelemetryBus (`src/services/bus.ts`)

**Files:**
- Create: `server/src/services/bus.ts`

- [ ] **3.1 Criar o EventEmitter tipado**

Criar `server/src/services/bus.ts`:
```typescript
import EventEmitter from 'events';
import { TVState } from '../types/index';

declare interface TelemetryBusClass {
  emit(event: 'tv:update', state: TVState): boolean;
  emit(event: 'tv:offline', payload: { id: string }): boolean;
  on(event: 'tv:update', listener: (state: TVState) => void): this;
  on(event: 'tv:offline', listener: (payload: { id: string }) => void): this;
}

class TelemetryBusClass extends EventEmitter {}

export const telemetryBus = new TelemetryBusClass();
```

- [ ] **3.2 Verificar tsc**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída

- [ ] **3.3 Testar bus manualmente (verificação rápida)**

```bash
cd server && node -e "
const { telemetryBus } = require('./dist/services/bus');
// Compilar antes
"
```
Se compilar sem erros, ok.

- [ ] **3.4 Commit**

```bash
git add server/src/services/bus.ts
git commit -m "feat(comm-bus): criar TelemetryBus EventEmitter singleton"
```

---

## Task 4: TVStateStore (`src/services/tv-store.ts`)

**Files:**
- Create: `server/src/services/tv-store.ts`

- [ ] **4.1 Criar o store com watchdog**

Criar `server/src/services/tv-store.ts`:
```typescript
import { TVState } from '../types/index';
import { telemetryBus } from './bus';

const TIMEOUT_MS = Number(process.env.TV_OFFLINE_TIMEOUT_MS ?? '15000');

const store = new Map<string, TVState>();
const timers = new Map<string, NodeJS.Timeout>();

function defaultState(id: string): TVState {
  return {
    id,
    status: 'online',
    isStreaming: false,
    cpu: null,
    temperature: null,
    lastSeen: new Date(),
  };
}

export function upsert(
  id: string,
  partial: Partial<Omit<TVState, 'id' | 'lastSeen'>>
): TVState {
  const existing = store.get(id) ?? defaultState(id);
  const updated: TVState = { ...existing, ...partial, lastSeen: new Date() };
  store.set(id, updated);

  const existingTimer = timers.get(id);
  if (existingTimer) clearTimeout(existingTimer);

  const timer = setTimeout(() => {
    const current = store.get(id);
    if (!current) return;
    const offline: TVState = { ...current, status: 'offline', cpu: null, temperature: null };
    store.set(id, offline);
    timers.delete(id);
    telemetryBus.emit('tv:offline', { id });
    console.log(`[${new Date().toISOString()}] [TVStore] ${id} offline (timeout ${TIMEOUT_MS}ms)`);
  }, TIMEOUT_MS);

  timers.set(id, timer);
  return updated;
}

export function getAll(): TVState[] {
  return Array.from(store.values());
}
```

- [ ] **4.2 Verificar tsc**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída

- [ ] **4.3 Testar store e watchdog com script rápido**

```bash
cd server && npx tsc && node -e "
process.env.TV_OFFLINE_TIMEOUT_MS = '500';
const { upsert, getAll } = require('./dist/services/tv-store');
const { telemetryBus } = require('./dist/services/bus');

telemetryBus.on('tv:offline', (p) => {
  console.log('OFFLINE EVENT:', p.id);
  process.exit(0);
});

upsert('tv-test', { isStreaming: true });
console.log('Store:', JSON.stringify(getAll()));
console.log('Aguardando timeout de 500ms...');
setTimeout(() => { console.log('ERRO: timeout nao disparou'); process.exit(1); }, 2000);
"
```
Esperado:
```
Store: [{"id":"tv-test","status":"online",...}]
Aguardando timeout de 500ms...
OFFLINE EVENT: tv-test
```

- [ ] **4.4 Commit**

```bash
git add server/src/services/tv-store.ts
git commit -m "feat(comm-bus): criar TVStateStore com watchdog de offline"
```

---

## Task 5: MqttService (`src/services/mqtt.ts`)

**Files:**
- Create: `server/src/services/mqtt.ts`

- [ ] **5.1 Criar o serviço MQTT**

Criar `server/src/services/mqtt.ts`:
```typescript
import mqtt from 'mqtt';
import { upsert } from './tv-store';
import { telemetryBus } from './bus';
import { MqttStatusPayload, MqttMetricsPayload } from '../types/index';

const BROKER_URL = process.env.MQTT_BROKER ?? 'mqtt://localhost:1883';

function ts(): string { return new Date().toISOString(); }

class MqttService {
  connect(): void {
    const client = mqtt.connect(BROKER_URL, {
      reconnectPeriod: 3000,
      connectTimeout: 10000,
    });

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
          const state = upsert(id, { status: 'online', isStreaming: Boolean(p.isStreaming) });
          telemetryBus.emit('tv:update', state);
        } else if (type === 'metrics') {
          const p = data as MqttMetricsPayload;
          const state = upsert(id, { cpu: Number(p.cpu), temperature: Number(p.temperature) });
          telemetryBus.emit('tv:update', state);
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

- [ ] **5.2 Verificar tsc**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída

- [ ] **5.3 Commit**

```bash
git add server/src/services/mqtt.ts
git commit -m "feat(comm-bus): criar MqttService com subscrição e reconexão automática"
```

---

## Task 6: SocketService (`src/services/socket.ts`)

**Files:**
- Create: `server/src/services/socket.ts`

- [ ] **6.1 Criar o servidor Socket.io**

Criar `server/src/services/socket.ts`:
```typescript
import { Server } from 'socket.io';
import { Server as HttpServer } from 'http';
import { telemetryBus } from './bus';
import { getAll } from './tv-store';

function ts(): string { return new Date().toISOString(); }

export function initSocket(httpServer: HttpServer): void {
  const io = new Server(httpServer, {
    cors: { origin: '*' },
  });

  telemetryBus.on('tv:update', (state) => {
    io.emit('tv:update', state);
  });

  telemetryBus.on('tv:offline', (payload) => {
    io.emit('tv:offline', payload);
  });

  io.on('connection', (socket) => {
    console.log(`[${ts()}] [SocketService] cliente conectado: ${socket.id}`);
    socket.emit('tv:snapshot', getAll());
    socket.on('disconnect', () => {
      console.log(`[${ts()}] [SocketService] cliente desconectou: ${socket.id}`);
    });
  });

  console.log(`[${ts()}] [SocketService] inicializado`);
}
```

- [ ] **6.2 Verificar tsc**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída

- [ ] **6.3 Commit**

```bash
git add server/src/services/socket.ts
git commit -m "feat(comm-bus): criar SocketService com snapshot e forward de eventos"
```

---

## Task 7: Atualizar `index.ts` e adicionar `GET /api/tvs`

**Files:**
- Modify: `server/src/index.ts`

- [ ] **7.1 Reescrever index.ts**

Substituir o conteúdo completo de `server/src/index.ts` por:
```typescript
import express, { Request, Response } from 'express';
import { createServer } from 'http';
import sourceRouter from './routes/source';
import { initSocket } from './services/socket';
import { mqttService } from './services/mqtt';
import { getAll } from './services/tv-store';

const app = express();
app.use(express.json());
app.use('/api', sourceRouter);

app.get('/api/tvs', (_req: Request, res: Response): void => {
  res.json(getAll());
});

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;

if (isNaN(PORT) || PORT <= 0 || PORT > 65535) {
  console.error(
    `[${new Date().toISOString()}] [Server] PORT inválida: "${process.env.PORT}" — encerrando`
  );
  process.exit(1);
}

const httpServer = createServer(app);
initSocket(httpServer);
mqttService.connect();

httpServer.listen(PORT, () => {
  console.log(`[${new Date().toISOString()}] [Server] rodando na porta ${PORT}`);
});
```

- [ ] **7.2 Verificar tsc**

```bash
cd server && npx tsc --noEmit
```
Esperado: sem saída

- [ ] **7.3 Smoke test: servidor sobe e responde**

```bash
cd server && npx tsc && node dist/index.js &
sleep 3
curl -s http://localhost:3000/api/tvs
# Esperado: []
curl -s http://localhost:3000/api/status
# Esperado: {"isStreaming":false,...}
kill %1
```

- [ ] **7.4 Commit**

```bash
git add server/src/index.ts
git commit -m "feat(comm-bus): integrar Socket.io e MQTT no entrypoint, adicionar GET /api/tvs"
```

---

## Task 8: Teste de integração completo

**Files:**
- Create: `server/test-comm-bus.js`

- [ ] **8.1 Garantir que Mosquitto está rodando**

```bash
mosquitto -c infra/mosquitto/mosquitto.conf -d
# Verificar:
mosquitto_pub -h localhost -t "ping" -m "ok"
```

- [ ] **8.2 Criar script de teste `server/test-comm-bus.js`**

```javascript
const { spawn, execSync } = require('child_process');
const http = require('http');
const { io } = require('socket.io-client');
const mqtt = require('mqtt');

let serverProc;
let passed = 0;
let failed = 0;

function ok(label) { console.log('[PASS]', label); passed++; }
function fail(label, detail) { console.log('[FAIL]', label, detail ? '— ' + detail : ''); failed++; }
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

function reqGet(path) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: 3000, path }, (res) => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch(e) { resolve(data); } });
    }).on('error', reject);
  });
}

async function runTests() {
  console.log('\n=== TESTES COMM-BUS ===\n');

  // Compilar e iniciar servidor
  execSync('npx tsc', { cwd: __dirname, stdio: 'inherit' });
  serverProc = spawn('node', ['dist/index.js'], { cwd: __dirname, shell: false,
    env: { ...process.env, TV_OFFLINE_TIMEOUT_MS: '4000' } });
  serverProc.stdout.on('data', d => process.stdout.write('  [SRV] ' + d));
  serverProc.stderr.on('data', d => process.stdout.write('  [SRV] ' + d));
  await wait(2000);

  // T1: GET /api/tvs retorna array vazio inicialmente
  try {
    const tvs = await reqGet('/api/tvs');
    if (Array.isArray(tvs) && tvs.length === 0) ok('T1: GET /api/tvs retorna [] inicialmente');
    else fail('T1', JSON.stringify(tvs));
  } catch(e) { fail('T1', e.message); }

  // T2: Socket.io conecta e recebe tv:snapshot vazio
  let snapshotReceived = false;
  const socket = io('http://127.0.0.1:3000', { transports: ['websocket'] });
  await new Promise((resolve) => {
    socket.on('tv:snapshot', (data) => {
      snapshotReceived = true;
      if (Array.isArray(data) && data.length === 0) ok('T2: Socket.io recebe tv:snapshot vazio na conexão');
      else fail('T2', JSON.stringify(data));
      resolve(undefined);
    });
    setTimeout(() => { if (!snapshotReceived) { fail('T2: tv:snapshot não recebido'); resolve(undefined); } }, 3000);
  });

  // T3: Publicar status MQTT → tv:update no Socket.io
  const publisher = mqtt.connect('mqtt://localhost:1883');
  await new Promise(r => publisher.on('connect', r));

  let updateReceived = false;
  const updatePromise = new Promise((resolve) => {
    socket.on('tv:update', (state) => {
      if (!updateReceived) {
        updateReceived = true;
        if (state.id === 'tv-01' && state.status === 'online' && state.isStreaming === true) {
          ok('T3: tv:update recebido via Socket.io com dados corretos');
        } else fail('T3', JSON.stringify(state));
        resolve(undefined);
      }
    });
    setTimeout(() => { if (!updateReceived) { fail('T3: tv:update não recebido em 3s'); resolve(undefined); } }, 3000);
  });

  publisher.publish('tv/tv-01/status', JSON.stringify({ status: 'online', isStreaming: true, timestamp: Date.now() }));
  await updatePromise;

  // T4: GET /api/tvs mostra tv-01 online
  await wait(500);
  try {
    const tvs = await reqGet('/api/tvs');
    const tv01 = Array.isArray(tvs) && tvs.find((t) => t.id === 'tv-01');
    if (tv01 && tv01.status === 'online' && tv01.isStreaming === true) ok('T4: GET /api/tvs retorna tv-01 online');
    else fail('T4', JSON.stringify(tvs));
  } catch(e) { fail('T4', e.message); }

  // T5: Publicar métricas → tv:update com cpu e temperature
  let metricsReceived = false;
  const metricsPromise = new Promise((resolve) => {
    socket.on('tv:update', (state) => {
      if (!metricsReceived && state.cpu !== null) {
        metricsReceived = true;
        if (state.id === 'tv-01' && state.cpu === 55 && state.temperature === 48) {
          ok('T5: métricas recebidas via tv:update (cpu=55, temp=48)');
        } else fail('T5', JSON.stringify(state));
        resolve(undefined);
      }
    });
    setTimeout(() => { if (!metricsReceived) { fail('T5: métricas não recebidas em 3s'); resolve(undefined); } }, 3000);
  });
  publisher.publish('tv/tv-01/metrics', JSON.stringify({ cpu: 55, temperature: 48 }));
  await metricsPromise;

  // T6: Watchdog — após 4s sem heartbeat, tv:offline emitido
  console.log('\n[INFO] Aguardando watchdog de 4s (TV_OFFLINE_TIMEOUT_MS=4000)...');
  let offlineReceived = false;
  const offlinePromise = new Promise((resolve) => {
    socket.on('tv:offline', (payload) => {
      if (!offlineReceived) {
        offlineReceived = true;
        if (payload.id === 'tv-01') ok('T6: tv:offline recebido após timeout (id=tv-01)');
        else fail('T6', JSON.stringify(payload));
        resolve(undefined);
      }
    });
    setTimeout(() => { if (!offlineReceived) { fail('T6: tv:offline não recebido em 6s'); resolve(undefined); } }, 6000);
  });
  await offlinePromise;

  // T7: GET /api/tvs mostra tv-01 offline após watchdog
  try {
    const tvs = await reqGet('/api/tvs');
    const tv01 = Array.isArray(tvs) && tvs.find((t) => t.id === 'tv-01');
    if (tv01 && tv01.status === 'offline' && tv01.cpu === null) ok('T7: GET /api/tvs mostra tv-01 offline');
    else fail('T7', JSON.stringify(tvs));
  } catch(e) { fail('T7', e.message); }

  // T8: Novo cliente Socket.io recebe tv:snapshot com estado atual
  let snapshotWithData = false;
  const socket2 = io('http://127.0.0.1:3000', { transports: ['websocket'] });
  await new Promise((resolve) => {
    socket2.on('tv:snapshot', (data) => {
      if (Array.isArray(data) && data.length > 0) {
        snapshotWithData = true;
        ok('T8: novo cliente recebe tv:snapshot com ' + data.length + ' TV(s)');
      } else fail('T8: snapshot vazio para novo cliente', JSON.stringify(data));
      resolve(undefined);
    });
    setTimeout(() => { if (!snapshotWithData) { fail('T8: tv:snapshot não recebido'); resolve(undefined); } }, 3000);
  });

  // Resultado
  console.log('\n=== RESULTADO ===');
  const total = passed + failed;
  const pct = Math.round(passed / total * 100);
  console.log('PASSOU: ' + passed + ' / FALHOU: ' + failed + ' / TOTAL: ' + total);
  console.log('Confiabilidade: ' + pct + '%');
  console.log(pct >= 95 ? 'STATUS: APROVADO (>= 95%)' : 'STATUS: REPROVADO (< 95%)');

  socket.disconnect();
  socket2.disconnect();
  publisher.end();
  serverProc.kill();
  setTimeout(() => process.exit(pct < 95 ? 1 : 0), 500);
}

runTests().catch(e => {
  console.error('ERRO FATAL:', e.message);
  if (serverProc) serverProc.kill();
  process.exit(1);
});
```

- [ ] **8.3 Instalar socket.io-client para o teste**

```bash
cd server && npm install -D socket.io-client
```

- [ ] **8.4 Rodar o teste (com Mosquitto rodando)**

```bash
cd server && node test-comm-bus.js
```

Esperado:
```
=== TESTES COMM-BUS ===
[PASS] T1: GET /api/tvs retorna [] inicialmente
[PASS] T2: Socket.io recebe tv:snapshot vazio na conexão
[PASS] T3: tv:update recebido via Socket.io com dados corretos
[PASS] T4: GET /api/tvs retorna tv-01 online
[PASS] T5: métricas recebidas via tv:update (cpu=55, temp=48)
[PASS] T6: tv:offline recebido após timeout (id=tv-01)
[PASS] T7: GET /api/tvs mostra tv-01 offline
[PASS] T8: novo cliente recebe tv:snapshot com 1 TV(s)

=== RESULTADO ===
PASSOU: 8 / FALHOU: 0 / TOTAL: 8
Confiabilidade: 100%
STATUS: APROVADO (>= 95%)
```

- [ ] **8.5 Commit final**

```bash
git add server/test-comm-bus.js server/package.json server/package-lock.json
git commit -m "feat(comm-bus): teste de integração MQTT + Socket.io + watchdog"
```

---

## Verificação contra spec

| Critério de aceite | Task |
|---|---|
| MQTT status → atualiza store → tv:update Socket.io | Tasks 4, 5, 6 + T3/T4 |
| Após 15s sem heartbeat → tv:offline | Task 4 + T6/T7 |
| GET /api/tvs retorna snapshot | Task 7 + T1/T4/T7 |
| Novo cliente recebe tv:snapshot | Task 6 + T2/T8 |
| Reconexão automática ao Mosquitto | Task 5 (reconnectPeriod: 3000) |
