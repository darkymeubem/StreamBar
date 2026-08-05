# Tasks: StreamBar v2 — Fundação Arquitetural

## Status Geral: 🔄 Em Execução (branch v2)

---

## Task 1 — Monorepo Scaffold
**Status:** ⏳ Pendente  
**Dependências:** nenhuma

- [ ] Criar `pnpm-workspace.yaml` na raiz com `packages/*`
- [ ] Criar `packages/agent-core/package.json` (name: `@streambar/agent-core`, scripts: dev/build/test)
- [ ] Criar `packages/agent-core/tsconfig.json` (target ES2022, module NodeNext)
- [ ] Criar `packages/web-receiver/package.json` (name: `@streambar/web-receiver`, Svelte 5 + Vite)
- [ ] Criar `packages/tauri-agent/package.json` (name: `@streambar/tauri-agent`)
- [ ] Root `package.json` com script `dev` paralelo (agent-core + web-receiver)
- [ ] `.gitignore` atualizado para `node_modules`, `dist`, `*.exe`

---

## Task 2 — agent-core: Types + HTTP/WS Server Skeleton
**Status:** ⏳ Pendente  
**Dependências:** Task 1

- [ ] `src/types/index.ts`: `Source`, `SignageEvent`, `ServerStatus`
- [ ] `src/ws/server.ts`: HTTP server na porta :8080, handler de arquivos estáticos, roteamento de WS upgrade para `/stream` e `/control`
- [ ] `src/index.ts`: wiring — instancia server, expõe `startServer()`
- [ ] Teste: requisição HTTP para `/api/status` retorna JSON com estrutura correta

---

## Task 3 — agent-core: FFmpegManager
**Status:** ⏳ Pendente  
**Dependências:** Task 2

- [ ] `src/ffmpeg/manager.ts`: classe `FFmpegManager` com `start()`, `stop()`, `status()`, EventEmitter para stdout
- [ ] `src/ffmpeg/sources.ts`: resolver IPTV (URL direta) + YouTube (yt-dlp follow-reader portado da v1)
- [ ] Singleton garantido: `start()` sempre chama `stop()` antes
- [ ] `stop()`: SIGTERM → aguarda exit (3s timeout) → SIGKILL se necessário
- [ ] Watchdog: max 3 restarts com backoff 3s
- [ ] Testes Vitest (mock `child_process`):
  - [ ] Garantia de singleton (segundo `start()` mata o primeiro)
  - [ ] `stop()` aguarda exit antes de resolver
  - [ ] Watchdog para após 3 falhas com status `error`

---

## Task 4 — agent-core: Broadcaster
**Status:** ⏳ Pendente  
**Dependências:** Task 3

- [ ] `src/ffmpeg/broadcaster.ts`: classe `Broadcaster` com `pipe(stdout)`, `addClient(ws)`, `removeClient(ws)`
- [ ] Fan-out: cada chunk lido do stdout é enviado para todos os clients WS conectados
- [ ] TV que conecta depois do início recebe a partir do live edge (sem buffer histórico)
- [ ] Teste de integração: mock de stdout emite 3 chunks; 2 clients devem receber os 3 chunks idênticos

---

## Task 5 — agent-core: REST API
**Status:** ⏳ Pendente  
**Dependências:** Task 3, Task 4

- [ ] `POST /api/source` → `manager.start(source)`, retorna `{ ok: true }`
- [ ] `POST /api/stop` → `manager.stop()`, retorna `{ ok: true }`
- [ ] `POST /api/signage` → broadcast JSON para todos os clients `/control`, retorna `{ ok: true }`
- [ ] `GET /api/status` → retorna `ServerStatus` com `connectedTVs` contado ao vivo
- [ ] Teste: cada endpoint retorna shape correto

---

## Task 6 — web-receiver: Svelte Scaffold + MSE Player
**Status:** ⏳ Pendente  
**Dependências:** Task 1

- [ ] Init Svelte 5 + Vite + Tailwind em `packages/web-receiver/`
- [ ] `src/lib/mse-player.ts`: wrapper `mpegts.js` — `createMsePlayer(videoEl, wsUrl)` retorna `{ connect, destroy }`
- [ ] Config mpegts.js: `liveBufferLatencyChasing: true`, max 1.5s, min 0.5s
- [ ] `src/lib/ws-client.ts`: `createWsClient(url, onMessage)` com backoff exponencial (1→2→4→8→16s)
- [ ] `src/components/VideoPlayer.svelte`: `<video autoplay muted playsinline>` + mse-player no `onMount`/`onDestroy`
- [ ] Host do WS inferido de `window.location.hostname` (funciona em qualquer IP)
- [ ] `src/App.svelte`: monta `VideoPlayer` e `SignageOverlay`

---

## Task 7 — web-receiver: SignageOverlay
**Status:** ⏳ Pendente  
**Dependências:** Task 6

- [ ] `src/components/SignageOverlay.svelte`: `fixed inset-0 z-10 pointer-events-none`
- [ ] Conecta ao WS `/control` via `createWsClient`
- [ ] Processa `show_promo` → exibe card Tailwind com `title`, `description`, `price`
- [ ] Processa `clear` → remove card
- [ ] Processa `ping` → ignora (keepalive)
- [ ] Card visualmente distinguível (fundo escuro semitransparente, texto branco)

---

## Task 8 — Tauri v2 Shell
**Status:** ⏳ Pendente  
**Dependências:** Task 1

- [ ] Init Tauri v2 em `packages/tauri-agent/` com `cargo tauri init`
- [ ] `src-tauri/src/main.rs`: cria janela principal (URL: `http://localhost:8080`), system tray com opção "Sair"
- [ ] Sidecar: configura `agent-core` como sidecar em `tauri.conf.json` *(Fase 2)*
- [ ] Spawn do sidecar no `setup()` do app Tauri *(Fase 2 — requer Rust instalado)*
- [ ] Kill do sidecar no `on_window_event(CloseRequested)` *(Fase 2)*
- [ ] CSP policy: permite `ws://localhost:8080` e `http://localhost:8080`

---

## Task 9 — Build Pipeline
**Status:** ⏳ Pendente  
**Dependências:** Tasks 1–8

- [ ] `web-receiver` Vite config: `outDir: '../agent-core/public'`
- [ ] Root `build` script: `pnpm --filter web-receiver build && pnpm --filter agent-core build && pnpm --filter tauri-agent build`
- [ ] `agent-core/src/index.ts`: serve `./public/` como estático quando existe
- [ ] Dev proxy: em dev, agent-core proxies `/` para Vite :5173 (hot reload no browser da TV)
- [ ] Documentar no README: `pnpm dev` para lab test sem Tauri

---

## Critérios de Conclusão da Feature

- [ ] `pnpm dev` inicia agent-core em :8080 e Vite em :5173
- [ ] Browser abrindo `http://localhost:8080` exibe `VideoPlayer` conectado ao WS
- [ ] `POST /api/source` com URL IPTV → vídeo toca no browser com latência < 2s
- [ ] Mesma URL acessada de Samsung Smart TV na LAN → vídeo toca
- [ ] `POST /api/signage show_promo` → banner aparece em todas as telas
- [ ] Segundo `POST /api/source` → canal troca, nenhum processo zumbi no Windows
- [ ] URL YouTube → head-start funciona, sem truncagem
