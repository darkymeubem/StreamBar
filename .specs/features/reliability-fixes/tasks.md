# Reliability Fixes — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminar falhas silenciosas que em produção deixam o bar sem sinal sem o operador saber.

**Architecture:** Watchdog no FFmpegService usando detecção por signal (SIGTERM = parada manual, null = crash). Guard de instância única no agent Python. QoS 1 no MQTT para comandos. Feedback de erro no frontend. Testes automatizados para os caminhos críticos.

**Tech Stack:** Node.js + TypeScript + Vitest (testes server), Python 3.11 + pytest (testes agent), React (feedback UI)

---

## Mapa de arquivos

| Arquivo | Ação |
|---|---|
| `server/src/services/ffmpeg.ts` | Modificar — watchdog com detecção por signal |
| `server/src/services/mqtt.ts` | Modificar — QoS 1 para publish de comandos |
| `server/src/routes/tv.ts` | Modificar — validar formato do :id |
| `client/src/components/TVCard.tsx` | Modificar — feedback de erro nos botões |
| `client/src/pages/Channels.tsx` | Modificar — feedback de erro no save |
| `tv-agent/agent.py` | Modificar — guard contra mpv duplicado |
| `server/src/services/ffmpeg.test.ts` | Criar — testes do watchdog |
| `server/src/routes/tv.test.ts` | Criar — testes de validação de ID |
| `server/vitest.config.ts` | Criar — config Vitest |
| `server/package.json` | Modificar — adicionar vitest |
| `tv-agent/test_agent.py` | Criar — testes do guard mpv |

---

## Task 1: FFmpeg Watchdog

**Problema:** Se FFmpeg crasha, o stream para silenciosamente. `currentUrl` é apagada no close handler, impossibilitando restart automático.

**Design:** Usar `signal` do evento `close` para distinguir kill manual (signal = "SIGTERM") de crash (signal = null, code ≠ 0). Restart automático com backoff de 3s, máximo 3 tentativas. Referência local ao processo para evitar handler stale.

**Files:**
- Modify: `server/src/services/ffmpeg.ts`

- [ ] **Step 1: Substituir `server/src/services/ffmpeg.ts` inteiro**

