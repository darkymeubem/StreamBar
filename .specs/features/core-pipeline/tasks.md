---

### 📄 `.specs/features/core-pipeline/tasks.md`

O agente vai usar este arquivo como uma lista de execução passo-a-passo. É imperativo que os passos sejam atômicos e na ordem exata de dependência.

```markdown
# Tasks: Core Stream Pipeline

- [ ] 1. **Setup Node/Express:** - Inicializar `package.json` na pasta `server/`.
  - Instalar dependências: `express`.
  - Instalar dev dependencies: `typescript`, `@types/node`, `@types/express`, `ts-node-dev`.
  - Criar `tsconfig.json` com `target: ES2022`, `moduleResolution: node`.

- [ ] 2. **Implementar FFmpegService (`src/services/ffmpeg.ts`):**
  - Criar classe com estado interno para armazenar a referência do processo atual e informações de status (url, type, startTime).
  - Método `stopStream()`: Mata processo anterior se existir.
  - Método `startYouTube(url)`: Usa `spawn` acoplando `yt-dlp` no `ffmpeg`.
  - Método `startIPTV(url)`: Usa `spawn` chamando `ffmpeg` diretamente.
  - Método `getStatus()`: Retorna o contrato `StatusResponse` do `design.md`.

- [ ] 3. **Implementar Rotas (`src/routes/source.ts`):**
  - Criar o Express Router.
  - Rota `POST /` (source): Lê body, valida `type`, chama serviço correspondente.
  - Rota `POST /stop`: Chama `stopStream()`.
  - Rota `GET /status`: Retorna resultado do `getStatus()`.

- [ ] 4. **Entrypoint (`src/index.ts`):**
  - Inicializar Express.
  - Adicionar middleware JSON (`express.json()`).
  - Registrar o router criado no passo 3 no path `/api/source` (e `/api/stop`, `/api/status`).
  - Ouvir na porta 3000.
```
