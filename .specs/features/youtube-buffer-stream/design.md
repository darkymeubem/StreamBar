# YouTube Buffer Stream — Design

## Fluxo

```
startYouTube(url)
  └─ spawn yt-dlp --no-part -o <tmp.mp4>    (baixa full-speed para arquivo)
  └─ waitForHeadStart(tmp, url)             (polling de tamanho via setTimeout)
        │  size >= HEAD_START_BYTES  ──►  startFFmpegFromFile(tmp, url)
        │  yt-dlp done & size>0      ──►  startFFmpegFromFile (vídeo curto)
        │  yt-dlp done & size==0     ──►  erro (download falhou)
        │  timeout                   ──►  erro (buffer insuficiente)
startFFmpegFromFile(tmp, url)
  └─ spawn ffmpeg -re -i pipe:0 ... STREAM_OUTPUT
  └─ startFollowReader(tmp, url, ffmpeg)   (tail -f nativo → ffmpeg.stdin)
        │  bytesRead > 0           ──►  ffmpeg.stdin.write (com backpressure/drain)
        │  EOF & yt-dlp vivo       ──►  ESPERA (setTimeout, não encerra)  ◄── anti premature-EOF
        │  EOF & yt-dlp concluído  ──►  ffmpeg.stdin.end()  (EOF real)
        │  stream trocou / ffmpeg morreu  ──►  fecha fd e sai
```

## Por que pipe + follow-reader (v2)

`ffmpeg -i <arquivo>` lendo um arquivo comum **encerra no primeiro EOF** — e o EOF de um arquivo que ainda está sendo baixado é só "o download ainda não chegou aqui", não o fim do vídeo. Quando o download do YouTube engasga (throttling) e o playhead de `-re` alcança o tail, o ffmpeg via `-i arquivo` sai com code 0 e o vídeo **corta antes do fim** (premature-EOF).

Solução: o ffmpeg passa a ler de `pipe:0`, alimentado por um **follow-reader** em Node (equivalente a `tail -f`, sem depender do binário `tail` — roda no Windows do dev e no Linux de produção). O reader lê o arquivo crescendo por posição e, ao chegar no fim do que já existe, **decide pelo estado do download**: se o yt-dlp ainda vive, agenda nova leitura (espera); só fecha `stdin` (EOF real para o ffmpeg) quando o yt-dlp concluiu. O disco continua desacoplando o download (full-speed) da reprodução (1x), então a truncagem-por-throttle original (R1) também não volta.

Pior caso sob download lento: o pipe fica sem dados por instantes → ffmpeg espera → micro-buffering nas TVs, nunca um corte.

## Constantes (env-configuráveis)

| Const | Default | Papel |
|---|---|---|
| `YT_HEAD_START_BYTES` | 8 MiB | buffer mínimo antes de transmitir |
| `HEAD_START_TIMEOUT_MS` | 30000 | aborta se não baixar o buffer a tempo |
| `HEAD_START_POLL_MS` | 250 | intervalo de checagem do tamanho |

## Decisões

- **Arquivo, não pipe:** elimina o estrangulamento (R1). `--no-part` faz o yt-dlp escrever direto no nome final, legível progressivamente.
- **Head-start por bytes** (não por segundos): não dependemos de saber o bitrate. 8 MiB ≈ vários segundos de qualquer stream progressivo.
- **Polling via `setTimeout`/`fs.statSync`:** simples, cancelável (checa `currentUrl === url`, mesmo padrão do `scheduleRestart`), e testável com fake timers + mock de `fs`.
- **yt-dlp `close` não mata ffmpeg** (R4): só loga. O follow-reader detecta `ytdlpProcess === null` no próximo EOF e fecha o pipe → ffmpeg encerra no fim real.
- **Follow-reader em vez de `-i arquivo`** (R8): elimina o premature-EOF. Backpressure via `stdin.write`/`drain` casa com o pacing `-re`. fd fechado ao parar/trocar/terminar.
- **Cleanup em `clearState`:** `fs.unlink` best-effort do `currentTmpFile`.
- **IPTV intocado** (R7): zero mudança no método e nos testes existentes.

## Estado novo

- `currentTmpFile: string | null` — caminho do arquivo atual; limpo em `clearState`.

## Interação com watchdog

- Crash do ffmpeg (code≠0, signal=null) → `scheduleRestart` → chama `startYouTube(url)` de novo (novo download, novo tmp). Replay do zero, aceitável para crash.
- Kill manual (SIGTERM) / EOF (code 0) → `clearState` + cleanup.

## Verificação

- Unit (mock `fs`/`spawn`): ffmpeg só sobe após o head-start; lê `-i pipe:0` com `-re`; o follow-reader **não** fecha `stdin` enquanto o yt-dlp vive e fecha quando ele conclui (regressão do premature-EOF); IPTV inalterado.
- **Real (manual, obrigatório):** vídeo de 35 min deve tocar até o fim sem truncar, inclusive simulando download lento (ex.: `--limit-rate` no yt-dlp ou rede ruim) — deve dar micro-buffering, nunca cortar; trocar de stream remove o tmp. Mocks não exercitam o FFmpeg lendo o pipe de verdade.
