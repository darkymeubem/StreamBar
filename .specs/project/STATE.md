# Registro de Estado de Sessão (STATE)

> Este arquivo reflete a V2 (branch `v2`, arquitetura HLS+hls.js). A V1
> (`main`, multicast+MQTT+mpv) foi abandonada — ver
> `.specs/features/v2-hls-broadcast/spec.md` para o porquê. O histórico da V1
> fica preservado no git (`git log main` / commits antigos deste arquivo).

## Última Modificação
- **Data:** 17 de Agosto de 2026
- **Branch:** `v2`
- **Status Geral:** Executando o plano `.specs/features/v2-hls-broadcast/tasks.md` (12 tasks). **Tasks 1–11 concluídas e commitadas**, só falta a **Task 12 (homologação de campo)**, que exige hardware real (PC + TV boxes Android) indisponível em todas as sessões até agora.

## Sessão 17/08/2026 — dois bugs reais achados e corrigidos (fora do plano de tasks)
1. **`crypto.randomUUID is not a function` no receiver (`web-receiver`).** `crypto.randomUUID()` só existe em secure context (HTTPS/localhost); as TVs abrem `/tv` via IP na LAN sobre HTTP puro. Corrigido com UUID v4 manual sobre `crypto.getRandomValues` (não é secure-context-gated) em `ws-client.ts`. Bundle rebuildado.
2. **Fontes YouTube 100% quebradas — `HTTP Error 403` em todo vídeo.** YouTube passou a exigir PO Token (proof-of-origin) em quase todo client do yt-dlp (rollout ago/2026, não é falha de um vídeo específico — testado contra múltiplos). Ver **ADR 004** em `DECISIONS.md` pra decisão completa. Resumo: `sources.ts` passou a usar client `mweb` + `--js-runtimes node`; nova dependência externa `bgutil-ytdlp-pot-provider` (servidor local :4416, auto-gerenciado pelo `agent-core` via `src/ffmpeg/pot-server.ts`, best-effort no boot) + plugin do yt-dlp (instalação manual única, ver `SETUP.md`). Validado ponta a ponta: download real, HLS produzindo segmentos, TV real conectada consumindo o stream.
   - Bônus: `sources.ts` também não logava mais o stderr real do yt-dlp em falha (só o exit code) — corrigido, guarda as últimas 20 linhas e despeja no erro.
   - **Pendência nova para a Task 12/12:** a homologação de campo agora também depende de instalar o `bgutil-ytdlp-pot-provider` na máquina de produção antes de testar fontes YouTube — não está no checklist original de `tasks.md`, adicionar antes de rodar.

## Onde retomar

Tudo que dá pra fazer sem hardware está feito. A partir daqui, o que falta é
**executar o checklist da Task 12** (`tasks.md`) num ambiente real: PC Windows
+ pelo menos 2 TV boxes Android na mesma rede. Não precisa replanejar nada —
só rodar os testes de campo e registrar o resultado.

## Verificação atual (05/08/2026)
- **Testes agent-core (Vitest):** 56/56 ✅ (`pnpm -F @streambar/agent-core test`).
- **Testes web-receiver (Vitest):** 14/14 ✅ (`pnpm -F @streambar/web-receiver test`).
- **Typecheck:** `tsc --noEmit` limpo em `agent-core` e `web-receiver`; `svelte-check` limpo (0 erros) nos `.svelte`.
- **Build:** `vite build` do web-receiver ok; `pnpm -F @streambar/agent-core dist` gera `StreamBar.exe` (~43MB) de verdade.
- **Ambiente:** `pnpm` não vinha instalado nesta máquina (corepack falha por verificação de assinatura — usei `npm install -g pnpm@9 --force`). `pnpm-lock.yaml` na raiz é a fonte de verdade do monorepo.

