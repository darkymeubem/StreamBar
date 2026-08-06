# Registro de Estado de Sessão (STATE)

> Este arquivo reflete a V2 (branch `v2`, arquitetura HLS+hls.js). A V1
> (`main`, multicast+MQTT+mpv) foi abandonada — ver
> `.specs/features/v2-hls-broadcast/spec.md` para o porquê. O histórico da V1
> fica preservado no git (`git log main` / commits antigos deste arquivo).

## Última Modificação
- **Data:** 05 de Agosto de 2026
- **Branch:** `v2`
- **Status Geral:** Executando o plano `.specs/features/v2-hls-broadcast/tasks.md` (12 tasks). **Tasks 1–8 concluídas e commitadas**, Tasks 9–12 pendentes.

## Onde retomar

Seguir `tasks.md` a partir da **Task 9** (painel na raiz com grid de TVs). O plano já está escrito passo a passo em TDD — não precisa replanejar, só executar.

## Verificação atual (05/08/2026)
- **Testes agent-core (Vitest):** 55/55 ✅ (`pnpm -F @streambar/agent-core test`).
- **Testes web-receiver (Vitest):** 14/14 ✅ (`pnpm -F @streambar/web-receiver test`).
- **Typecheck:** `tsc --noEmit` limpo em `agent-core` e `web-receiver`; `svelte-check` limpo (0 erros) nos `.svelte`.
- **Build:** `vite build` do web-receiver ok (gera `agent-core/public/`).
- **Ambiente:** `pnpm` não vinha instalado nesta máquina (corepack falha por verificação de assinatura — usei `npm install -g pnpm@9 --force`). `pnpm-lock.yaml` na raiz é a fonte de verdade do monorepo.

## Marcos concluídos (v2-hls-broadcast)
- [x] **Task 1 — Saída HLS no pipeline:** `buildHlsOutputArgs('copy'|'transcode')`, maxrate configurável. **Achado real** (validando com ffmpeg de verdade, não só o array de args): faltava `-pix_fmt yuv420p` (fontes 4:2:2/4:4:4 quebram o profile `high`) e `-force_key_frames`/`-sc_threshold 0` (sem isso os segmentos saíam do tamanho do GOP, ~8s, não os 2s configurados — quebraria a sincronia da Task 7).
- [x] **Task 2 — Rota `/hls/*`:** playlist com `no-store`, segmentos com `no-cache`, bloqueio de path traversal.
- [x] **Task 3 — Receiver com hls.js:** troca mpegts.js/MSE manual por hls.js. **CHECKPOINT DE CAMPO (bloqueante da spec) ainda pendente** — precisa de uma TV box Android real com kiosk browser; nunca executado (sem hardware disponível nas sessões até agora). É o maior risco do projeto.
- [x] **Task 4 — `@streambar/shared`:** protocolo WS tipado (`Source`, `TvInfo`, `ClientMessage`, `ServerMessage`, etc.).
- [x] **Task 5 — `TvStore`:** registro/heartbeat/controle individual por TV, `POST /api/tv/:id/live`, `GET /api/tvs`.
- [x] **Task 6 — Telas do receiver:** pairing/idle/live/reconnecting + `ws-client.ts` reescrito com reconexão exponencial e heartbeat.
- [x] **Task 7 — Sincronia:** `estimateOffset`/`decideAdjustment` (telemetria) + loop de correção via `hls.liveSyncPosition` no VideoPlayer + detector de playlist estagnada. Validação real com 2+ TVs lado a lado (critério de sucesso nº 3) ainda pendente — precisa de hardware.
- [x] **Task 8 — YouTube download acompanhado:** fim do `--get-url`. **Bug real sério encontrado e corrigido** validando com yt-dlp+ffmpeg de verdade: o follow-reader esperava um evento `'read'` que não existe no Node — a leitura travava assim que batia backpressure (chunks de 256KB > highWaterMark de 16KB), ou seja, praticamente todo vídeo real travaria no meio. Corrigido com o hook `read()` real do `Readable`. Validado ponta a ponta com um vídeo real do YouTube (19s) — `ffmpeg exit 0`, todos os frames, playlist fechada corretamente. **Vídeo de 35+ min (critério de sucesso nº 2) ainda não testado** — fica pra Task 12.

## Riscos / dívida em aberto (tudo precisa de hardware real, nenhuma sessão até agora teve acesso)
1. **Checkpoint de campo da Task 3** — hls.js numa TV box Android real via kiosk browser. Bloqueante por design do plano: se falhar aqui, é preciso voltar ao design.
2. **Sincronia entre TVs reais** (Task 7, critério nº 3) — só validado localmente via unit tests da lógica pura.
3. **YouTube 35+ min** (Task 8, critério nº 2) — só validado com vídeo curto (19s); o mecanismo que causava truncagem na V1 foi eliminado pela troca de arquitetura + o bug de backpressure corrigido, mas falta a validação formal de duração longa.
4. **`StreamBar.exe`** (Task 11) — empacotamento ainda não implementado.
5. **Homologação completa** (Task 12) — checklist de campo nunca executado nesta arquitetura.

## Próximos passos imediatos
1. Task 9 — painel na raiz (`/`) com grid de TVs, QR de instalação, seletor de qualidade.
2. Task 10 — remover código legado (`broadcaster.ts`, MSE manual, `packages/tauri-agent` inteiro — a direção WS+MSE+Tauri já foi substituída pela HLS).
3. Task 11 — empacotar `StreamBar.exe` (launcher + pkg).
4. Task 12 — homologação de campo (requer PC + pelo menos 2 TV boxes Android reais).
