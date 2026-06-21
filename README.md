# StreamBar v2

Sistema de transmissão de vídeo para TVs de bares via WebSocket + MSE.

## Arquitetura

```
PC do Caixa (Windows) → Agente Local (Node.js) → WebSocket → TV Browser (Svelte + MSE)
```

## Pré-requisitos

- Node.js 20+
- pnpm 9+
- FFmpeg (no PATH)
- yt-dlp (no PATH, para YouTube)

## Desenvolvimento (Lab Test)

```bash
# 1. Instalar dependências
pnpm install

# 2. Build do web-receiver (serve os arquivos estáticos para as TVs)
pnpm --filter @streambar/web-receiver build

# 3. Iniciar o agent-core
pnpm --filter @streambar/agent-core dev
# → Servidor em http://localhost:8080
# → TVs abrem http://<ip-do-pc>:8080 no browser

# Ou iniciar tudo junto (agent-core + Vite HMR):
pnpm dev
```

> **Nota de dev:** ao usar `pnpm dev`, o web-receiver é servido pelo Vite em `:5173` com
> HMR. As TVs devem apontar para `:5173` durante o desenvolvimento. Para testes em TV
> real, faça o build primeiro (`pnpm --filter @streambar/web-receiver build`) e depois
> aponte para `:8080`.

## Testar o pipeline

```bash
# Iniciar stream IPTV
curl -X POST http://localhost:8080/api/source \
  -H "Content-Type: application/json" \
  -d '{"type":"iptv","url":"http://example.com/stream.m3u8"}'

# Verificar status
curl http://localhost:8080/api/status

# Exibir promoção nas TVs
curl -X POST http://localhost:8080/api/signage \
  -H "Content-Type: application/json" \
  -d '{"action":"show_promo","title":"Cerveja","description":"Gelada e barata","price":"R$ 8"}'

# Limpar promoção
curl -X POST http://localhost:8080/api/signage \
  -H "Content-Type: application/json" \
  -d '{"action":"clear"}'

# Parar stream
curl -X POST http://localhost:8080/api/stop
```

## Build completo

```bash
# Gera packages/agent-core/public/ e packages/agent-core/dist/
pnpm build
```

## Estrutura

```
packages/
├── agent-core/     # Node.js sidecar — FFmpeg, WebSocket, REST API
├── web-receiver/   # Svelte 5 — player MSE + overlay de signage
└── tauri-agent/    # Tauri v2 shell — wrapper desktop Windows (requer Rust)
```

## Tauri (Fase 2)

O Tauri shell requer Rust. Instalar via https://rustup.rs/ e depois:

```bash
cd packages/tauri-agent
pnpm tauri dev
```

---

> **v1 (legado):** A arquitetura anterior (MQTT + mpv + UDP Multicast + React dashboard)
> está em `server/`, `client/` e `tv-agent/`. Consulte `SETUP.md` para instruções de
> setup do ambiente v1.
