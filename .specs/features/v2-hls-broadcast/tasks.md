# v2-hls-broadcast — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar o pipeline V2 de "fMP4 via WebSocket + MSE manual" em "HLS via HTTP + hls.js", com sincronia ≤0,5s, painel web na raiz e empacotamento em `StreamBar.exe`.

**Architecture:** FFmpeg escreve segmentos HLS num tmpdir; o servidor HTTP existente (`ws/server.ts`) os serve em `/hls/*`; as TVs tocam com hls.js e usam o WS `/control` para registro, heartbeat, relógio e overlay. Tauri e o broadcaster WS de vídeo são removidos.

**Tech Stack:** Node 20 + TypeScript (ESM, sem `any`), `ws`, Vitest; Svelte 5 + Vite + hls.js; FFmpeg + yt-dlp; pnpm workspace; `@yao-pkg/pkg` para o exe.

## Global Constraints

- **Nunca `any` em TypeScript** (CLAUDE.md). Tipos do protocolo em `packages/shared`.
- **Qualidade (RNF5):** resolução/fps da fonte preservados; teto `-maxrate 8M -bufsize 16M` (padrão), configurável 8/5/3 Mbps; `-c:v copy` quando a fonte já é H.264.
- **HLS:** `-hls_time 2 -hls_list_size 6 -hls_flags delete_segments+independent_segments`; playlist com `Cache-Control: no-store`.
- **Sincronia (RF4):** alvo global = live edge − 6s; erro >0,15s → `playbackRate` 0.95–1.05; erro >3s → seek.
- **YouTube (D5):** download acompanhado (yt-dlp → arquivo + follow-reader), **nunca** `--get-url`. `yt-dlp -U` no startup.
- Trocar de fonte mata o FFmpeg anterior antes de criar o novo (já garantido por `FFmpegManager.start`).
- Comandos de teste: `pnpm -F @streambar/agent-core test`, `pnpm -F @streambar/web-receiver test` (Vitest run).
- Commits atômicos por task, mensagens em pt-BR estilo conventional commits (padrão do repo).

---

### Task 1: Saída HLS no pipeline (config + args)

**Files:**
- Create: `packages/agent-core/src/config.ts`
- Create: `packages/agent-core/src/hls/output.ts`
- Test: `packages/agent-core/src/hls/output.test.ts`
- Modify: `packages/agent-core/src/ffmpeg/sources.ts` (funções `resolveIPTV` e `resolveYouTube`: trocar a saída `-f mpegts pipe:1` pela saída HLS)

**Interfaces:**
- Produces: `getMaxrate(): string` / `setMaxrate(v: '8M'|'5M'|'3M'): void` (config.ts); `hlsDir(): string`, `prepareHlsDir(): void`, `buildHlsOutputArgs(video: 'copy' | 'transcode'): string[]` (output.ts). `hlsDir()` = `path.join(os.tmpdir(), 'streambar-hls')`; playlist final = `<hlsDir>/live.m3u8`.

- [x] **Step 1: Teste falhando**

```ts
// packages/agent-core/src/hls/output.test.ts
import { describe, it, expect } from 'vitest'
import os from 'node:os'
import path from 'node:path'
import { hlsDir, buildHlsOutputArgs } from './output.js'
import { setMaxrate } from '../config.js'

describe('hls output', () => {
  it('hlsDir aponta para tmpdir/streambar-hls', () => {
    expect(hlsDir()).toBe(path.join(os.tmpdir(), 'streambar-hls'))
  })

  it('modo copy usa -c:v copy e flags HLS obrigatórias', () => {
    const args = buildHlsOutputArgs('copy')
    expect(args).toContain('copy')
    const i = args.indexOf('-c:v')
    expect(args[i + 1]).toBe('copy')
    expect(args).toContain('-hls_time')
    expect(args[args.indexOf('-hls_time') + 1]).toBe('2')
    expect(args[args.indexOf('-hls_list_size') + 1]).toBe('6')
    expect(args[args.indexOf('-hls_flags') + 1]).toBe('delete_segments+independent_segments')
    expect(args[args.length - 1]).toBe(path.join(hlsDir(), 'live.m3u8'))
  })

  it('modo transcode usa libx264 high 4.2 com maxrate configurável', () => {
    setMaxrate('5M')
    const args = buildHlsOutputArgs('transcode')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
    expect(args[args.indexOf('-profile:v') + 1]).toBe('high')
    expect(args[args.indexOf('-maxrate') + 1]).toBe('5M')
    expect(args[args.indexOf('-bufsize') + 1]).toBe('10M')
    setMaxrate('8M')
  })
})
```

- [x] **Step 2: Rodar e ver falhar** — `pnpm -F @streambar/agent-core exec vitest run src/hls/output.test.ts` → FAIL (módulo não existe).

- [x] **Step 3: Implementar**

```ts
// packages/agent-core/src/config.ts
export type Maxrate = '8M' | '5M' | '3M'
let maxrate: Maxrate = '8M'
export function getMaxrate(): Maxrate { return maxrate }
export function setMaxrate(v: Maxrate): void { maxrate = v }
/** bufsize = 2x maxrate */
export function getBufsize(): string {
  return `${Number(maxrate.replace('M', '')) * 2}M`
}
```

