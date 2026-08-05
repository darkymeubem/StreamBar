# Arquitetura do Sistema — AV over IP

## Visão geral

```
[Operador / PWA]
      |
      | HTTP REST + WebSocket (Socket.io)
      v
[Servidor Central — Node.js]
      |                   \
      | spawn              | MQTT pub/sub
      v                   v
[FFmpeg + yt-dlp]    [Mosquitto Broker]
      |                   |
      | UDP Multicast      | MQTT sub
      | 239.0.0.1:1234    v
      +-----------> [TV Agent — Python]
                         |
                         | IPC Socket
                         v
                       [mpv Player]
                         |
                         v
                       [TV / Monitor]
```

## Componentes

### Servidor Central (`server/`)
- **Único ponto de controle** do pipeline de vídeo.
- Mantém **uma única instância** do processo FFmpeg ativo (`FFmpegService` Singleton).
- Expõe API REST para o painel e publica eventos via Socket.io.
- Subscreve tópicos MQTT para agregar telemetria das TV Boxes.

### Pipeline de Vídeo
- **YouTube:** `yt-dlp stdout` → pipe → `ffmpeg stdin` → UDP Multicast.
- **IPTV:** `ffmpeg` lê diretamente da URL com flags de reconexão automática.
- Saída sempre em **MPEG-TS** via `udp://239.0.0.1:1234`.

### TV Agent (`tv-agent/`)
- Roda como serviço `systemd` em cada TV Box.
- Subscreve comandos MQTT (`tv/{id}/cmd`) e publica heartbeat/métricas (`tv/{id}/status`, `tv/{id}/metrics`).
- Monitora o processo `mpv` via IPC Socket e reinicia automaticamente em caso de freeze.

### Frontend PWA (`client/`)
- Mobile-First, instalável no celular do operador sem App Store.
- Recebe atualizações de estado em tempo real via Socket.io (sem polling).
- Envia comandos ao backend via REST.

## Canais de comunicação

| Canal | Protocolo | Direção | Uso |
|---|---|---|---|
| Controle de UI | HTTP REST | Operador → Servidor | Trocar canal, parar stream |
| Estado em tempo real | WebSocket (Socket.io) | Servidor → Operador | Status das TVs no dashboard |
| Comandos às TVs | MQTT (`tv/{id}/cmd`) | Servidor → TV Agent | Play, stop, configurações |
| Telemetria das TVs | MQTT (`tv/{id}/status`) | TV Agent → Servidor | Heartbeat, frames, erros |
| Vídeo | UDP Multicast | Servidor → Todas as TVs | Stream MPEG-TS |

## Regras de isolamento

- Backend **nunca** fala diretamente com `mpv` — toda comunicação passa pelo TV Agent via MQTT.
- Toda mudança de fonte no servidor mata o processo FFmpeg anterior antes de criar o novo (sem processos zumbis).
- Sistema opera **exclusivamente em LAN** — sem exposição externa, sem autenticação no MVP (ver ADR 001).
