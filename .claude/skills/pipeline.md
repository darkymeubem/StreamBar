# Pipeline — AV over IP para Bares e Restaurantes

## Objetivo do Produto

Sistema de transmissão simultânea de vídeo para múltiplas TVs no mesmo local físico.
Fontes suportadas: IPTV ao vivo, YouTube, vídeo local.
Público-alvo: bares, restaurantes, estabelecimentos comerciais.

---

## Decisões de Produto

- **Sem autenticação no MVP** — segurança via rede local, login vem na V2
- **Interface web (PWA)** — mobile-first, funciona no celular do operador como app
- **Busca YouTube integrada** — operador pesquisa e transmite sem copiar link
- **Sistema de favoritos** — salva canais IPTV e playlists para 1 clique
- **Wireless total** — sem cabo de rede por TV, só Wi-Fi
- **Roteador próprio no kit** — nunca depende do modem da operadora

---

## Arquitetura Final

```
FONTE (IPTV / YouTube / Vídeo local)
              ↓
    Servidor Central (PC principal)
    - yt-dlp: extrai stream do YouTube
    - FFmpeg: processa e distribui
    - MQTT Broker: comandos e telemetria
    - Backend Express: API REST + WebSocket
    - Dashboard Web PWA: UI simples para operador
              ↓
         Roteador TP-Link EAP225
         AP Isolation = OFF
         (Wi-Fi — produção)
              ↓
   TV-01        TV-02        TV-N
   TV Box       TV Box       TV Box
   Amlogic      Amlogic      Amlogic
   S905X3       S905X3       S905X3
   mpv          mpv          mpv
   TV Agent     TV Agent     TV Agent
   (Python)     (Python)     (Python)
              ↓
            HDMI
              ↓
           Tela da TV
```

---

## Stack Tecnológica

| Camada                  | Tecnologia                     |
| ----------------------- | ------------------------------ |
| Pipeline de vídeo       | FFmpeg                         |
| Extração YouTube        | yt-dlp                         |
| Player nos clientes     | mpv                            |
| Backend                 | Node.js + TypeScript + Express |
| WebSocket               | Socket.io                      |
| Broker                  | Mosquitto (MQTT)               |
| Dashboard               | React + Tailwind (PWA)         |
| TV Agent                | Python + paho-mqtt             |
| Banco de dados          | SQLite → PostgreSQL            |
| Gerenciador de serviços | systemd (Linux)                |

---

## Protocolos

| Protocolo     | Uso                                | Quando                         |
| ------------- | ---------------------------------- | ------------------------------ |
| UDP Multicast | vídeo para TVs                     | Wi-Fi com roteador configurado |
| TCP Unicast   | vídeo para TVs                     | fallback / testes              |
| HLS           | acesso remoto, celular do operador | qualquer rede                  |
| MQTT          | comandos e heartbeat               | sempre                         |
| WebSocket     | dashboard tempo real               | sempre                         |

---

## Hardware

### Servidor

- PC dedicado no estabelecimento
- Não usar para outras tarefas durante transmissão
- RTX 3050 disponível: usar h264_nvenc quando estável

### Clientes (por TV)

| Hardware                      | Custo     | Recomendação               |
| ----------------------------- | --------- | -------------------------- |
| TV Box Linux (Amlogic S905X3) | R$150-250 | ✅ produção, escala barata |
| Raspberry Pi 4                | R$400-600 | ✅ produção segura         |
| Mini PC x86 (Beelink)         | R$500-800 | clientes premium           |
| PC/notebook antigo            | R$0       | lab e testes               |

### Kit de Instalação (por estabelecimento)

| Item                    | Custo          |
| ----------------------- | -------------- |
| Roteador TP-Link EAP225 | ~R$250         |
| TV Box por TV           | R$150-250 cada |
| Cabo HDMI por TV        | ~R$20 cada     |

---

## Rede em Produção

```
Modem operadora (qualquer)
        ↓ cabo
Roteador próprio (TP-Link EAP225 ~R$250)
AP Isolation = OFF
        ↓ Wi-Fi
Servidor + TV Boxes
```

**Regra:** nunca depender do modem da operadora.
O roteador faz parte do kit de instalação.

---

## Backend — Estrutura

```
server/
├── src/
│   ├── index.ts              ← entry point
│   ├── routes/
│   │   └── source.ts         ← POST /api/source, GET /api/status, POST /api/stop
│   ├── services/
│   │   └── ffmpeg.ts         ← spawna/mata FFmpeg e yt-dlp
│   └── socket/
│       └── index.ts          ← WebSocket status TVs
├── package.json
└── tsconfig.json
```

