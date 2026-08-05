# Design: StreamBar v2 — Fundação Arquitetural

## Decisão Arquitetural Principal

**Substituição de UDP Multicast + MQTT + mpv por WebSocket unicast + MSE nativo no browser.**

Trade-off aceito: bandwidth escala com N TVs (vs. O(1) do multicast) em troca de compatibilidade universal com browsers sem configuração de roteador.

---

## Topologia de Rede

```
PC do Caixa (Windows 10/11)
  └── tauri-agent.exe
        └── spawns → node agent-core.exe (sidecar)
              ├── HTTP  :8080/          → serve dist/ do web-receiver
              ├── WS    :8080/stream    → chunks MPEG-TS binários
              ├── WS    :8080/control   → comandos JSON de signage
              └── FFmpegManager
                    └── spawn ffmpeg → stdout pipe → Broadcaster

Wi-Fi LAN (nenhuma config especial necessária)
  ├── Samsung Smart TV  → browser abre http://<ip>:8080
  ├── Android dongle    → WebView kiosk abre http://<ip>:8080
  └── Notebook dev      → Chrome abre http://<ip>:8080
```

---

## Estrutura do Monorepo (pnpm workspaces)

```
/ (branch v2)
├── packages/
│   ├── agent-core/        ← Node.js 20 + TypeScript (sidecar standalone)
│   ├── web-receiver/      ← Svelte 5 + Vite + Tailwind (browser TV)
│   └── tauri-agent/       ← Tauri v2 Rust shell (wrapper Windows)
├── pnpm-workspace.yaml
└── package.json
```

**Princípio:** `agent-core` é executável sem o wrapper Tauri — `node dist/index.js` funciona para dev e para lab testing.

---

## agent-core — Módulos

### `ffmpeg/manager.ts` — FFmpegManager (Singleton)

**Contrato:**
```typescript
interface Source {
  type: 'iptv' | 'youtube'
  url: string
}

class FFmpegManager {
  start(source: Source): Promise<void>   // kill anterior + spawn novo
  stop(): Promise<void>                  // SIGTERM → wait 3s → SIGKILL
  status(): 'idle' | 'starting' | 'streaming' | 'error'
  on(event: 'stdout', handler: (chunk: Buffer) => void): void
}
```

**FFmpeg command (IPTV direto):**
```bash
ffmpeg -reconnect 1 -reconnect_streamed 1 -reconnect_delay_max 5 \
  -re -i <url> \
  -c:v libx264 -preset ultrafast -tune zerolatency \
  -profile:v baseline -level 3.1 \
  -c:a aac -ar 44100 -b:a 128k \
  -f mpegts pipe:1
```

(The `-reconnect` flags enable automatic reconnection on stream drop — critical for IPTV reliability.)

**YouTube:** porta o follow-reader da v1 (`server/src/services/ffmpeg.ts`).
- yt-dlp baixa para arquivo temp
- follow-reader faz tail do arquivo → stdin do FFmpeg com flag `-re`
- `YT_HEAD_START_BYTES` (padrão: 8MB) antes de iniciar stream

**Watchdog:** max 3 restarts com backoff de 3s. Após 3 falhas, status → `error`.

### `ffmpeg/broadcaster.ts` — Fan-out

```typescript
class Broadcaster {
  pipe(stdout: Readable): void       // conecta ao stdout do FFmpeg
  addClient(ws: WebSocket): void     // nova TV conectada em /stream
  removeClient(ws: WebSocket): void  // TV desconectou
}
```

FFmpeg stdout é um único `Readable`. O Broadcaster lê cada chunk uma vez e escreve para todos os WebSocket clients conectados. TVs que entram depois do início recebem a partir do live edge (sem backfill).

### `ws/server.ts` — WebSocket + HTTP

- **`/stream`** (Upgrade): adiciona client ao Broadcaster
- **`/control`** (Upgrade): armazena client para fan-out de signage
- **`/`** (GET): serve `../web-receiver/dist/` como estático
- **`/api/*`** (REST): ver seção API abaixo

### `types/index.ts`

```typescript
export interface Source { type: 'iptv' | 'youtube'; url: string }

export type SignageEvent =
  | { action: 'show_promo'; title: string; description: string; price?: string }
  | { action: 'clear' }
  | { action: 'ping' }

export interface ServerStatus {
  status: 'idle' | 'starting' | 'streaming' | 'error'
  connectedTVs: number
  source?: Source
}
```

### REST API

| Método | Path | Body | Resposta |
|--------|------|------|----------|
| POST | `/api/source` | `Source` | `{ ok: true }` |
| POST | `/api/stop` | — | `{ ok: true }` |
| POST | `/api/signage` | `SignageEvent` | `{ ok: true }` |
| GET | `/api/status` | — | `ServerStatus` |

---

## web-receiver — Componentes

### `lib/mse-player.ts`

Wrapper sobre `mpegts.js` com lifecycle compatível com Svelte:

```typescript
function createMsePlayer(videoEl: HTMLVideoElement, wsUrl: string): {
  connect(): void
  destroy(): void
}
```

Config mpegts.js para baixa latência:
```typescript
{
  enableWorker: true,
  liveBufferLatencyChasing: true,
  liveBufferLatencyMaxLatency: 1.5,   // s
  liveBufferLatencyMinRemain: 0.5,    // s
}
```

### `lib/ws-client.ts`

```typescript
function createWsClient(url: string, onMessage: (data: unknown) => void): {
  connect(): void
  send(data: unknown): void
  destroy(): void
}
```

Backoff exponencial: 1s → 2s → 4s → 8s → 16s (máx).

### `components/VideoPlayer.svelte`

```html
<video autoplay muted playsinline style="z-index:0" bind:this={videoEl} />
```

`onMount` → `createMsePlayer(videoEl, 'ws://<host>:8080/stream').connect()`  
`onDestroy` → `player.destroy()`

Host inferido de `window.location.hostname`.

### `components/SignageOverlay.svelte`

```html
<div class="fixed inset-0 z-10 pointer-events-none">
  {#if promo}
    <!-- Tailwind promo card -->
  {/if}
</div>
```

Escuta WS `/control`. `show_promo` → exibe card. `clear` → oculta.

---

## tauri-agent — Shell Rust

**Responsabilidades:**
1. Janela principal (carrega `http://localhost:8080` — control UI futura)
2. System tray com ícone e opção "Sair"
3. Spawn do sidecar `agent-core` no startup
4. Kill do sidecar no shutdown

**Não** contém lógica de FFmpeg, WebSocket ou signage — isso é tudo do sidecar.

---

## Build Pipeline

```
pnpm build
  1. web-receiver  →  dist/ copiado para agent-core/public/
  2. agent-core    →  dist/index.js (pkg ou node standalone)
  3. tauri-agent   →  .exe com sidecar embutido
```

`pnpm dev`:
- `agent-core`: `ts-node src/index.ts` (ou tsx)
- `web-receiver`: `vite dev` (HMR, porta 5173)
- Em dev, agent-core serve Vite via proxy para hot reload

---

## Reúso da v1

**Portar de `server/src/services/ffmpeg.ts`:**
- `createFollowReader` (yt-dlp → arquivo temp → stdin FFmpeg)
- `YT_HEAD_START_BYTES` + mecanismo de head-start
- Watchdog (max 3 tentativas, backoff 3s)
- Flags `-reconnect` para IPTV

**Não portar:**
- MQTT (substituído por WS /control)
- UDP Multicast output
- Socket.io
- Express (substituído por http nativo + `ws`)
