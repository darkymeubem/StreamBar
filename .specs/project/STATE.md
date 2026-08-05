# Registro de Estado de Sessão (STATE)

## Última Modificação
- **Data:** 10 de Junho de 2026
- **Último commit:** `a71f41b` (pushed para origin/main)
- **Status Geral:** Milestones 1–4 + hardening + segurança. **Truncagem do YouTube:** mecanismo de premature-EOF **corrigido** via follow-reader (ffmpeg lê `pipe:0` que bloqueia no EOF enquanto o yt-dlp baixa; não corta mais, independente da causa). **Aberto:** suavidade sob SABR throttling (download ~1x → possível micro-buffering) — ver seção abaixo.

## Verificação atual (08/06/2026)
- **Testes server (Vitest):** 13/13 ✅ — watchdog FFmpeg + validação de ID de rota.
- **Testes tv-agent (pytest):** 12/12 ✅ — guard mpv, handle_command.
- **Typecheck:** `tsc --noEmit` limpo em `server/` e `client/` ✅.
- **Ressalva:** todos os testes são unitários com `child_process`/`subprocess` mockados. O pipeline de vídeo real, multicast e rede Wi-Fi ainda **não** foram exercitados por teste automatizado.

## Marcos Concluídos
- [x] Documento de Arquitetura de Alto Nível consolidado no `CLAUDE.md`.
- [x] Comandos CLI do FFmpeg, yt-dlp e mpv validados manualmente em laboratório via conexões TCP e UDP.
- [x] Definição da topologia de hardware e infraestrutura de rede (Roteador TP-Link EAP225 com AP Isolation desabilitado).
- [x] Specs SDD: `core-pipeline`, `tv-control`, `comm-bus`, `tv-individual-control`, `reliability-fixes`; codebase (`STACK.md`, `ARCHITECTURE.md`, `CONVENTIONS.md`).
- [x] **Milestone 1 — Core Stream Pipeline:** Express + TypeScript, `FFmpegService` (Singleton), rotas `POST /api/source`, `POST /api/stop`, `GET /api/status`. Teste com YouTube real: 16/16 (100%).
- [x] **Milestone 2 — Comm Bus (MQTT + Socket.io):** `TelemetryBus`, `TVStateStore` (watchdog 15s), `MqttService`, `SocketService`, `GET /api/tvs`. Integração: 8/8 (100%). Mosquitto via winget.
- [x] **Milestone 3 — Dashboard PWA (React + Vite + Tailwind):** grid de TVs reativo via Socket.io, busca YouTube com thumbnail/título, persistência de canais favoritos, banner "Ao Vivo" com botão Parar, abas Início/Canais.
- [x] **Milestone 4 — TV Agent (Python):** `agent.py` com paho-mqtt assinando `tv/{id}/command`, gerência remota do mpv (start/stop), watchdog do player. Mock-agent para Windows (publica MQTT sem Python/socket Unix).
- [x] **Controle individual por TV:** `POST /api/tv/:id/start` e `/stop`, broadcast de start a todas as TVs ao iniciar stream global, botões parar/ligar por card no `TVCard`.
- [x] **Hardening de confiabilidade (`reliability-fixes`):** watchdog FFmpeg com restart por detecção de signal (SIGTERM = manual, null = crash; máx 3 tentativas, backoff 3s), guard contra mpv duplicado (`pkill/pgrep --exact`), QoS 1 nos comandos MQTT, validação de formato do `:id`, banner `stream:error` na UI, feedback de erro nos botões e no save de canal, `yt-dlp -U` automático no startup, fragmentos yt-dlp em tmpdir.
- [x] **Segurança:** auth via Bearer token na API, auth no MQTT, log de erro do yt-dlp.

## EM ANDAMENTO — Truncagem de vídeos longos do YouTube (retomar aqui em 11/06)

**Sintoma:** vídeo de 35 min trunca em ~6-7 min. Roda liso até morrer, aí "não carrega mais".

