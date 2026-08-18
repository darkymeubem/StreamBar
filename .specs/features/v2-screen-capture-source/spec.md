# Spec — StreamBar V2: Tela do PC como fonte de transmissão

**Status:** aprovada (planejamento 17/08/2026)
**Estende:** `.specs/features/v2-hls-broadcast/spec.md` (RF1 — Fontes)

## Problema

Hoje o operador só transmite YouTube/IPTV/arquivo local. Às vezes o conteúdo já está
sendo exibido no próprio PC do bar (um site de apostas, um placar ao vivo num app
desktop, uma apresentação) e não existe como URL nem arquivo — só como "o que está
na tela agora". Falta uma quarta fonte que capture o desktop do mesmo Windows que já
roda o `StreamBar.exe` e o gere como HLS, igual às outras três.

**Fora de escopo (não confundir com):** screen-share remoto (WebRTC entre
dispositivos diferentes). Captura e geração de HLS acontecem na mesma máquina —
reaproveita 100% do pipeline HLS/watchdog existente.

## Requisitos funcionais

- **RF1-ext — Quarta fonte "Tela do PC":** o painel ganha um botão que inicia a
  transmissão da tela do servidor sem exigir preenchimento de URL.
- **RF2 (herdado de v2-hls-broadcast):** pipeline gera HLS a partir da captura,
  igual às outras fontes — mesmo `buildHlsOutputArgs('transcode')`, mesmos
  segmentos de ~2s com keyframe forçado.
- **RF8 — Áudio garantido:** a transmissão da tela inclui áudio do sistema,
  capturado via dispositivo de áudio virtual (dshow). Sem o dispositivo instalado,
  a fonte não inicia — não existe modo "silencioso" degradado no v1.
- **RF9 — Erro claro e acionável:** se o dispositivo de áudio virtual não for
  encontrado (ou a captura falhar de outra forma), o painel mostra uma mensagem
  específica citando o que falta — não apenas "erro genérico" (ver D2/D3 em
  design.md).
- **RF10 — Sem seletor de monitor (v1):** captura sempre o desktop primário/
  composto (`gdigrab -i desktop`). Ambientes multi-monitor capturam tudo (todas as
  telas concatenadas, comportamento nativo do gdigrab) — limitação conhecida e
  documentada, não um bug.

## Requisitos não-funcionais

- **RNF1-exceção — Quebra pontual da promessa "zero instalador":** a RNF1 original
  de `v2-hls-broadcast` ("três peças: exe, browser, ffmpeg — sem instalador") **não
  se aplica integralmente a esta fonte opcional**. Usar "Tela do PC" exige uma
  instalação manual única e documentada de um driver de áudio virtual
  (`screen-capture-recorder`) — não silenciosa, não empacotada no `StreamBar.exe`.
  As outras três fontes continuam com zero passo extra.
- **RNF-perf — Hardware de bar:** captura 1080p@30fps + transcode libx264
  `veryfast` no mesmo processo que já transcodifica IPTV — mesmo teto de CPU já
  assumido pela RNF5 de `v2-hls-broadcast`. Sem novo orçamento de CPU alocado.
- **RNF-empacotamento:** depende de `gdigrab`/`dshow` estarem habilitados no
  `ffmpeg.exe` que o operador baixa e coloca ao lado do `StreamBar.exe` (builds
  Windows padrão — gyan.dev "full"/"essentials" — já incluem ambos por padrão;
  não é bundled dentro do exe empacotado, é baixado à parte, igual hoje).

## Escopo do MVP (corte YAGNI)

**Dentro:** botão "Tela do PC" no painel; `resolveScreen` com preflight de áudio;
erro específico e acionável no painel quando o driver falta; documentação do passo
manual de instalação do driver.

**Fora (fase futura):** seletor de monitor; captura de uma janela específica
(`gdigrab -window_title`); cursor do mouse configurável (v1 usa o default do
gdigrab, visível — ver D4 em design.md); áudio por aplicação específica em vez de
todo o mixer do sistema; propagação de mensagem de erro real ao painel via
protocolo (Task 5 de tasks.md — recomendada, mas separável do MVP).

## Critérios de aceite

1. Clicar "Tela do PC" no painel (sem preencher URL) inicia transmissão da tela do
   servidor com áudio do sistema, visível em `/tv` em ≤10s.
2. Sem o driver de áudio virtual instalado, clicar "Tela do PC" resulta em erro
   visível (painel ou console do servidor — ver Task 5) citando o nome do
   dispositivo esperado — nunca uma transmissão muda ou um crash-loop do watchdog.
3. Matar o processo ffmpeg manualmente enquanto "Tela do PC" está ativa aciona o
   watchdog existente (`MAX_RESTARTS=3`) e ele volta a capturar sozinho.
4. Trocar de "Tela do PC" para YouTube/IPTV/arquivo (e vice-versa) funciona sem
   reiniciar o `StreamBar.exe` — reaproveita o `FFmpegManager.start()` existente,
   sem processos ffmpeg órfãos.