## Marcos concluídos (v2-hls-broadcast)
- [x] **Task 1 — Saída HLS no pipeline.** Achado real: faltava `-pix_fmt yuv420p` + `-force_key_frames`/`-sc_threshold 0` (segmentos saíam do tamanho do GOP, ~8s, não os 2s configurados).
- [x] **Task 2 — Rota `/hls/*`:** no-store na playlist, no-cache nos segmentos, bloqueio de path traversal.
- [x] **Task 3 — Receiver com hls.js.** **CHECKPOINT DE CAMPO (bloqueante da spec) ainda pendente** — é o maior risco do projeto, ver abaixo.
- [x] **Task 4 — `@streambar/shared`:** protocolo WS tipado.
- [x] **Task 5 — `TvStore`:** registro/heartbeat/controle individual, `POST /api/tv/:id/live`, `GET /api/tvs`.
- [x] **Task 6 — Telas do receiver:** pairing/idle/live/reconnecting + `ws-client.ts` com reconexão exponencial e heartbeat.
- [x] **Task 7 — Sincronia:** correção via `hls.liveSyncPosition` + detector de playlist estagnada.
- [x] **Task 8 — YouTube download acompanhado.** Bug sério achado e corrigido: follow-reader esperava um evento `'read'` inexistente no Node — travava assim que batia backpressure (praticamente todo vídeo real). Corrigido com o hook `read()` real do `Readable`. Validado com vídeo real (19s) ponta a ponta.
- [x] **Task 9 — Painel na raiz:** grid de TVs (WS `panel:subscribe`), QR de instalação (`/api/setup`), seletor de qualidade (`/api/config`). Achado: `/api/setup` usava o argumento `port` em vez da porta real do socket.
- [x] **Task 10 — Remoção do legado:** `broadcaster.ts`, MSE manual e `packages/tauri-agent` inteiro removidos. README.md/CLAUDE.md atualizados (ainda descreviam a V1 inteira).
- [x] **Task 11 — `StreamBar.exe`:** empacotamento real com esbuild + `@yao-pkg/pkg`. Três bugs reais achados e corrigidos rodando o build de verdade: top-level await incompatível com CJS, `import.meta.url` vazio em CJS (shim), e a flag `--assets` do pkg não existe nesta versão (config só via `--config package.json`). Validado com curl contra o exe real: painel, receiver e assets servidos corretamente.

## Riscos / dívida em aberto — tudo exige hardware real, nenhuma sessão até agora teve acesso
1. **Checkpoint de campo da Task 3** — hls.js numa TV box Android real via kiosk browser. Bloqueante por design do plano: se falhar aqui, é preciso voltar ao design. **Este é o item mais importante a validar antes de considerar o projeto pronto.**
2. **Sincronia entre TVs reais** (Task 7, critério nº 3) — só validado localmente via unit tests da lógica pura.
3. **YouTube 35+ min** (Task 8, critério nº 2) — só validado com vídeo curto (19s); o mecanismo que causava truncagem na V1 foi eliminado pela troca de arquitetura + o bug de backpressure corrigido, mas falta a validação formal de duração longa.
4. **`StreamBar.exe` em campo** — duplo clique real, box tocando, "matar e reabrir → TVs voltam sozinhas" (critério nº 4) nunca testados. Agora também depende do `bgutil-ytdlp-pot-provider` instalado à parte (ver ADR 004) — não vendorizado no exe empacotado, precisa ser instalado manualmente na máquina antes do teste.
5. **Homologação completa** (Task 12) — checklist de campo nunca executado nesta arquitetura.

## Próximos passos imediatos
1. Task 12 — homologação de campo, na ordem do checklist em `tasks.md`: instalação em 3 passos por pessoa leiga, YouTube 35+min, sincronia entre 2 TVs lado a lado, queda/religamento do servidor, qualidade 1080p60 sem downscale. Requer PC Windows + pelo menos 2 TV boxes Android reais na mesma rede.
2. Se o checkpoint de campo da Task 3 falhar (hls.js não roda bem na TV box), voltar ao design antes de prosseguir — não adiantar mais nada até resolver isso.