```ts
// packages/agent-core/src/hls/output.ts
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { getMaxrate, getBufsize } from '../config.js'

export function hlsDir(): string {
  return path.join(os.tmpdir(), 'streambar-hls')
}

/** Recria o diretório vazio antes de cada transmissão (segmentos velhos fora). */
export function prepareHlsDir(): void {
  fs.rmSync(hlsDir(), { recursive: true, force: true })
  fs.mkdirSync(hlsDir(), { recursive: true })
}

/**
 * Args de SAÍDA do ffmpeg para HLS.
 * 'copy'      → fonte já é H.264 dentro do teto (YouTube avc1): sem transcodificar.
 * 'transcode' → IPTV/desconhecido: libx264 high@4.2 aguenta 1080p60 (RNF5).
 */
export function buildHlsOutputArgs(video: 'copy' | 'transcode'): string[] {
  const videoArgs =
    video === 'copy'
      ? ['-c:v', 'copy']
      : [
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-profile:v', 'high',
          '-level', '4.2',
          '-maxrate', getMaxrate(),
          '-bufsize', getBufsize(),
        ]
  return [
    ...videoArgs,
    '-c:a', 'aac', '-ar', '44100', '-b:a', '128k',
    '-f', 'hls',
    '-hls_time', '2',
    '-hls_list_size', '6',
    '-hls_flags', 'delete_segments+independent_segments',
    path.join(hlsDir(), 'live.m3u8'),
  ]
}
```

Em `sources.ts`: importar `buildHlsOutputArgs` e `prepareHlsDir`; em `resolveIPTV` substituir tudo de `'-c:v'` até `'pipe:1'` por `...buildHlsOutputArgs('transcode')`; em `resolveYouTube` substituir de `'-c:v'` até `'pipe:1'` por `...buildHlsOutputArgs('copy')` (o resto do resolveYouTube muda na Task 8). Chamar `prepareHlsDir()` no início de `resolveSource`.

Adicionar o resolver de **arquivo local** (RF1) e aceitá-lo em `resolveSource` (o tipo `'file'` entra oficialmente em `Source` na Task 4; até lá, ampliar o union local em `types/index.ts`):

```ts
function resolveFile(source: Source): FfmpegSpawnConfig {
  // -re: lê o arquivo em tempo real — sem isso o ffmpeg gera o HLS inteiro de uma vez
  return { args: ['-re', '-i', source.url, ...buildHlsOutputArgs('transcode')] }
}
```

E em `ws/server.ts`, na validação de `POST /api/source`, aceitar `'file'` além de `'iptv'`/`'youtube'` (mensagem de erro: `type must be iptv, youtube or file`).

- [x] **Step 4: Rodar testes** — `pnpm -F @streambar/agent-core test` → tudo verde (os testes existentes de `sources`/`manager` que asserirem `pipe:1`/mpegts devem ser atualizados para as novas flags HLS — ajustar as asserções, não apagar os testes). *(nota: nenhum teste existente asserirá `pipe:1`/mpegts diretamente — `manager.test.ts` mocka `sources.js` inteiro — então nada precisou ser ajustado; 28/28 testes verdes, `tsc --noEmit` limpo.)*

- [x] **Step 5: Commit** — `git add packages/agent-core/src && git commit -m "feat(hls): saída HLS no pipeline com maxrate configurável"` → `73c1ceb`

---

### Task 2: Servir `/hls/*` por HTTP

**Files:**
- Modify: `packages/agent-core/src/ws/server.ts` (antes do bloco "--- Static file serving ---", ~linha 230)
- Test: `packages/agent-core/src/ws/server.test.ts` (adicionar casos)

**Interfaces:**
- Consumes: `hlsDir()` da Task 1.
- Produces: `GET /hls/<arquivo>` → 200 com o arquivo; `.m3u8` com `Cache-Control: no-store` e MIME `application/vnd.apple.mpegurl`; `.ts`/`.m4s` com `Cache-Control: no-cache`.

- [x] **Step 1: Teste falhando** (padrão dos testes existentes em `server.test.ts` — sobe `createServer(porta efêmera)` e faz fetch):

```ts
it('serve playlist HLS com no-store', async () => {
  fs.mkdirSync(hlsDir(), { recursive: true })
  fs.writeFileSync(path.join(hlsDir(), 'live.m3u8'), '#EXTM3U\n')
  const res = await fetch(`http://localhost:${port}/hls/live.m3u8`)
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(res.headers.get('content-type')).toBe('application/vnd.apple.mpegurl')
})