### Endpoints MVP

```
POST /api/source    → troca fonte (YouTube URL ou IPTV URL)
GET  /api/status    → retorna status das TVs
POST /api/stop      → para a transmissão
```

### Gerenciamento de processos

```typescript
import { spawn, ChildProcess } from "child_process";

let ffmpegProcess: ChildProcess | null = null;

// YouTube
function startYouTube(url: string) {
  const ytdlp = spawn("yt-dlp", ["-o", "-", "-f", "best[ext=mp4]/best", url]);
  ffmpegProcess = spawn("ffmpeg", [
    "-i",
    "pipe:0",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "zerolatency",
    "-c:a",
    "aac",
    "-f",
    "mpegts",
    "udp://239.0.0.1:1234?ttl=10",
  ]);
  ytdlp.stdout.pipe(ffmpegProcess.stdin);
}

// IPTV
function startIPTV(url: string) {
  ffmpegProcess = spawn("ffmpeg", [
    "-reconnect",
    "1",
    "-reconnect_streamed",
    "1",
    "-i",
    url,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "zerolatency",
    "-c:a",
    "aac",
    "-f",
    "mpegts",
    "udp://239.0.0.1:1234?ttl=10",
  ]);
}

function stopStream() {
  ffmpegProcess?.kill();
  ffmpegProcess = null;
}
```

---

## Frontend — UX do Operador

### Tela principal

```
┌─────────────────────────────┐
│  🎬 O que tocar hoje?       │
│                             │
│  [🔍 Buscar no YouTube   ]  │
│                             │
│  ─── Favoritos ───          │
│  📡 Globo ao vivo           │
│  📡 SporTV                  │
│  🎵 Playlist Sertanejo      │
│  🎵 Playlist Pagode         │
│                             │
│  ─── Tocando agora ───      │
│  🟢 8 TVs online            │
│  ▶ Sertanejo ao vivo        │
└─────────────────────────────┘
```

### Fluxo do usuário

```
1. Abre painel no celular (http://192.168.1.X:3000)
2. Pesquisa ou seleciona favorito
3. Clica Transmitir
4. Todas as TVs exibem o conteúdo
```

---

## Comandos Validados

### Servidor — YouTube via TCP (fallback Wi-Fi)

```bash
yt-dlp -o - -f "best[ext=mp4]/best" "URL_YOUTUBE" | \
ffmpeg -i pipe:0 \
  -c:v libx264 -preset ultrafast -tune zerolatency \
  -c:a aac -f mpegts tcp://0.0.0.0:1234?listen
```

### Servidor — YouTube via UDP Multicast (produção)

```bash
yt-dlp -o - -f "best[ext=mp4]/best" "URL_YOUTUBE" | \
ffmpeg -i pipe:0 \
  -c:v libx264 -preset ultrafast -tune zerolatency \
  -c:a aac -f mpegts udp://239.0.0.1:1234?ttl=10
```

### Servidor — IPTV ao vivo

```bash
ffmpeg \
  -reconnect 1 -reconnect_streamed 1 -reconnect_delay_max 5 \
  -i "URL_IPTV" \
  -c:v libx264 -preset ultrafast -tune zerolatency \
  -c:a aac -f mpegts udp://239.0.0.1:1234?ttl=10
```

### Servidor — vídeo local via UDP Multicast

```bash
ffmpeg -re -stream_loop -1 -i "video.mp4" \
  -c:v libx264 -preset ultrafast -tune zerolatency \
  -c:a aac -f mpegts udp://239.0.0.1:1234?ttl=10
```

### Cliente — UDP Multicast

```bash
mpv udp://239.0.0.1:1234 --cache=no --latency-hacks=yes
```

### Cliente — TCP (fallback Wi-Fi)

```bash
mpv tcp://IP_SERVIDOR:1234 --cache=no --latency-hacks=yes
```

---

## TV Agent — Estrutura

```python
while True:
    verificar_mpv_vivo()       # watchdog local
    enviar_heartbeat_mqtt()    # "ainda estou aqui"
    coletar_metricas()         # CPU, temp, frames
    verificar_stream_ativo()   # está recebendo pacotes?
    executar_comandos_mqtt()   # ouvir servidor
    sleep(5)
```

Tópicos MQTT:

- `tv/all/command` — comandos para todas as TVs
- `tv/{id}/status` — heartbeat de cada TV
- `tv/{id}/metrics` — CPU, temperatura, frames