```typescript
import { spawn, ChildProcess } from "child_process";
import os from "os";
import { StatusResponse } from "../types/index";
import { telemetryBus } from "./bus";

const STREAM_OUTPUT =
  process.env.STREAM_OUTPUT ?? "tcp://0.0.0.0:1234?listen";

const ENCODE_ARGS = [
  "-c:v", "libx264",
  "-preset", "ultrafast",
  "-tune", "zerolatency",
  "-c:a", "aac",
  "-f", "mpegts",
];

const MAX_CRASHES      = 3;
const RESTART_DELAY_MS = 3000;

function timestamp(): string {
  return new Date().toISOString();
}

interface OEmbedResponse {
  title?: string;
  thumbnail_url?: string;
}

async function fetchYouTubeMeta(url: string): Promise<{ title: string | null; thumbnail: string | null }> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { title: null, thumbnail: null };
    const data = await res.json() as OEmbedResponse;
    return {
      title: data.title ?? null,
      thumbnail: data.thumbnail_url ?? null,
    };
  } catch {
    return { title: null, thumbnail: null };
  }
}

class FFmpegService {
  private ffmpegProcess: ChildProcess | null = null;
  private ytdlpProcess: ChildProcess | null = null;
  private currentType: "youtube" | "iptv" | null = null;
  private currentUrl: string | null = null;
  private currentTitle: string | null = null;
  private currentThumbnail: string | null = null;
  private startTime: Date | null = null;
  private crashCount = 0;

  private clearState(): void {
    this.currentType = null;
    this.currentUrl  = null;
    this.currentTitle = null;
    this.currentThumbnail = null;
    this.startTime   = null;
    this.crashCount  = 0;
  }

  private scheduleRestart(): void {
    const url  = this.currentUrl!;
    const type = this.currentType!;
    console.log(
      `[${timestamp()}] [FFmpegService] crash detectado — restart em ${RESTART_DELAY_MS}ms (tentativa ${this.crashCount}/${MAX_CRASHES})`
    );
    setTimeout(() => {
      if (this.currentUrl !== url) return; // stream trocou durante o delay
      if (type === "youtube") this.startYouTube(url);
      else                    this.startIPTV(url);
    }, RESTART_DELAY_MS);
  }

  stopStream(): void {
    if (this.ytdlpProcess) {
      this.ytdlpProcess.kill("SIGTERM");
      this.ytdlpProcess = null;
    }
    if (this.ffmpegProcess) {
      this.ffmpegProcess.kill("SIGTERM");
      // não nulifica aqui — close handler faz isso e detecta via signal
    }
    this.clearState();
    console.log(`[${timestamp()}] [FFmpegService] stream parado`);
  }

  startYouTube(url: string): void {
    this.stopStream();

    const ytdlp  = spawn("yt-dlp", ["--js-runtimes", "node", "-o", "-", "-f", "best[ext=mp4]/best", url], { cwd: os.tmpdir() });
    const ffmpeg = spawn("ffmpeg", ["-i", "pipe:0", ...ENCODE_ARGS, STREAM_OUTPUT]);
    const thisFFmpeg = ffmpeg; // referência local para detectar handler stale

    if (ytdlp.stdout && ffmpeg.stdin) {
      ffmpeg.stdin.on("error", (err: Error) => {
        if ((err as NodeJS.ErrnoException).code !== "EPIPE") {
          console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg stdin: ${err.message}`);
        }
      });
      ytdlp.stdout.pipe(ffmpeg.stdin);
    }

    ytdlp.on("close", (code: number | null) => {
      console.log(`[${timestamp()}] [FFmpegService] yt-dlp encerrou com código ${code}`);
      this.ytdlpProcess = null;
      if (code === 0 && this.ffmpegProcess) {
        console.log(`[${timestamp()}] [FFmpegService] vídeo concluído — encerrando stream`);
        this.ffmpegProcess.kill("SIGTERM");
      }
    });

    ytdlp.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> yt-dlp: ${err.message}`);
    });

    ffmpeg.on("close", (code: number | null, signal: NodeJS.Signals | null) => {
      if (this.ffmpegProcess !== thisFFmpeg) return; // handler stale
      this.ffmpegProcess = null;

      console.log(`[${timestamp()}] [FFmpegService] ffmpeg (YouTube) encerrou — code=${code} signal=${signal}`);

      if (this.ytdlpProcess) {
        this.ytdlpProcess.kill("SIGTERM");
        this.ytdlpProcess = null;
      }

      // Kill manual (SIGTERM) ou fim natural (code 0): limpa estado, não reinicia
      if (signal !== null || code === 0) {
        this.clearState();
        return;
      }

      // Crash inesperado
      if (this.currentUrl && this.crashCount < MAX_CRASHES) {
        this.crashCount++;
        this.scheduleRestart();
      } else {
        console.error(`[${timestamp()}] [FFmpegService] máximo de restarts atingido — stream encerrado`);
        telemetryBus.emit("stream:error", { reason: "ffmpeg_crash_limit" });
        this.clearState();
      }
    });

    ffmpeg.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg (YouTube): ${err.message}`);
    });

    this.ytdlpProcess = ytdlp;
    this.ffmpegProcess = ffmpeg;
    this.currentType = "youtube";
    this.currentUrl  = url;
    this.currentTitle = null;
    this.currentThumbnail = null;
    this.startTime   = new Date();

    fetchYouTubeMeta(url).then(({ title, thumbnail }) => {
      if (title)     { this.currentTitle     = title;     console.log(`[${timestamp()}] [FFmpegService] título: ${title}`); }
      if (thumbnail) { this.currentThumbnail = thumbnail; }
    });

    console.log(`[${timestamp()}] [FFmpegService] iniciando stream YouTube — url: ${url}`);
  }

  startIPTV(url: string): void {
    this.stopStream();

    const ffmpeg = spawn("ffmpeg", [
      "-reconnect", "1",
      "-reconnect_streamed", "1",
      "-reconnect_delay_max", "5",
      "-i", url,
      ...ENCODE_ARGS,
      STREAM_OUTPUT,
    ]);
    const thisFFmpeg = ffmpeg;

    ffmpeg.on("close", (code: number | null, signal: NodeJS.Signals | null) => {
      if (this.ffmpegProcess !== thisFFmpeg) return;
      this.ffmpegProcess = null;

      console.log(`[${timestamp()}] [FFmpegService] ffmpeg (IPTV) encerrou — code=${code} signal=${signal}`);

      if (signal !== null || code === 0) {
        this.clearState();
        return;
      }

      if (this.currentUrl && this.crashCount < MAX_CRASHES) {
        this.crashCount++;
        this.scheduleRestart();
      } else {
        console.error(`[${timestamp()}] [FFmpegService] máximo de restarts atingido — stream encerrado`);
        telemetryBus.emit("stream:error", { reason: "ffmpeg_crash_limit" });
        this.clearState();
      }
    });

    ffmpeg.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg (IPTV): ${err.message}`);
    });

    this.ffmpegProcess = ffmpeg;
    this.currentType   = "iptv";
    this.currentUrl    = url;
    this.currentTitle  = url;
    this.currentThumbnail = null;
    this.startTime     = new Date();

    console.log(`[${timestamp()}] [FFmpegService] iniciando stream IPTV — url: ${url}`);
  }

  getStatus(): StatusResponse {
    return {
      isStreaming:      this.ffmpegProcess !== null,
      currentType:      this.currentType,
      currentUrl:       this.currentUrl,
      currentTitle:     this.currentTitle,
      currentThumbnail: this.currentThumbnail,
      startedAt:        this.startTime ? this.startTime.getTime() : null,
    };
  }
}

export const ffmpegService = new FFmpegService();
```

- [ ] **Step 2: Adicionar `stream:error` ao TelemetryBus (`server/src/services/bus.ts`)**

Substitui o arquivo inteiro:

```typescript
import EventEmitter from 'events';
import { TVState } from '../types/index';

declare interface TelemetryBusClass {
  emit(event: 'tv:update',     state: TVState): boolean;
  emit(event: 'tv:offline',    payload: { id: string }): boolean;
  emit(event: 'stream:error',  payload: { reason: string }): boolean;
  on(event: 'tv:update',    listener: (state: TVState) => void): this;
  on(event: 'tv:offline',   listener: (payload: { id: string }) => void): this;
  on(event: 'stream:error', listener: (payload: { reason: string }) => void): this;
}

class TelemetryBusClass extends EventEmitter {}

export const telemetryBus = new TelemetryBusClass();
```

- [ ] **Step 3: Emitir `stream:error` via Socket.io (`server/src/services/socket.ts`)**

Adiciona o handler após os existentes:

```typescript
  telemetryBus.on('stream:error', (payload) => {
    io.emit('stream:error', payload);
  });
```

- [ ] **Step 4: Verificar compilação**

```bash
cd server && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 5: Commit**

```bash
git add server/src/services/ffmpeg.ts server/src/services/bus.ts server/src/services/socket.ts
git commit -m "feat(ffmpeg): watchdog com restart automático após crash (máx 3 tentativas)"
```

---

## Task 2: Setup Vitest + testes do watchdog

**Files:**
- Create: `server/vitest.config.ts`
- Modify: `server/package.json`
- Create: `server/src/services/ffmpeg.test.ts`

- [ ] **Step 1: Instalar Vitest**

```bash
cd server && npm install --save-dev vitest
```

- [ ] **Step 2: Criar `server/vitest.config.ts`**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
  },
});
```

- [ ] **Step 3: Adicionar script de test em `server/package.json`**

No objeto `"scripts"`, adiciona:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: Criar `server/src/services/ffmpeg.test.ts`**

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';

// Mock child_process antes de importar ffmpeg
const mockProcess = () => {
  const proc = new EventEmitter() as any;
  proc.stdout = new EventEmitter();
  proc.stdin  = { on: vi.fn(), pipe: vi.fn() };
  proc.kill   = vi.fn((signal: string) => {
    setTimeout(() => proc.emit('close', null, signal), 0);
  });
  return proc;
};

let spawnMock = vi.fn();

vi.mock('child_process', () => ({
  spawn: (...args: any[]) => spawnMock(...args),
}));

vi.mock('os', () => ({ default: { tmpdir: () => '/tmp' } }));

// Importar APÓS o mock
const { ffmpegService } = await import('./ffmpeg');

describe('FFmpegService — watchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    ffmpegService.stopStream(); // reseta estado
    spawnMock = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reinicia IPTV após crash (code≠0, signal=null)', async () => {
    let callCount = 0;
    const processes: any[] = [];

    spawnMock.mockImplementation(() => {
      const proc = mockProcess();
      processes.push(proc);
      callCount++;
      return proc;
    });

    ffmpegService.startIPTV('http://stream.example.com/live');
    expect(callCount).toBe(1);

    // Simula crash (code=1, signal=null)
    processes[0].emit('close', 1, null);
    await Promise.resolve();

    // Avança o timer de restart
    vi.advanceTimersByTime(3000);
    await Promise.resolve();

    expect(callCount).toBe(2); // reiniciou
  });

  it('NÃO reinicia após stopStream() manual (signal=SIGTERM)', async () => {
    let callCount = 0;

    spawnMock.mockImplementation(() => {
      const proc = mockProcess();
      callCount++;
      return proc;
    });

    ffmpegService.startIPTV('http://stream.example.com/live');
    ffmpegService.stopStream();

    await Promise.resolve();
    vi.advanceTimersByTime(3000);
    await Promise.resolve();

    expect(callCount).toBe(1); // não reiniciou
  });

  it('para de reiniciar após 3 crashes consecutivos', async () => {
    let callCount = 0;
    const processes: any[] = [];

    spawnMock.mockImplementation(() => {
      const proc = mockProcess();
      proc.kill = vi.fn(); // não emite close automaticamente
      processes.push(proc);
      callCount++;
      return proc;
    });

    ffmpegService.startIPTV('http://stream.example.com/live');

    for (let i = 0; i < 4; i++) {
      const proc = processes[i];
      if (!proc) break;
      proc.emit('close', 1, null);
      await Promise.resolve();
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    }

    expect(callCount).toBe(4); // 1 inicial + 3 restarts = 4 total, depois para
  });

  it('getStatus() retorna isStreaming=false após crash definitivo', async () => {
    const processes: any[] = [];

    spawnMock.mockImplementation(() => {
      const proc = mockProcess();
      proc.kill = vi.fn();
      processes.push(proc);
      return proc;
    });

    ffmpegService.startIPTV('http://stream.example.com/live');

    // 3 crashes para esgotar tentativas
    for (let i = 0; i < 4; i++) {
      if (!processes[i]) break;
      processes[i].emit('close', 1, null);
      await Promise.resolve();
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    }

    expect(ffmpegService.getStatus().isStreaming).toBe(false);
  });
});
```

- [ ] **Step 5: Rodar testes**

```bash
cd server && npm test
```

Esperado: 4 testes passando.

- [ ] **Step 6: Commit**

```bash
git add server/vitest.config.ts server/package.json server/src/services/ffmpeg.test.ts
git commit -m "test(ffmpeg): testes do watchdog com Vitest"
```

---

## Task 3: Validação de ID + MQTT QoS 1

**Files:**
- Modify: `server/src/routes/tv.ts`
- Modify: `server/src/services/mqtt.ts`

- [ ] **Step 1: Adicionar validação de formato em `server/src/routes/tv.ts`**

Adiciona a função de validação antes do router:

```typescript
const VALID_ID = /^[a-zA-Z0-9_-]{1,32}$/;

