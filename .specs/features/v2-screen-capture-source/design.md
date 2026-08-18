# Design — StreamBar V2: Tela do PC como fonte de transmissão

**Spec:** [spec.md](spec.md) · **Status:** aprovado (planejamento 17/08/2026)
**Estende:** decisões D1–D6 de `.specs/features/v2-hls-broadcast/design.md` (não
reabre nenhuma delas)

## Decisões arquiteturais

| # | Decisão | Alternativa rejeitada | Motivo |
|---|---|---|---|
| D1 | `resolveScreen()` monta os args **sem spawnar processo auxiliar próprio** — entram direto no ffmpeg principal, mesmo padrão de `resolveIPTV`/`resolveFile` | Um processo auxiliar próprio (como `resolveYouTube` faz com yt-dlp) | Captura de tela não precisa de download nem de buffer de head-start — `gdigrab`/`dshow` já são inputs nativos do ffmpeg. Um processo a mais seria complexidade sem ganho e quebraria a suposição do watchdog de "matar 1 processo = limpo". |
| D2 | Áudio via **driver de áudio virtual dshow** (`virtual-audio-capturer`, pacote `screen-capture-recorder`), verificado por **preflight antes** de devolver `FfmpegSpawnConfig` | (a) Sem áudio; (b) tentar capturar e deixar o ffmpeg falhar sozinho | (a) Áudio é obrigatório (decisão de produto). (b) Um dshow inválido faria o ffmpeg sair com erro genérico que o watchdog trataria como "crash" e tentaria reiniciar 3× automaticamente — mascarando um problema de instalação atrás de um restart loop inútil. O preflight falha **antes** do `_spawn` chamar `spawn('ffmpeg', ...)` do processo principal, então nunca entra no watchdog — mesmo padrão de `waitForHeadStart` em `resolveYouTube`, que já lança e é capturado pelo try/catch de `manager.ts._spawn` → `_setStatus('error')` direto, sem restart. |
| D3 | Preflight roda `ffmpeg -list_devices true -f dshow -i dummy` e faz *string match* de `virtual-audio-capturer` no stderr acumulado | Lib nativa de enumeração de dispositivos Windows (WMI, etc.) | Zero dependência nova — reaproveita o próprio `ffmpeg.exe`, que já é dependência externa obrigatória do projeto. Esse comando sempre retorna exit code ≠0 (comportamento normal do ffmpeg pra esse flag) — por isso o preflight lê o **stderr acumulado no `close`**, não o exit code. |
| D4 | **Cursor do mouse visível por padrão** (comportamento default do `gdigrab`, sem `-draw_mouse 0`) | Ocultar cursor (`-draw_mouse 0`) | Decisão de produto — "grava exatamente o que está na tela", e o operador normalmente está navegando/clicando algo relevante que o público quer acompanhar. Reversível depois com uma flag se o feedback do bar disser o contrário — documentado como decisão consciente, não esquecimento. |
| D5 | `-use_wallclock_as_timestamps 1` em **ambos** os inputs (`gdigrab` e `dshow`) | Comando sem essa flag | `gdigrab` e `dshow` são dois relógios independentes sem timestamp compartilhado nativamente — sem essa flag, áudio e vídeo divergem (drift) ao longo de transmissões longas, mais perceptível ainda atrás do `-force_key_frames` a cada 2s. |
| D6 | Documentação do driver de áudio virtual entra no **README.md** (seção nova), não no `SETUP.md` | Estender `SETUP.md` | `SETUP.md` documenta a arquitetura V1 abandonada (Mosquitto/Python/tv-agent/client/server) — confirmado lendo o arquivo, não é suposição. `README.md` é o documento vivo do v2. Rebase completo do `SETUP.md` para v2 é cleanup fora do escopo desta feature. |
| D7 | `buildHlsOutputArgs('transcode', level)` ganha um segundo parâmetro opcional (default `'4.2'`, preserva IPTV/arquivo); `resolveScreen` passa `'5.1'` | Deixar `-level 4.2` fixo pra todas as fontes `'transcode'` | **Achado real de homologação (Task 6):** captura de tela com múltiplos monitores devolve um desktop composto mais largo que 1080p (`gdigrab` reportou 3286x1080 numa máquina com 2 monitores) — o ffmpeg real acusou `frame MB size (206x68) > level limit (8704)` com `-level 4.2`, um bitstream fora de especificação que decoders de hardware em TV box (o público-alvo real) costumam recusar mesmo que software decoders (Chrome) tolerem. `5.1` tem teto de macroblocos suficiente pra esse caso sem tocar em IPTV/arquivo, que nunca mudam de largura. |
| D8 | `-af aresample=async=1:min_hard_comp=0.100000:first_pts=0` no áudio de `resolveScreen` | Deixar sem filtro (confiar só em `-use_wallclock_as_timestamps 1` nos dois inputs) | **Achado real de homologação (Task 6):** mesmo com wallclock timestamps nos dois inputs, o log real mostrou `gdigrab` e `dshow` abrindo com ~0,6s de diferença entre si (`start:` de cada input) e o encoder AAC acusando `Non-monotonic DTS`/`Queue input is backward in time` continuamente — `dshow` entrega áudio em lotes, não amostra a amostra, e o offset inicial + esse jitter batem direto no encoder sem `-af`. `aresample=async` é o filtro padrão documentado pra essa combinação específica gdigrab+dshow: `async=1` deixa o resampler esticar/comprimir levemente pra manter o relógio de áudio monotônico, `first_pts=0` realinha o início dos dois streams. Não testado ainda em hardware real após a mudança — ver checklist da Task 6. |