---

## Fluxo de Troca de Fonte

```
1. Operador pesquisa ou cola URL no dashboard
2. Dashboard → POST /api/source
3. Backend mata FFmpeg atual
4. Backend inicia novo FFmpeg com nova fonte
5. MQTT publica novo status para todas as TVs
6. TVs continuam recebendo — transição suave
7. Dashboard atualiza via WebSocket
```

---

## Sincronismo

- UDP Multicast: todos recebem o mesmo pacote simultaneamente → < 100ms de diferença entre telas
- Player configurado com buffer mínimo: `--cache=no --latency-hacks=yes --demuxer-max-bytes=500K`
- Ao vivo (IPTV/futebol): melhor caso de sincronismo
- YouTube: leve dessync inicial (~10s), estabiliza depois

---

## Roadmap

| Etapa                           | Status | O que fazer                           |
| ------------------------------- | ------ | ------------------------------------- |
| FFmpeg instalado                | ✅     | —                                     |
| yt-dlp instalado                | ✅     | —                                     |
| mpv instalado no cliente        | ✅     | —                                     |
| Pipeline YouTube → TCP → mpv    | ✅     | —                                     |
| Pipeline UDP Multicast          | ⬜     | roteador TP-Link com AP Isolation OFF |
| Múltiplos clientes simultâneos  | ⬜     | depende do UDP                        |
| Backend Express + TypeScript    | ⬜     | API de controle de fonte              |
| Dashboard PWA React             | ⬜     | UI simples, busca YouTube, favoritos  |
| WebSocket status TVs            | ⬜     | Socket.io                             |
| TV Agent (heartbeat + watchdog) | ⬜     | Python + paho-mqtt                    |
| MQTT (comandos remotos)         | ⬜     | trocar fonte, reiniciar player        |
| Deploy produção                 | ⬜     | systemd, autostart                    |

---

## Prompt para continuar no próximo chat

```
Sou engenheiro de software construindo um sistema AV over IP
para bares e restaurantes. Segue o documento de arquitetura
do projeto. Quero começar o backend Node.js + TypeScript + Express.
Me ajude como engenheiro sênior.
[colar este arquivo]
```

---

## Processos e Comunicação — Como Tudo se Conecta

### Visão geral dos processos

```
┌─────────────────────────────────────────┐
│           SERVIDOR                       │
│                                          │
│  processo: ffmpeg/yt-dlp                 │
│  → spawnaado pelo Backend Express        │
│  → monitorado pelo Backend               │
│  → morto e reiniciado na troca de fonte  │
│                                          │
│  processo: mosquitto (MQTT broker)       │
│  → recebe heartbeat das TV Boxes         │
│  → recebe métricas das TV Boxes          │
│  → envia comandos para as TV Boxes       │
│                                          │
│  processo: backend Express               │
│  → expõe API REST para o dashboard       │
│  → Socket.io para dashboard em tempo real│
│  → publica/assina tópicos MQTT           │
│  → gerencia processo FFmpeg              │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│           TV BOX (cada TV)               │
│                                          │
│  processo: mpv                           │
│  → reproduz stream UDP/TCP               │
│  → controlado via IPC socket (JSON)      │
│                                          │
│  processo: TV Agent (Python)             │
│  → watchdog: monitora mpv                │
│  → heartbeat: publica MQTT a cada 5s     │
│  → métricas: CPU, temperatura, frames    │
│  → comandos: assina tópico MQTT          │
│  → reinicia mpv se travar                │
│                                          │
│  processo: systemd                       │
│  → garante que mpv e TV Agent            │
│    sobem no boot e reiniciam se morrerem │
└─────────────────────────────────────────┘
```

---

### Fluxo completo — TV trava e se recupera sozinha

```
1. mpv congela na TV-03
2. TV Agent detecta: sem frames novos há 15s
3. TV Agent mata o processo mpv
4. TV Agent reinicia o mpv
5. mpv reconecta ao stream
6. TV Agent publica MQTT:
   tópico: tv/03/status
   payload: {"status": "restarted", "reason": "frozen"}
7. Backend recebe via MQTT
8. Backend emite Socket.io para o dashboard
9. Operador vê no celular: "TV-03 reiniciou automaticamente"
```

---

### Fluxo completo — operador troca de fonte