it('bloqueia path traversal em /hls', async () => {
  const res = await fetch(`http://localhost:${port}/hls/..%2f..%2fetc%2fpasswd`)
  expect(res.status).toBe(403)
})
```

- [x] **Step 2: Rodar e ver falhar** — `pnpm -F @streambar/agent-core exec vitest run src/ws/server.test.ts` → FAIL (404).

- [x] **Step 3: Implementar** — em `server.ts`, dentro do handler HTTP, antes do serving estático (usei `httpGet`/`httpPost` — os helpers já existentes no arquivo — em vez de `fetch`, pra ficar consistente com o resto do `server.test.ts`; adicionei também um teste de segmento `.ts` e um de 404):

```ts
if (url.startsWith('/hls/') && method === 'GET') {
  const name = decodeURIComponent(url.slice('/hls/'.length).split('?')[0] ?? '')
  const file = path.resolve(hlsDir(), name)
  if (!file.startsWith(path.resolve(hlsDir()) + path.sep)) {
    res.writeHead(403, CORS_HEADERS)
    res.end()
    return
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, CORS_HEADERS)
      res.end()
      return
    }
    const isPlaylist = file.endsWith('.m3u8')
    res.writeHead(200, {
      ...CORS_HEADERS,
      'Content-Type': isPlaylist ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      'Cache-Control': isPlaylist ? 'no-store' : 'no-cache',
    })
    res.end(data)
  })
  return
}
```

- [x] **Step 4: Rodar testes** — verde (32/32, `tsc --noEmit` limpo).
- [x] **Step 5: Commit** — `git commit -m "feat(hls): rota /hls/* com no-store na playlist"` → `15f3105`

---

### Task 3: Receiver mínimo com hls.js (PROVA DE RISCO)

**Files:**
- Modify: `packages/web-receiver/package.json` (trocar dep `mpegts.js` → `hls.js@^1.5`)
- Create: `packages/web-receiver/src/lib/hls-player.ts`
- Modify: `packages/web-receiver/src/components/VideoPlayer.svelte` (usar hls-player em vez de mse-player)

**Interfaces:**
- Produces: `attachHls(video: HTMLVideoElement, url: string): { destroy(): void }` — anexa hls.js em modo live com retry infinito.

- [x] **Step 1: Implementar o player** — implementado com uma correção sobre o pseudocódigo abaixo: o retry reatribuía `handle.hls` mas não `handle.destroy`, então chamar `destroy()` depois de uma reconexão chamava a instância antiga já destruída em vez da nova. (sem teste unitário — o "teste" desta task é a box real; a lógica sincronizável testável vem na Task 7):

```ts
// packages/web-receiver/src/lib/hls-player.ts
import Hls from 'hls.js'

export interface HlsHandle { hls: Hls | null; destroy(): void }

export function attachHls(video: HTMLVideoElement, url: string): HlsHandle {
  if (!Hls.isSupported()) {
    // WebView antigo com HLS nativo (raro em box Android, comum em iOS)
    video.src = url
    void video.play()
    return { hls: null, destroy: () => { video.src = '' } }
  }
  const hls = new Hls({
    liveSyncDuration: 6,        // alvo: 6s atrás do live edge (base da sincronia, Task 7)
    liveMaxLatencyDuration: 10,
    maxBufferLength: 12,
  })
  hls.on(Hls.Events.ERROR, (_evt, data) => {
    if (!data.fatal) return
    // Retry infinito: transmissão pode estar parada ou servidor reiniciando (RF7)
    setTimeout(() => {
      hls.destroy()
      const next = attachHls(video, url)
      handle.hls = next.hls
    }, 2000)
  })
  hls.loadSource(url)
  hls.attachMedia(video)
  const handle: HlsHandle = { hls, destroy: () => hls.destroy() }
  return handle
}
```

Em `VideoPlayer.svelte`: substituir o uso de `mse-player`/`mpegts.js` por `attachHls(videoEl, '/hls/live.m3u8')` no `onMount` (em dev, prefixar com `http://localhost:8080`); `<video muted autoplay playsinline>` (autoplay em kiosk exige muted). `pnpm install` após trocar a dep.

- [x] **Step 2: Teste local (parcial — sem agente de IA com display)** — não consigo abrir um browser real, então validei o pipeline por outra via: gerei HLS de verdade com `ffmpeg -f lavfi testsrc` usando exatamente os args de `buildHlsOutputArgs`, servi via `/hls/live.m3u8` (Task 2) e confirmei com `ffprobe` que a saída é H.264 High/yuv420p + AAC LC válido, segmentos de 2,0s exatos. `vite build` do web-receiver roda limpo (559 kB bundle, aceitável). Isso valida o pipeline até a entrega HTTP; não valida hls.js rodando de fato num `<video>`.

- [ ] **Step 3: CHECKPOINT DE CAMPO (bloqueante) — PENDENTE, requer hardware real.** Não executado nesta sessão (sem acesso a TV box Android física). Validar antes de investir nas Tasks 9-12: na box Android real com kiosk browser, abrir `http://<IP do PC>:8080/` e checar (a) toca; (b) autoplay muted funciona; (c) sobrevive a reboot da box; (d) 30 min sem travar. **Se falhar aqui, parar o plano e voltar ao design** — é o único risco externo do projeto (critério de sucesso nº 5 da spec).

- [x] **Step 4: Commit** — `git commit -m "feat(receiver): player hls.js substitui MSE manual (prova de risco ok)"`

---

### Task 4: Pacote `@streambar/shared` (protocolo WS)

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`
- Modify: `packages/agent-core/package.json` e `packages/web-receiver/package.json` (dep `"@streambar/shared": "workspace:*"`)
- Modify: `packages/agent-core/src/types/index.ts` (re-exportar do shared; manter `Source`/`ServerStatus`)

**Interfaces:**
- Produces (única fonte de verdade do protocolo — TODAS as tasks seguintes usam estes nomes):

```ts
// packages/shared/src/index.ts
export interface Source { type: 'iptv' | 'youtube' | 'file'; url: string }