**Já feito nesta sessão (commits na main, pushed):**
- `8e7b1ac` — fix(mosquitto): `listener 0.0.0.0` no dev (TVs remotas conectam).
- `a71f41b` — feat(ffmpeg): YouTube via **download-para-arquivo + head-start** em vez de pipe `yt-dlp | ffmpeg`. yt-dlp baixa pra `<tmpdir>/streambar-yt-*.mp4` (`--no-part`), FFmpeg lê o arquivo com `-re` após `YT_HEAD_START_BYTES` (8MB). yt-dlp encerrar não mata o FFmpeg. IPTV inalterado. Spec local: `.specs/features/youtube-buffer-stream/`. Testes 14/14, typecheck ok.

**Resultado do teste real (10/06):** ainda truncou (~6 min). O download-para-arquivo **não** decoplou como esperado.

**Hipótese (forte): SABR throttling.** O teste manual `yt-dlp` sem `--js-runtimes` pegou formato 18 (360p) e baixou full-speed (8 MiB/s, vídeo inteiro). O servidor usa `--js-runtimes node` → pega 1080p60 (confirmado no mpv) → YouTube entrega via SABR throttled a ~1x. Se o download vem a ~1x, o FFmpeg (lendo a 1x com `-re`) alcança o fim do arquivo → EOF → morria (premature-EOF).

**CORREÇÃO APLICADA (13/06): follow-reader.** O ffmpeg passou de `-i <arquivo>` para `-i pipe:0` alimentado por um leitor "tail -f" nativo em Node (`startFollowReader` em `ffmpeg.ts`). No EOF do arquivo, o reader **espera** mais bytes enquanto o yt-dlp vive, em vez de deixar o ffmpeg ver EOF e encerrar. Resultado: **não trunca mais, independente de SABR/velocidade**. Testes 15/15, typecheck ok. Spec/design: `.specs/features/youtube-buffer-stream/` (R8).

**AINDA ABERTO — suavidade sob SABR (validar em campo):**
- Se o download vier a ~1x (SABR no 1080p60), o follow-reader troca "cortar" por "micro-buffering": o playhead alcança o tail e o ffmpeg espera. Não corta, mas pode engasgar.
- Fix de **velocidade** (decoplar de novo) continua sendo o formato progressivo, mas é espinhoso: `22` (720p) hoje quase sempre indisponível, `18` é 360p (baixo p/ TV), e DASH exige merge (excluído — quebra leitura progressiva). Decisão de produto pendente (qualidade × confiabilidade).
- **Confirmar com log real:** rodar um vídeo longo e ver se dá micro-buffering (→ atacar formato/bitrate) ou se roda liso (→ encerrado).
- **Issue relacionado:** `Too many packets in the demuxer packet queues` (1080p60 alto bitrate vs `--demuxer-max-bytes=500K`). Mitigável com teto de bitrate no servidor (`-maxrate`/`-bufsize`) sem mexer no buffer obrigatório do mpv.

**Issue secundário (separado):** `Too many packets in the demuxer packet queues` — 1080p60 alto bitrate vs `--demuxer-max-bytes=500K` obrigatório. Causa buffering/micro-engasgo, não truncagem. Resolvido pelo mesmo fix de formato (720p) e/ou teto de bitrate (`-maxrate`/`-bufsize`).

## Bloqueios / Impedimentos Atuais
- Nenhum bloqueio técnico.

## Riscos / Dívida em Aberto
- **Homologação de campo nunca executada** — falta o stress-test de 24h contínuas previsto no M4.
- **Riscos externos sem cobertura de teste:** quebras frequentes do yt-dlp, dependência de config de roteador para multicast, `--demuxer-max-bytes`. Só falham em ambiente real.
- Telemetria do ambiente real (frames, perda de pacotes) ainda não observada em produção.

## Próximos Passos Imediatos
1. **Truncagem do YouTube: corrigida** (follow-reader). Validar em campo com vídeo longo se há micro-buffering sob SABR; se houver, decidir o tradeoff de formato/bitrate.
2. Stress-test de campo (24h contínuas) com TVs reais e telemetria observada.
3. Escrever unidades systemd (`tv-player.service`, `tv-agent.service`) com restart imediato e validar boot/recuperação.
4. Validar multicast real com AP Isolation OFF no EAP225.