function validateId(id: string, res: Response): boolean {
  if (!VALID_ID.test(id)) {
    res.status(400).json({ error: 'ID inválido — use apenas letras, números, _ e - (máx 32 chars)' });
    return false;
  }
  return true;
}
```

Nos dois handlers, adiciona a chamada logo após extrair `id`:

```typescript
  const { id } = req.params;
  if (!validateId(id, res)) return;
  // ... resto do handler
```

- [ ] **Step 2: Mudar QoS para 1 em `server/src/services/mqtt.ts`**

Substitui o método `publish()`:

```typescript
  publish(topic: string, payload: MqttCommandPayload): void {
    if (!this.client) {
      console.warn(`[${ts()}] [MqttService] publish ignorado — client não conectado`);
      return;
    }
    this.client.publish(topic, JSON.stringify(payload), { qos: 1 });
  }
```

- [ ] **Step 3: Verificar compilação**

```bash
cd server && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/tv.ts server/src/services/mqtt.ts
git commit -m "fix(routes): validar formato do :id; fix(mqtt): QoS 1 para comandos"
```

---

## Task 4: Testes da validação de ID

**Files:**
- Create: `server/src/routes/tv.test.ts`

- [ ] **Step 1: Criar `server/src/routes/tv.test.ts`**

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// Mock das dependências
vi.mock('../services/tv-store', () => ({
  getAll: vi.fn(() => [
    { id: 'tv-01', status: 'online', isStreaming: false },
    { id: 'tv-offline', status: 'offline', isStreaming: false },
  ]),
}));

vi.mock('../services/mqtt', () => ({
  mqttService: { publish: vi.fn() },
}));

const { default: tvRouter } = await import('./tv');

const app = express();
app.use(express.json());
app.use('/api/tv', tvRouter);

describe('POST /api/tv/:id/stop — validação de ID', () => {
  it('retorna 400 para ID com caracteres inválidos', async () => {
    const res = await request(app).post('/api/tv/../../etc/stop');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/ID inválido/);
  });

  it('retorna 400 para ID com espaços', async () => {
    const res = await request(app).post('/api/tv/tv 01/stop');
    expect(res.status).toBe(400);
  });

  it('retorna 404 para TV não cadastrada', async () => {
    const res = await request(app).post('/api/tv/nao-existe/stop');
    expect(res.status).toBe(404);
  });

  it('retorna 409 para TV offline', async () => {
    const res = await request(app).post('/api/tv/tv-offline/stop');
    expect(res.status).toBe(409);
  });

  it('retorna 200 para TV online com ID válido', async () => {
    const res = await request(app).post('/api/tv/tv-01/stop');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('aceita IDs com letras, números, _ e -', async () => {
    // tv-01 existe no mock
    const res = await request(app).post('/api/tv/tv-01/start');
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Instalar supertest**

```bash
cd server && npm install --save-dev supertest @types/supertest
```

- [ ] **Step 3: Rodar testes**

```bash
cd server && npm test
```

Esperado: todos os testes passando (watchdog + validação de ID).

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/tv.test.ts server/package.json
git commit -m "test(routes): testes de validação de ID e status HTTP da rota /api/tv"
```