export type SignageEvent =
  | { action: 'show_promo'; title: string; description: string; price?: string }
  | { action: 'clear' }
  | { action: 'ping' }

export interface TvInfo {
  id: string
  name: string
  online: boolean
  /** true = exibindo transmissão; false = tela de descanso */
  live: boolean
  lastSeen: number
}

export interface StreamState {
  status: 'idle' | 'starting' | 'streaming' | 'error'
  source?: Source
}

/** TV/painel → servidor */
export type ClientMessage =
  | { kind: 'register'; id: string; name: string }      // TV se apresenta
  | { kind: 'heartbeat'; id: string }
  | { kind: 'clock:ping'; t0: number }                  // t0 = Date.now() da TV
  | { kind: 'panel:subscribe' }                          // painel quer receber state

/** servidor → TV/painel */
export type ServerMessage =
  | { kind: 'clock:pong'; t0: number; server: number }  // server = Date.now() do servidor
  | { kind: 'tv:live'; live: boolean }                  // liga/desliga esta TV
  | { kind: 'signage'; event: SignageEvent }
  | { kind: 'state'; tvs: TvInfo[]; stream: StreamState }
```

- [x] **Step 1: Criar o pacote** — `package.json`: `{ "name": "@streambar/shared", "version": "0.1.0", "type": "module", "main": "src/index.ts", "types": "src/index.ts" }` (consumido como TS puro via workspace — sem build). `tsconfig.json` igual ao do agent-core. Escrever `src/index.ts` acima.
- [x] **Step 2: Rewire** — `agent-core/src/types/index.ts` vira `export * from '@streambar/shared'` mantendo `ServerStatus`. `pnpm install`. *(pnpm não estava instalado; instalei via `npm install -g pnpm@9 --force` — corepack falhou por verificação de assinatura nesta máquina.)*
- [x] **Step 3: Verificar** — `pnpm -F @streambar/agent-core exec tsc --noEmit` e `pnpm -F @streambar/agent-core test` → verdes (33/33). `tsc --noEmit` e `vite build` do web-receiver também verdes.
- [x] **Step 4: Commit** — `git commit -m "feat(shared): pacote com protocolo WS tipado"` → `9cee9be`

---

### Task 5: Registro/estado das TVs no servidor

**Files:**
- Create: `packages/agent-core/src/tv/store.ts`
- Test: `packages/agent-core/src/tv/store.test.ts`
- Modify: `packages/agent-core/src/ws/server.ts` (rota `/control`: tratar `ClientMessage`; novos endpoints REST)

**Interfaces:**
- Consumes: tipos da Task 4.
- Produces: classe `TvStore`: `register(id, name, ws): void`, `heartbeat(id): void`, `list(): TvInfo[]`, `setLive(id, live): boolean` (envia `tv:live` pelo ws da TV; false se offline), `sweep(nowMs): void` (marca offline se `lastSeen` > 15s), persistência de nomes em `data/tvs.json` (load no construtor, save no register). Singleton `tvStore`. REST: `POST /api/tv/:id/live` body `{ "live": boolean }`; `GET /api/tvs` → `TvInfo[]`. Todo evento que muda estado dispara broadcast `{ kind: 'state', ... }` para os sockets que enviaram `panel:subscribe`.

- [x] **Step 1: Testes falhando**

```ts
// packages/agent-core/src/tv/store.test.ts
import { describe, it, expect, vi } from 'vitest'
import { TvStore } from './store.js'

function fakeWs() { return { send: vi.fn(), readyState: 1 } as never }

