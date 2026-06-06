# StreamBar

Sistema de transmissão simultânea de vídeo para múltiplas TVs em bares e restaurantes, via rede local (AV over IP).

## O que é

StreamBar permite que o operador de um bar ou restaurante transmita qualquer conteúdo do YouTube ou stream IPTV para todas as TVs do estabelecimento de forma simultânea, tudo controlado por um dashboard web acessível de qualquer dispositivo na rede.

## Como funciona

```
YouTube / IPTV
      │
      ▼
  yt-dlp + FFmpeg          → transcodifica para MPEG-TS
      │
      ▼ TCP / UDP Multicast
      │
  TV Box (mpv)             → reproduz o stream em cada TV
      │
      ▼ MQTT (paho)
      │
  Backend (Node.js)        → recebe telemetria de cada TV Box
      │
      ▼ Socket.io
      │
  Dashboard (React)        → exibe status em tempo real
```

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | Node.js 20 + TypeScript + Express + Socket.io |
| Frontend | React 18 + Vite + Tailwind CSS |
| Pipeline de vídeo | FFmpeg + yt-dlp |
| Player nas TVs | mpv |
| TV Agent | Python 3.11 + paho-mqtt |
| Mensageria | Mosquitto (MQTT) |
| Banco de dados | Supabase (PostgreSQL) |
| Deploy | systemd (Linux) |

## Funcionalidades

- **Transmissão simultânea** — um stream para todas as TVs ao mesmo tempo via TCP (testes) ou UDP Multicast (produção)
- **Dashboard web** — painel de controle responsivo com 4 abas: Início, Transmissão, Monitores e Análise
- **Monitoramento em tempo real** — status de cada TV (online/offline, streaming, CPU, temperatura) via MQTT + Socket.io
- **Watchdog automático** — detecta TVs que perderam conexão após 15s sem heartbeat
- **Histórico de métricas** — CPU e temperatura de cada TV Box persistidos no Supabase
- **Log de eventos** — registro de quando cada TV ligou/desligou e quando o stream foi iniciado/parado

## Estrutura do repositório

```
/
├── server/          # Backend Node.js + TypeScript
├── client/          # Frontend React + Vite
├── tv-agent/        # Agente Python nas TV Boxes
└── infra/
    ├── systemd/     # Serviços Linux
    └── mosquitto/   # Configuração do broker MQTT
```

## Rodando localmente

**Pré-requisitos:** Node.js 20, Python 3.11, FFmpeg, yt-dlp, Mosquitto, mpv

```bash
# Backend
cd server
cp .env.example .env   # preencher SUPABASE_URL e SUPABASE_KEY
npm install
npm run dev            # http://localhost:3000

# Frontend
cd client
npm install
npm run dev            # http://localhost:5173

# TV Agent (em cada TV Box)
cd tv-agent
python agent.py
```

**Assistir o stream localmente (teste):**

```bash
mpv tcp://127.0.0.1:1234 --demuxer-max-bytes=500K
```

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta do backend |
| `SUPABASE_URL` | — | URL do projeto Supabase |
| `SUPABASE_KEY` | — | Chave de serviço Supabase |
| `MQTT_BROKER` | `mqtt://localhost:1883` | URL do broker MQTT |
| `STREAM_OUTPUT` | `tcp://0.0.0.0:1234?listen` | Destino do stream FFmpeg |
| `TV_OFFLINE_TIMEOUT_MS` | `15000` | Timeout watchdog por TV |