---

## Task 5: Guard contra mpv duplicado no agent + testes Python

**Files:**
- Modify: `tv-agent/agent.py`
- Create: `tv-agent/test_agent.py`

- [ ] **Step 1: Substituir `handle_command()` em `tv-agent/agent.py`**

```python
def _mpv_running() -> bool:
    """Retorna True se já existe um processo mpv rodando."""
    result = subprocess.run(["pgrep", "--exact", "mpv"], capture_output=True)
    return result.returncode == 0


def handle_command(payload: dict) -> None:
    action = payload.get("action")
    if action == "stop":
        subprocess.run(["pkill", "--exact", "mpv"], check=False)
        log.info("mpv encerrado por comando remoto")
    elif action == "start":
        if _mpv_running():
            log.info("mpv já está rodando — comando start ignorado")
            return
        subprocess.Popen(
            ["mpv", STREAM_URL, "--demuxer-max-bytes=500K", "--fullscreen"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        log.info(f"mpv iniciado por comando remoto — {STREAM_URL}")
```

Nota: troca `pkill -f` por `pkill --exact` e `pgrep --exact` — match apenas no nome do binário, não no comando completo.

- [ ] **Step 2: Verificar sintaxe**

```bash
cd tv-agent && python -m py_compile agent.py && echo "OK"
```