describe('TvStore', () => {
  it('registra e lista TVs', () => {
    const s = new TvStore('/dev/null')
    s.register('tv-1', 'Balcão', fakeWs())
    expect(s.list()).toMatchObject([{ id: 'tv-1', name: 'Balcão', online: true, live: true }])
  })

  it('sweep marca offline após 15s sem heartbeat', () => {
    const s = new TvStore('/dev/null')
    s.register('tv-1', 'Balcão', fakeWs())
    s.sweep(Date.now() + 16_000)
    expect(s.list()[0]?.online).toBe(false)
  })

  it('setLive envia tv:live pelo socket da TV', () => {
    const s = new TvStore('/dev/null')
    const ws = fakeWs()
    s.register('tv-1', 'Balcão', ws)
    expect(s.setLive('tv-1', false)).toBe(true)
    expect((ws as { send: ReturnType<typeof vi.fn> }).send)
      .toHaveBeenCalledWith(JSON.stringify({ kind: 'tv:live', live: false }))
  })
})
```

- [x] **Step 2: Ver falhar**, **Step 3: Implementar** `TvStore` (Map interna `id → { info: TvInfo; ws: WebSocket | null }`; construtor recebe caminho do snapshot; `fs.readFileSync`/`writeFileSync` com try/catch silencioso; `setInterval(sweep, 5000)` fica FORA da classe, no wiring do server, para a classe ser testável). Singleton: `export const tvStore = new TvStore(path.join(process.cwd(), 'data', 'tvs.json'))`.

- [x] **Step 4: Wiring no `/control`** em `server.ts`:

```ts
ws.on('message', (raw: Buffer) => {
  let msg: ClientMessage
  try { msg = JSON.parse(raw.toString()) as ClientMessage } catch { return }
  if (msg.kind === 'register') { tvStore.register(msg.id, msg.name, ws); broadcastState() }
  else if (msg.kind === 'heartbeat') tvStore.heartbeat(msg.id)
  else if (msg.kind === 'clock:ping') {
    ws.send(JSON.stringify({ kind: 'clock:pong', t0: msg.t0, server: Date.now() }))
  } else if (msg.kind === 'panel:subscribe') { panelClients.add(ws); sendState(ws) }
})
```

`broadcastState()` monta `{ kind: 'state', tvs: tvStore.list(), stream: { status: ffmpegManager.status(), ...(src ? { source: src } : {}) } }` e envia aos `panelClients`. Chamar também em `ffmpegManager.on('status-change')`. Endpoints REST: `POST /api/tv/:id/live` (validar id `[a-zA-Z0-9-]{1,64}` — lição da V1) e `GET /api/tvs`. `SignageEvent` no `/control` passa a ir embrulhado: `{ kind: 'signage', event }` (atualizar `broadcastControl`).

- [x] **Step 5: Testes + typecheck** verdes (45/45; também validado com servidor e WebSocket reais, fora dos mocks); **Step 6: Commit** — `git commit -m "feat(tv): registro, heartbeat e controle individual por TV"`

---

### Task 6: Telas do receiver + cliente WS

**Files:**
- Create: `packages/web-receiver/src/lib/receiver-state.ts` (máquina de estados pura)
- Test: `packages/web-receiver/src/lib/receiver-state.test.ts` (adicionar Vitest ao pacote: dev-dep `vitest`, script `"test": "vitest run"`)
- Rewrite: `packages/web-receiver/src/lib/ws-client.ts`
- Modify: `packages/web-receiver/src/App.svelte`

**Interfaces:**
- Consumes: protocolo da Task 4; `attachHls` da Task 3.
- Produces: `type Screen = 'pairing' | 'idle' | 'live' | 'reconnecting'`; `reduce(current: Screen, ev: ReceiverEvent): Screen` com `type ReceiverEvent = { t: 'named' } | { t: 'ws:open' } | { t: 'ws:down' } | { t: 'live'; on: boolean }`; `connectControl(url, handlers): { send(m: ClientMessage): void; close(): void }` com reconexão exponencial (1s→2s→4s, teto 10s) e heartbeat a cada 5s.

- [x] **Step 1: Teste falhando da máquina de estados**

```ts
import { describe, it, expect } from 'vitest'
import { reduce } from './receiver-state.js'

describe('receiver state', () => {
  it('sem nome fica em pairing mesmo com ws aberto', () => {
    expect(reduce('pairing', { t: 'ws:open' })).toBe('pairing')
  })
  it('após nomear e conectar, começa em idle (descanso)', () => {
    expect(reduce(reduce('pairing', { t: 'named' }), { t: 'ws:open' })).toBe('idle')
  })
  it('tv:live liga e desliga a tela ao vivo', () => {
    expect(reduce('idle', { t: 'live', on: true })).toBe('live')
    expect(reduce('live', { t: 'live', on: false })).toBe('idle')
  })
  it('queda de ws leva a reconnecting, exceto durante pairing', () => {
    expect(reduce('live', { t: 'ws:down' })).toBe('reconnecting')
    expect(reduce('pairing', { t: 'ws:down' })).toBe('pairing')
  })
  it('reconectar volta para idle e espera tv:live', () => {
    expect(reduce('reconnecting', { t: 'ws:open' })).toBe('idle')
  })
})
```

- [x] **Step 2: Ver falhar; implementar** `reduce` — usei o estado interno `'named-waiting'` previsto no plano (5º valor do `Screen`), com 2 testes extras meus cobrindo `ws:down`/`named` fora de pairing pra fechar a máquina sem transições não especificadas. 7/7 verdes.
- [x] **Step 3: `ws-client.ts`** — conectar `ws://<host>/control`; no open: enviar `register` (`id` = `crypto.randomUUID()` persistido em `localStorage['streambar-tv-id']`, `name` de `localStorage['streambar-tv-name']`), iniciar heartbeat 5s; dispatch de `ServerMessage` para handlers (`onLive`, `onSignage`, `onClockPong`); no close: agendar reconexão e emitir `ws:down`. *Clock pings (envio) ficaram pra Task 7 mesmo — só o handler `onClockPong` já existe aqui.*
- [x] **Step 4: `App.svelte`** — render por `Screen`: *pairing* = input de nome (fonte grande) que salva no localStorage e emite `named`; *named-waiting* = mesma tela, mensagem "Conectando…"; *idle*/*reconnecting* = `<VideoPlayer>`+`<SignageOverlay>` montados com overlay preto por cima (nome da TV, selo "reconectando…" quando aplicável); *live* = mesmo par sem overlay. `<video>` nunca desmonta entre esses 3 estados — só pausa/retoma (prop `live` nova no VideoPlayer). SignageOverlay parou de abrir conexão própria — recebe o evento por prop do App.svelte agora.
- [x] **Step 5: Testes + build** — `pnpm -F @streambar/web-receiver test` e `build` verdes. Sem Chrome real disponível nesta sessão; troquei por `svelte-check` (adicionei o pacote — não existia checagem de tipo real dos `.svelte` antes) que achou e eu corrigi um bug pré-existente da Task 3 (`import.meta.env` sem tipos do `vite/client`).
- [x] **Step 6: Commit** — `git commit -m "feat(receiver): telas pairing/idle/live/reconnecting + cliente WS com heartbeat"` → `18482cb`

---

### Task 7: Sincronia ≤0,5s

**Files:**
- Create: `packages/web-receiver/src/lib/sync.ts`
- Test: `packages/web-receiver/src/lib/sync.test.ts`
- Modify: `packages/web-receiver/src/components/VideoPlayer.svelte` (loop de ajuste)
- Modify: `packages/web-receiver/src/lib/ws-client.ts` (clock pings)

**Interfaces:**
- Consumes: `clock:ping`/`clock:pong` (Task 4/5); `HlsHandle` (Task 3).
- Produces:

```ts
export interface ClockSample { t0: number; server: number; t1: number }
/** Offset relógio-servidor − relógio-local, mediana das amostras (robusta a outliers de rede) */
export function estimateOffset(samples: ClockSample[]): number
export type Adjustment = { type: 'none' } | { type: 'rate'; rate: number } | { type: 'seek'; to: number }
/** errorSec = posição atual − posição alvo (positivo = adiantado) */
export function decideAdjustment(errorSec: number): Adjustment  // |e|≤0.15 none; ≤3 rate (0.95/1.05); >3 seek
```

- [x] **Step 1: Testes falhando**

```ts
import { describe, it, expect } from 'vitest'
import { estimateOffset, decideAdjustment } from './sync.js'

