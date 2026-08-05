# YouTube Buffer Stream — Spec

## Problema

Ao transmitir YouTube, o pipeline atual encadeia `yt-dlp -o - | ffmpeg -i pipe:0`. O consumidor ao vivo (mpv com buffer de 500K + backpressure TCP) **estrangula o yt-dlp**: a conexão dele com o YouTube fica ociosa esperando o player, o YouTube derruba a conexão lenta, e **vídeos longos truncam** (observado: vídeo de 35 min cortado em ~7 min; `yt-dlp` encerrado, FFmpeg viu EOF).

Comprovação: `yt-dlp` baixando **para arquivo** (sem player no meio) puxa o vídeo inteiro (148 MiB em 18s) sem truncar. Logo o conteúdo está disponível; o problema é o acoplamento download↔reprodução.

## Objetivo

Desacoplar download de reprodução para (a) eliminar a truncagem e (b) habilitar pacing real-time correto para multicast (ver [[project-udp-multicast-is-the-design]]).

## Requisitos

- **R1** — yt-dlp baixa em velocidade total para um arquivo temporário (não pipe). Nunca é throttled pelo player.
- **R2** — Reprodução começa em **head-start**: após um buffer inicial baixado (não espera o download completo). Latência de início baixa e constante, independente da duração do vídeo.
- **R3** — FFmpeg lê o arquivo com `-re` (pacing 1x). Em TCP funciona; em multicast (UDP) é o que garante late-join no ponto ao vivo sem despejar o arquivo de uma vez.
- **R4** — yt-dlp terminar **não** encerra o FFmpeg: o FFmpeg segue lendo o arquivo já baixado até o fim real do vídeo.
- **R8** *(v2)* — **Sem premature-EOF.** O FFmpeg não pode encerrar só porque o playhead alcançou o ponto já baixado de um download ainda em curso. Se alcançar, deve **esperar** mais bytes (degrada para um micro-buffering), não cortar. Só o EOF **real** (yt-dlp concluído + arquivo todo lido) encerra o stream.
- **R5** — Limpeza: o arquivo temporário é removido ao parar/trocar de stream (best-effort).
- **R6** — Watchdog de crash existente preservado (restart com backoff, máx 3).
- **R7** — Caminho **IPTV inalterado** (fonte já é ao vivo; continua `-i <url>` direto, sem `-re`, sem arquivo).

## Não-objetivos (v1)

- Merge de formatos DASH hi-qualidade (exige pós-merge, que quebra leitura progressiva). Mantém formato progressivo único, como hoje.
- Estado "buffering" dedicado na UI (durante o head-start, `isStreaming=false`).
- Teto de bitrate / downscale para multicast (item separado).

## Riscos conhecidos

- ~~**Premature-EOF:**~~ **RESOLVIDO em v2 (R8).** Antes: `ffmpeg -i <arquivo>` lendo um arquivo comum tratava "fim do que já baixou" como fim do vídeo e encerrava com code 0 (truncava silenciosamente quando o download engasgava). Agora o FFmpeg lê de `pipe:0` alimentado por um **follow-reader** (tail -f nativo em Node) que **bloqueia no EOF** enquanto o yt-dlp ainda baixa e só fecha o pipe no fim real. Ver design.md.
- **Micro-buffering sob download lento (v2):** se o download cair abaixo de 1x por um tempo, o playhead alcança o tail e o FFmpeg fica sem entrada momentaneamente → as TVs pausam (buffering) e retomam quando chega mais dado. Trocou-se "cortar o vídeo" por "pausar e continuar".
- **Lock de arquivo no Windows:** unlink pode falhar se o processo ainda segura o arquivo; é best-effort, o tmp órfão é limpo pelo SO. O follow-reader fecha o fd ao parar/trocar/terminar.