- [ ] **Step 3: Criar `tv-agent/test_agent.py`**

```python
import json
import unittest
from unittest.mock import patch, MagicMock, call

# Importa apenas as funções a testar (sem iniciar o agent)
import importlib, sys, types

# Stub das dependências para importar o módulo sem broker
for mod in ['paho', 'paho.mqtt', 'paho.mqtt.client', 'psutil']:
    sys.modules.setdefault(mod, types.ModuleType(mod))
sys.modules['paho.mqtt.client'].Client = MagicMock

import agent


class TestHandleCommand(unittest.TestCase):

    @patch('agent.subprocess.run')
    @patch('agent.subprocess.Popen')
    @patch('agent._mpv_running', return_value=False)
    def test_start_spawns_mpv_when_not_running(self, mock_running, mock_popen, mock_run):
        agent.handle_command({'action': 'start'})
        mock_popen.assert_called_once()
        args = mock_popen.call_args[0][0]
        self.assertEqual(args[0], 'mpv')
        self.assertIn('--demuxer-max-bytes=500K', args)

    @patch('agent.subprocess.run')
    @patch('agent.subprocess.Popen')
    @patch('agent._mpv_running', return_value=True)
    def test_start_skips_when_mpv_already_running(self, mock_running, mock_popen, mock_run):
        agent.handle_command({'action': 'start'})
        mock_popen.assert_not_called()

    @patch('agent.subprocess.run')
    def test_stop_calls_pkill_exact(self, mock_run):
        agent.handle_command({'action': 'stop'})
        mock_run.assert_called_once_with(['pkill', '--exact', 'mpv'], check=False)

    @patch('agent.subprocess.run')
    @patch('agent.subprocess.Popen')
    def test_unknown_action_does_nothing(self, mock_popen, mock_run):
        agent.handle_command({'action': 'restart'})
        mock_popen.assert_not_called()
        mock_run.assert_not_called()

    @patch('agent.subprocess.run')
    @patch('agent.subprocess.Popen')
    def test_missing_action_does_nothing(self, mock_popen, mock_run):
        agent.handle_command({})
        mock_popen.assert_not_called()
        mock_run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 4: Rodar testes Python**

```bash
cd tv-agent && python -m pytest test_agent.py -v
```

Esperado: 5 testes passando.

- [ ] **Step 5: Commit**

```bash
git add tv-agent/agent.py tv-agent/test_agent.py
git commit -m "fix(tv-agent): guard contra mpv duplicado + pkill --exact; test: 5 testes pytest"
```

---

## Task 6: Feedback de erro no frontend

**Files:**
- Modify: `client/src/components/TVCard.tsx`
- Modify: `client/src/pages/Channels.tsx`

- [ ] **Step 1: Adicionar feedback de erro em `TVCard.tsx`**

Substitui a função `sendCommand` e adiciona estado de erro:

```tsx
  const [error, setError] = useState<string | null>(null);

  async function sendCommand(action: 'stop' | 'start') {
    setLoading(action);
    setError(null);
    try {
      const res = await fetch(`/api/tv/${tv.id}/${action}`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `Erro ${res.status}`);
      }
    } catch {
      setError('Sem resposta do servidor');
    } finally {
      setLoading(null);
    }
  }