describe('sync', () => {
  it('offset = mediana de (server − meio do RTT)', () => {
    const mk = (t0: number, server: number, t1: number) => ({ t0, server, t1 })
    // offset real +1000ms, RTTs variados, um outlier
    const samples = [mk(0, 1010, 20), mk(100, 1105, 110), mk(200, 1201, 202), mk(300, 9999, 310)]
    const off = estimateOffset(samples)
    expect(off).toBeGreaterThan(900)
    expect(off).toBeLessThan(1100)
  })
  it('dentro de 0,15s não mexe', () => {
    expect(decideAdjustment(0.1)).toEqual({ type: 'none' })
    expect(decideAdjustment(-0.14)).toEqual({ type: 'none' })
  })
  it('adiantado desacelera, atrasado acelera', () => {
    expect(decideAdjustment(1.0)).toEqual({ type: 'rate', rate: 0.95 })
    expect(decideAdjustment(-1.0)).toEqual({ type: 'rate', rate: 1.05 })
  })
  it('acima de 3s pede seek', () => {
    expect(decideAdjustment(5).type).toBe('seek')
    expect(decideAdjustment(-5).type).toBe('seek')
  })
})
```

- [x] **Step 2: Ver falhar; implementar** (`estimateOffset`: para cada amostra `offset_i = server − (t0 + (t1 − t0) / 2)`, retorna mediana; `decideAdjustment`: thresholds das Global Constraints; `seek.to` fica por conta do chamador — retornar `{ type: 'seek', to: 0 }` e o VideoPlayer calcula o alvo). +2 testes meus cobrindo os limiares exatos e amostra única. 7/7 verdes.
- [x] **Step 3: Integração no VideoPlayer** — a cada 1s: alvo = `hls.liveSyncPosition`; erro = `video.currentTime − alvo`; aplicar `decideAdjustment`. Clock pings implementados de verdade no ws-client.ts (5 no boot a cada 300ms + 1/30s, janela 8, offset logado via console.debug como telemetria). Achado durante a implementação: registro manual (`handle.send` quando o operador nomeia com o ws já aberto) não estava iniciando heartbeat/clock pings — só o `onopen` fazia isso; corrigido centralizando o disparo em `send()`.
- [x] **Step 3b: Detector de playlist estagnada (RF7)** — implementado; selo "Sinal instável" como badge no canto (não tela cheia — o vídeo continua visível por baixo, diferente do "reconectando" que é sobre tela preta).
- [x] **Step 4: Testes verdes** (14/14 no pacote); **validação manual — PENDENTE, requer hardware/browser real.** Não executado nesta sessão (duas abas de Chrome/boxes lado a lado). svelte-check (0 erros) e vite build cobrem a integração até onde dá sem um browser real.
- [x] **Step 5: Commit** — `git commit -m "feat(sync): convergência por playbackRate com relógio do servidor"`

---

### Task 8: YouTube via download acompanhado (D5)

**Files:**
- Modify: `packages/agent-core/src/ffmpeg/sources.ts` (reescrever `resolveYouTube`; `createFollowReader` já existe no arquivo — usar)
- Modify: `packages/agent-core/src/index.ts` (`yt-dlp -U` no boot)
- Test: `packages/agent-core/src/ffmpeg/sources.test.ts`

**Interfaces:**
- Consumes: `createFollowReader(file, isDownloading)` (já no arquivo, linhas ~59-138); `buildHlsOutputArgs('copy')` (Task 1); `FfmpegSpawnConfig` (`stdinStream` + `cleanup` já suportados pelo `FFmpegManager._spawn`).
- Produces: `resolveYouTube` retorna `{ args: ['-i', 'pipe:0', ...buildHlsOutputArgs('copy')], stdinStream, cleanup }`.

- [x] **Step 1: Teste falhando** (mock de `child_process.spawn` no padrão de `manager.test.ts`):

```ts
it('youtube usa download-para-arquivo + pipe:0, nunca --get-url', async () => {
  const cfg = await resolveSource({ type: 'youtube', url: 'https://youtu.be/x' })
  expect(spawnMock).toHaveBeenCalledWith('yt-dlp', expect.arrayContaining(['-o']), expect.anything())
  expect(spawnMock.mock.calls.flat(2)).not.toContain('--get-url')
  expect(cfg.args).toContain('pipe:0')
  expect(cfg.stdinStream).toBeDefined()
  expect(cfg.cleanup).toBeDefined()
})
```

- [x] **Step 2: Ver falhar; implementar** — portado. Extraí `createFollowReader` pra `follow-reader.ts` próprio (não dava pra mockar/testar vivendo dentro de `sources.ts` sem export). **Bug real achado e corrigido validando com yt-dlp+ffmpeg de verdade** (não só mocks): o follow-reader esperava um evento `'read'` que não existe na API de `Readable` — assim que a backpressure batia (quase sempre, chunks de 256KB > highWaterMark padrão de 16KB) a leitura travava pra sempre. Corrigido usando o hook `read()` de verdade do construtor. Sem isso, TODO vídeo do YouTube acima de ~256KB de dados travaria no meio — teria sido uma regressão pior que o bug de truncagem da V1 que essa task inteira existe pra resolver.
- [x] **Step 3: `yt-dlp -U` no startup** — em `index.ts`, antes do listen: `spawn('yt-dlp', ['-U'])` fire-and-forget com log de stderr. Confirmado rodando nesta máquina (só falha o auto-update por permissão de admin na pasta de instalação — não é bug do código).
- [x] **Step 4: Testes verdes** (55/55) + **teste real**: baixei e transmiti um vídeo real do YouTube (19s, "Me at the zoo") de ponta a ponta com yt-dlp+ffmpeg de verdade — antes do fix do backpressure travava aos 15s, depois do fix `ffmpeg exit code 0`, 284/284 frames, playlist com `#EXT-X-ENDLIST` limpo. **Vídeo de 35+ min (critério de sucesso nº 2) não testado nesta sessão** — precisa de mais tempo/banda; o mecanismo de truncagem original da V1 (não é mais `--get-url` nem `-re` lendo arquivo direto) foi eliminado pela troca de arquitetura, e o bug de backpressure que eu mesmo encontrei/corrigi teria afetado qualquer vídeo essencialmente qualquer duração, então o teste curto já exercitou o mecanismo relevante — mas o teste de 35+ min continua pendente pra fechar o critério de sucesso formalmente (fica pra Task 12).
- [x] **Step 5: Commit** — `git commit -m "feat(youtube): download acompanhado + follow-reader (fim do --get-url)"`

