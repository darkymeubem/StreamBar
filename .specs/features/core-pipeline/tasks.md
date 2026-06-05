# Tasks: Core Stream Pipeline

- [x] 1. **Setup Node/Express** — Inicializar `package.json` na pasta `server/`.
  - Instalar dependências: `express`.
  - Instalar dev dependencies: `typescript`, `@types/node`, `@types/express`, `ts-node-dev`.
  - Criar `tsconfig.json` com `target: ES2022`, `moduleResolution: node`.

- [x] 2. **Implementar FFmpegService (`src/services/ffmpeg.ts`)**
  - Criar classe com estado interno para armazenar a referência do processo atual e informações de status (url, type, startTime).
  - Método `stopStream()`: Mata processo anterior se existir.
  - Método `startYouTube(url)`: Usa `spawn` acoplando `yt-dlp` no `ffmpeg`.
  - Método `startIPTV(url)`: Usa `spawn` chamando `ffmpeg` diretamente.
  - Método `getStatus()`: Retorna o contrato `StatusResponse` do `design.md`.

- [x] 3. **Implementar Rotas (`src/routes/source.ts`)**
  - Criar o Express Router.
  - Rota `POST /source`: Lê body, valida `type`, chama serviço correspondente.
  - Rota `POST /stop`: Chama `stopStream()`.
  - Rota `GET /status`: Retorna resultado do `getStatus()`.

- [x] 4. **Entrypoint (`src/index.ts`)**
  - Inicializar Express.
  - Adicionar middleware JSON (`express.json()`).
  - Registrar o router em `/api` (endpoints: `/api/source`, `/api/stop`, `/api/status`).
  - Ouvir na porta configurável via `PORT` env var, fallback 3000.