```

Adiciona exibição do erro após o bloco de controle (após o `</div>` do controle individual):

```tsx
      {error && (
        <p className="text-[10px] text-[#DC2626] font-mono mt-1">{error}</p>
      )}
```

- [ ] **Step 2: Adicionar feedback de erro em `Channels.tsx`**

Adiciona estado `saveErr` e `saveOk`:

```tsx
  const [saveErr, setSaveErr] = useState('');
```

Substitui a função `saveChannel`:

```tsx
  async function saveChannel() {
    if (!saveName.trim() || !saveUrl.trim()) return;
    setSaving(true);
    setSaveErr('');
    try {
      const res = await fetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: saveName.trim(), type: saveType, url: saveUrl.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setSaveErr(body.error ?? `Erro ${res.status}`);
        return;
      }
      setSaveName(''); setSaveUrl('');
      await loadChannels();
    } catch {
      setSaveErr('Sem resposta do servidor');
    } finally {
      setSaving(false);
    }
  }
```

Adiciona exibição após o botão "Salvar Canal":

```tsx
        {saveErr && <p className="text-sm text-[#DC2626] font-mono">{saveErr}</p>}
```

- [ ] **Step 3: Verificar compilação TypeScript**

```bash
cd client && npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 4: Commit**

```bash
git add client/src/components/TVCard.tsx client/src/pages/Channels.tsx
git commit -m "fix(ui): feedback de erro nos botões de TV e no save de canal"
```