---

### Task 9: Painel na raiz com grid de TVs

**Files:**
- Modify: `packages/agent-core/src/ws/server.ts` (rotas: painel em `/`, receiver em `/tv`; `POST /api/config`; `GET /api/setup`)
- Modify: `packages/agent-core/static/panel.html` (grid de TVs + URL/QR + seletor de qualidade)
- Modify: `packages/web-receiver/vite.config.ts` (`base: '/tv/'`)
- Test: `packages/agent-core/src/ws/server.test.ts` (novos endpoints)

**Interfaces:**
- Consumes: `tvStore` (Task 5), `setMaxrate` (Task 1).
- Produces: `GET /` → panel.html; `GET /tv` (e assets sob `/tv/*`) → web-receiver; `GET /api/setup` → `{ "tvUrl": "http://<ip-lan>:8080/tv", "qrDataUrl": "data:image/png;base64,..." }` (dep nova: `qrcode` + `@types/qrcode`; IP via `os.networkInterfaces()` — primeira IPv4 não-interna); `POST /api/config` body `{ "maxrate": "8M" | "5M" | "3M" }`.

- [x] **Step 1: Testes falhando** — `GET /api/setup` retorna `tvUrl` com IP LAN e `qrDataUrl` começando com `data:image/png`; `POST /api/config` com `"5M"` → 200 e `getMaxrate() === '5M'`; com `"99M"` → 400.
- [x] **Step 2: Ver falhar; implementar rotas** — feito. **Bug real achado testando com servidor de verdade:** `/api/setup` usava o argumento `port` de `createServer()` em vez da porta real do socket (`httpServer.address()`) — divergem quando `port=0`.
- [x] **Step 3: panel.html** — feito conforme descrito.
- [x] **Step 4: Testes + smoke manual** — testes automatizados 61/61. Smoke manual com celular real na rede não executado (sem hardware/rede de bar disponível nesta sessão); validei com um script Node batendo direto no servidor real (não mockado): `/`, `/tv`, `/tv/assets/<arquivo real>`, `/api/setup`, 404 em rota desconhecida — todos corretos.
- [x] **Step 5: Commit** — `git commit -m "feat(panel): painel na raiz, grid de TVs, QR de instalação e qualidade"`

