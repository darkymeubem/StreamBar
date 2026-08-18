# Skill — FFmpeg e yt-dlp

Padrões deste projeto para spawnar, monitorar e matar processos de vídeo.

---

## Parâmetros de encoding obrigatórios

```
-c:v libx264 -preset ultrafast -tune zerolatency -c:a aac -f mpegts
```

Com GPU (quando `GPU_ENCODING=true`):
```
-c:v h264_nvenc -preset p1 -tune ll -c:a aac -f mpegts
```

Verificar disponibilidade: `ffmpeg -encoders | grep nvenc`

---

## Endereços de saída

| Modo | Comando |
|---|---|
| UDP Multicast (produção) | `udp://239.0.0.1:1234?ttl=10` |
| TCP (fallback/teste) | `tcp://0.0.0.0:1234?listen` |

---

## Por tipo de fonte

### YouTube
```typescript
const ytdlp = spawn('yt-dlp', ['-o', '-', '-f', 'best[ext=mp4]/best', url])
const ffmpeg = spawn('ffmpeg', ['-i', 'pipe:0', ...ENCODE_ARGS, OUTPUT])
ytdlp.stdout.pipe(ffmpeg.stdin)
```

### IPTV ao vivo
```typescript
spawn('ffmpeg', [
  '-reconnect', '1',
  '-reconnect_streamed', '1',
  '-reconnect_delay_max', '5',
  '-i', url,
  ...ENCODE_ARGS, OUTPUT
])
```

### Vídeo local (loop)
```typescript
spawn('ffmpeg', ['-re', '-stream_loop', '-1', '-i', path, ...ENCODE_ARGS, OUTPUT])
```

---

## Gerenciamento de processos

```typescript
// Sempre capturar close e error
ffmpeg.on('close', (code) => {
  if (code !== 0 && code !== null) {
    // processo morreu com erro
  }
})

ffmpeg.on('error', (err) => {
  // falha ao spawnar (ffmpeg não encontrado, etc.)
})

// Matar de forma limpa
function killAll() {
  ytdlp?.kill('SIGTERM')
  ffmpeg?.kill('SIGTERM')
}
```

**Nunca deixar processo zumbi.** Se matar o pai (yt-dlp), o FFmpeg para de receber dados e fecha sozinho via `SIGPIPE`. Verificar sempre.

---

## Flags do mpv no cliente

```bash
mpv <URL> \
  --cache=no \
  --latency-hacks=yes \
  --demuxer-max-bytes=500K \
  --input-ipc-server=/tmp/mpv-socket
```

`--demuxer-max-bytes=500K` é crítico — não remover.

---

## Troubleshooting

| Sintoma | Causa provável | Ação |
|---|---|---|
| yt-dlp falha com erro de formato | YouTube mudou formato | `yt-dlp -U` |
| FFmpeg fecha imediatamente | pipe stdin fechado | verificar se yt-dlp está vivo |
| Multicast não chega nas TVs | AP Isolation ON | verificar roteador |
| Alto dessync entre telas | TCP unicast em vez de UDP | confirmar que está usando multicast |

---

## Addendum (v2) — Captura de tela + áudio virtual

Ver `packages/agent-core/src/ffmpeg/sources.ts` (`resolveScreen`) para o padrão
real e atualizado — este arquivo documenta majoritariamente a V1 abandonada
(multicast/MQTT), não seguir o resto como referência de padrão ffmpeg (a
referência atual é `sources.ts`/`hls/output.ts`, arquitetura HLS do v2).

```
-f gdigrab -framerate 30 -use_wallclock_as_timestamps 1 -i desktop
-f dshow -use_wallclock_as_timestamps 1 -i audio=virtual-audio-capturer
-map 0:v:0 -map 1:a:0
```

- `-use_wallclock_as_timestamps 1` em **ambos** os inputs — `gdigrab` e `dshow`
  são relógios independentes; sem isso, áudio e vídeo divergem (drift) em
  transmissões longas.
- `spawn()` roda sem shell (`manager.ts`) — nunca incluir aspas literais nos
  args do dshow (`audio=virtual-audio-capturer`, sem aspas).
- Preflight obrigatório antes de spawnar o ffmpeg principal:
  `ffmpeg -list_devices true -f dshow -i dummy`, checar `virtual-audio-capturer`
  no stderr acumulado (exit code sempre != 0 pra esse flag, não é indicador de
  falha).