```
1. Operador pesquisa "sertanejo ao vivo" no dashboard
2. Dashboard chama YouTube Data API → mostra resultados
3. Operador clica no vídeo
4. Dashboard → POST /api/source { type: "youtube", url: "..." }
5. Backend mata processo FFmpeg atual
6. Backend spawna yt-dlp | ffmpeg com nova URL
7. Backend publica MQTT:
   tópico: tv/all/command
   payload: {"action": "source_changed", "source": "youtube"}
8. Todas as TV Boxes recebem o comando
9. mpv continua recebendo o novo stream automaticamente
10. Backend emite Socket.io → dashboard atualiza
11. Operador vê: "Transmitindo: sertanejo ao vivo — 8 TVs online"
```

---

### Tópicos MQTT

| Tópico            | Direção                  | Payload                                   |
| ----------------- | ------------------------ | ----------------------------------------- |
| `tv/all/command`  | servidor → TVs           | `{"action": "source_changed"}`            |
| `tv/{id}/command` | servidor → TV específica | `{"action": "restart_player"}`            |
| `tv/{id}/status`  | TV → servidor            | `{"status": "online", "timestamp": 123}`  |
| `tv/{id}/metrics` | TV → servidor            | `{"cpu": 45, "temp": 52, "frames": 1234}` |

---

### TV Agent — código base

```python
import paho.mqtt.client as mqtt
import subprocess
import time
import json
import socket

TV_ID = "tv-01"
MQTT_BROKER = "192.168.1.38"
STREAM_URL = "udp://239.0.0.1:1234"

mpv_process = None

def start_mpv():
    global mpv_process
    mpv_process = subprocess.Popen([
        "mpv", STREAM_URL,
        "--cache=no",
        "--latency-hacks=yes",
        "--demuxer-max-bytes=500K",
        "--input-ipc-server=/tmp/mpv-socket"
    ])

def check_mpv_alive():
    global mpv_process
    if mpv_process is None or mpv_process.poll() is not None:
        print(f"[{TV_ID}] mpv morreu, reiniciando...")
        start_mpv()

def send_heartbeat(client):
    payload = json.dumps({
        "id": TV_ID,
        "status": "online",
        "timestamp": int(time.time())
    })
    client.publish(f"tv/{TV_ID}/status", payload)

def on_command(client, userdata, msg):
    command = json.loads(msg.payload)
    if command.get("action") == "restart_player":
        if mpv_process:
            mpv_process.kill()
        start_mpv()

client = mqtt.Client()
client.on_message = on_command
client.connect(MQTT_BROKER, 1883)
client.subscribe(f"tv/{TV_ID}/command")
client.subscribe("tv/all/command")
client.loop_start()

start_mpv()

while True:
    check_mpv_alive()
    send_heartbeat(client)
    time.sleep(5)
```

---

### Dashboard — componentes React

```
src/
├── App.tsx
├── components/
│   ├── TVGrid.tsx          ← lista de TVs com status online/offline
│   ├── SourceControl.tsx   ← busca YouTube + favoritos + botão transmitir
│   ├── TVCard.tsx          ← card individual de cada TV
│   └── NowPlaying.tsx      ← o que está tocando agora
├── hooks/
│   ├── useSocket.ts        ← conexão Socket.io
│   └── useTVStatus.ts      ← status em tempo real das TVs
└── services/
    ├── api.ts              ← chamadas REST para o backend
    └── youtube.ts          ← busca YouTube Data API
```

---

### Systemd — serviços na TV Box

```ini
# /etc/systemd/system/tv-player.service
[Unit]
Description=TV Player (mpv)
After=network.target

[Service]
ExecStart=/usr/bin/mpv udp://239.0.0.1:1234 --cache=no --latency-hacks=yes
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

```ini
# /etc/systemd/system/tv-agent.service
[Unit]
Description=TV Agent
After=network.target tv-player.service

[Service]
ExecStart=/usr/bin/python3 /opt/tv-agent/agent.py
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

---

## Prompt para continuar no próximo chat

Cole este arquivo completo e use este prompt:

```
Sou engenheiro de software construindo um sistema AV over IP
para bares e restaurantes. Segue o documento de arquitetura
completo do projeto com todas as decisões tomadas.

Stack definida:
- Backend: Node.js + TypeScript + Express + Socket.io
- Frontend: React + Tailwind (PWA)
- Pipeline: FFmpeg + yt-dlp
- Clientes: TV Box Linux + mpv + TV Agent Python
- Comunicação: MQTT (Mosquitto) + Socket.io

Quero começar pelo backend Express. Me ajude como engenheiro sênior.
```