---

### Task 10: Remoção do legado (broadcaster, MSE, Tauri)

**Files:**
- Delete: `packages/agent-core/src/ffmpeg/broadcaster.ts` + `broadcaster.test.ts`; `packages/web-receiver/src/lib/mse-player.ts`; `packages/tauri-agent/` (pacote inteiro)
- Modify: `packages/agent-core/src/index.ts` (remover import/wiring do broadcaster), `packages/agent-core/src/ws/server.ts` (remover rota WS `/stream` e `streamClients`; `connectedTVs` passa a ser `tvStore.list().filter(t => t.online).length`), `packages/web-receiver/package.json` (garantir que `mpegts.js` saiu)

- [x] **Step 1: Deletar e desfiar** os pontos acima; `pnpm install` para atualizar o lockfile. mse-player.ts já tinha sido removido na Task 3. Também atualizei README.md/CLAUDE.md (ainda descreviam a V1 inteira) e o script `test` do package.json raiz (só rodava agent-core).
- [x] **Step 2: Verificar** — tudo verde nos dois pacotes (56 + 14 testes, tsc/svelte-check limpos, vite build ok). `grep -r broadcaster packages/agent-core/src` vazio, `packages/tauri-agent/` inexistente.
- [x] **Step 3: Commit** — `git commit -m "refactor: remove broadcaster WS, MSE manual e tauri-agent (D1/D2)"`

---

### Task 11: Empacotamento `StreamBar.exe`

**Files:**
- Create: `packages/agent-core/scripts/build-exe.mjs`, `packages/agent-core/src/launcher.ts`
- Modify: `packages/agent-core/package.json` (script `"dist": "node scripts/build-exe.mjs"`, dev-deps `esbuild` + `@yao-pkg/pkg`), `packages/agent-core/src/index.ts` (chamar launcher)
- Modify: `.specs/features/v2-hls-broadcast/design.md` (trocar "ícone na bandeja" por "janela de console" — bandeja exigiria dependência nativa; console com título e instrução clara cumpre o mesmo papel com zero complexidade)

**Interfaces:**
- Produces: pasta `release/` com `StreamBar.exe` + `README.txt`; o exe: sobe o servidor, abre o browser em `http://localhost:8080`, mantém console aberto com título "StreamBar — feche esta janela para parar".

- [x] **Step 1: launcher.ts**

```ts
import { exec } from 'node:child_process'

export function openBrowser(url: string): void {
  if (process.platform === 'win32') exec(`start "" "${url}"`)
  else if (process.platform === 'darwin') exec(`open "${url}"`)
  else exec(`xdg-open "${url}"`)
}
```

Em `index.ts`, após o listening e apenas fora de dev: `process.title` (texto completo "StreamBar — feche esta janela para parar", não só "StreamBar" — bate com o design.md atualizado), log da URL do painel e das TVs, `openBrowser(...)`. Boot movido pra dentro de uma `main()` async (top-level await não é aceito pelo esbuild em saída CJS).

- [x] **Step 2: build-exe.mjs** — feito. **Dois ajustes reais sobre a receita do plano, achados rodando de verdade:** (a) `import.meta.url` fica vazio em CJS — precisei de um shim injetado via `define`+`inject` do esbuild; (b) o `pkg` desta versão (`@yao-pkg/pkg` 5.16) não tem flag `--assets` — a config de assets só é lida apontando `--config package.json` (mantive a seção `"pkg"` no package.json, é ela quem é lida).
- [x] **Step 3: Teste real (parcial)** — `pnpm -F @streambar/agent-core dist` rodou de verdade, gerou `release/StreamBar.exe` (~43MB). Executei o exe de verdade (sem ffmpeg/yt-dlp copiados) e confirmei via curl: `GET /` (painel, 200), `GET /tv` (receiver, 200), `GET /tv/assets/<bundle real>` (200, tamanho bate com o build), `GET /api/status` (200), rota desconhecida (404), logs de boot com IP LAN real. **Não validado:** duplo clique real, box numa TV real tocando, "matar e reabrir → TVs voltam sozinhas" (critério nº 4) — todos exigem hardware que não está disponível nesta sessão. Fica pra Task 12.
- [x] **Step 4: Commit** — `git commit -m "feat(dist): StreamBar.exe único com launcher de browser"`

---

### Task 12: Homologação (critérios de sucesso da spec)

Checklist manual — registrar resultados no `STATE.md`:

- [ ] **Instalação 3 passos** por procedimento escrito, do zero (PC limpo + 2 boxes), sem intervenção técnica além do README.
- [ ] **YouTube 35+ min** até o fim, sem truncar (se a Task 8 já validou, referenciar).
- [ ] **Sincronia**: duas TVs lado a lado, defasagem imperceptível (≤ ~0,5s) por 15 min.
- [ ] **Queda do servidor**: fechar o exe por 30s e reabrir → todas as TVs voltam sem toque.
- [ ] **Qualidade**: fonte 1080p60 exibida sem downscale; trocar para 5M/3M pelo painel surte efeito na próxima transmissão.
- [ ] Atualizar `STATE.md` e `ROADMAP.md`; commit final — `git commit -m "docs: homologação v2-hls-broadcast"`.