## Fluxo de dados

```
Painel (panel.html)
  botão "Tela do PC" → POST /api/source { type: 'screen', url: '' }
        │
        ▼
ws/server.ts (POST /api/source)
  valida type ∈ {iptv, youtube, file, screen}
  para type === 'screen': url pode ser string vazia (única exceção à regra
  "url não pode ser vazia")
        │
        ▼
ffmpegManager.start({ type: 'screen', url: '' })   [fire-and-forget, como hoje]
        │
        ▼
FFmpegManager._spawn → resolveSource → resolveScreen()
  preflight: spawn('ffmpeg', ['-list_devices','true','-f','dshow','-i','dummy'])
  stderr contém "virtual-audio-capturer"?
    NÃO → throw Error(mensagem específica) → catch em _spawn →
          _setStatus('error') — nunca entra no watchdog de restart
    SIM → devolve FfmpegSpawnConfig { args: [...gdigrab+dshow+map+buildHlsOutputArgs] }
        │
        ▼
spawn('ffmpeg', config.args)  — processo ÚNICO, mesmo watchdog de sempre
        │
        ▼
HLS em <tmpdir>/streambar-hls/live.m3u8 → servido em /hls/* → TVs tocam via hls.js
(nenhuma mudança nesse trecho — TV/hls.js são cegos ao tipo de fonte)
```

## Comando ffmpeg final (`resolveScreen`)

```
-f gdigrab -framerate 30 -use_wallclock_as_timestamps 1 -i desktop
-f dshow -use_wallclock_as_timestamps 1 -i audio=virtual-audio-capturer
-map 0:v:0 -map 1:a:0
<...buildHlsOutputArgs('transcode')>
```

Sem `-map` explícito o ffmpeg escolheria os streams por heurística padrão — com
dois `-i`, isso é ambíguo/arriscado; `-map 0:v:0 -map 1:a:0` fixa vídeo do
primeiro input e áudio do segundo, sem depender de heurística.

**Nota crítica de implementação:** `manager.ts` chama `spawn('ffmpeg', config.args,
...)` **sem shell** — nunca incluir aspas literais (`"..."`) nos valores de args do
dshow (ex.: `audio=virtual-audio-capturer`, sem aspas), diferente da sintaxe usada
num terminal/shell.

## Reaproveitamento confirmado (sem mudanças)

- `packages/agent-core/src/hls/output.ts` (`buildHlsOutputArgs('transcode')`) —
  já força keyframe a cada 2s independente do GOP da fonte; exatamente o que
  captura de tela precisa, zero mudança nesse arquivo.
- `packages/agent-core/src/ffmpeg/manager.ts` (`_spawn`, watchdog) — já é
  genérico sobre `Source`; nenhuma mudança necessária.

## Erro no painel (RF9) — nota de escopo

Hoje `StreamState`/`ServerStatus` não carregam uma mensagem de erro, só o enum
`status` — o banner do painel é texto estático genérico. Propagar a mensagem real
do preflight (ex. "driver de áudio ausente") até o painel é trabalho de protocolo
(`errorMessage?: string` em `StreamState`/`ServerStatus`, exposto por
`FFmpegManager.getLastError()`) — descrito como **Task 5, recomendada mas
separável do MVP** em tasks.md. Sem essa task, RF9 é atendido parcialmente: o
motivo real do erro aparece no console do servidor (via `console.error` em
`_spawn`, já existente), e o painel mostra o banner genérico atual.

## Testes

- **Vitest (agent-core):** args do `resolveScreen` por cenário (device presente/
  ausente), reaproveitando o padrão de mock de `node:child_process` já usado em
  `sources.test.ts`; validação de `POST /api/source` para `type: 'screen'` em
  `server.test.ts`.
- **Campo (manual, Task 6 de tasks.md):** única forma de validar `gdigrab`/`dshow`
  de verdade — não dá pra mockar captura de tela real em CI. Cobre drift de
  áudio/vídeo (só perceptível depois de alguns minutos) e ausência de processos
  ffmpeg órfãos ao trocar de fonte.
