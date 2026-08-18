# StreamBar v2

Sistema de transmissão de vídeo para TVs de bares via HLS (FFmpeg → HTTP → hls.js).

## Arquitetura

```
PC do bar (Windows) → agent-core (FFmpeg → HLS em /hls/*) → HTTP → TV Browser (Svelte + hls.js, kiosk em /tv)
                                    │
                                    └── WS /control → painel do gerente em /
```

Painel do gerente: `http://<ip>:8080/`. Receiver das TVs (kiosk): `http://<ip>:8080/tv`.

## Pré-requisitos

- Node.js 20+
- pnpm 9+
- FFmpeg (no PATH)
- yt-dlp (no PATH, para YouTube)

## Desenvolvimento (Lab Test)

```bash
# 1. Instalar dependências
pnpm install

# 2. Build do web-receiver (serve os arquivos estáticos para as TVs, sob /tv)
pnpm --filter @streambar/web-receiver build

# 3. Iniciar o agent-core
pnpm --filter @streambar/agent-core dev
# → Painel do gerente em http://localhost:8080/
# → TVs abrem http://<ip-do-pc>:8080/tv no browser (kiosk)

# Ou iniciar tudo junto (agent-core + Vite HMR):
pnpm dev
```

> **Nota de dev:** ao usar `pnpm dev`, o web-receiver é servido pelo Vite em `:5173` com
> HMR. As TVs devem apontar para `:5173` durante o desenvolvimento. Para testes em TV
> real, faça o build primeiro (`pnpm --filter @streambar/web-receiver build`) e depois
> aponte para `:8080/tv`.

## Testar o pipeline

```bash
# Iniciar stream IPTV (o agent-core transcodifica pra HLS em /hls/live.m3u8)
curl -X POST http://localhost:8080/api/source \
  -H "Content-Type: application/json" \
  -d '{"type":"iptv","url":"http://example.com/stream.m3u8"}'

# Verificar status
curl http://localhost:8080/api/status

# Listar TVs registradas / ligar-desligar uma TV
curl http://localhost:8080/api/tvs
curl -X POST http://localhost:8080/api/tv/<id>/live -d '{"live":false}' -H "Content-Type: application/json"

# URL + QR de instalação
curl http://localhost:8080/api/setup

# Trocar o teto de bitrate (8M | 5M | 3M)
curl -X POST http://localhost:8080/api/config -d '{"maxrate":"5M"}' -H "Content-Type: application/json"

# Exibir promoção nas TVs
curl -X POST http://localhost:8080/api/signage \
  -H "Content-Type: application/json" \
  -d '{"action":"show_promo","title":"Cerveja","description":"Gelada e barata","price":"R$ 8"}'

# Limpar promoção
curl -X POST http://localhost:8080/api/signage \
  -H "Content-Type: application/json" \
  -d '{"action":"clear"}'

# Parar stream
curl -X POST http://localhost:8080/api/stop
```

## Tela do PC como fonte (opcional)

Transmite a tela do próprio servidor (o Windows que roda o `agent-core`/
`StreamBar.exe`) como uma quarta fonte, ao lado de YouTube/IPTV/arquivo — útil
quando o conteúdo já está sendo exibido localmente (um site, um app desktop, um
placar) e não existe como URL nem arquivo. Ver
`.specs/features/v2-screen-capture-source/spec.md` para requisitos e decisões.

Diferente das outras três fontes, exige um passo de instalação manual **uma
única vez**, antes da primeira transmissão:

1. Baixe e instale o **screen-capture-recorder**
   (https://github.com/rdp/screen-capture-recorder-to-video-windows-free/releases) —
   ele registra um dispositivo de áudio virtual chamado `virtual-audio-capturer`
   que espelha todo o áudio do sistema (gratuito, sem passo de "definir como
   dispositivo padrão").
2. Reinicie o `agent-core`/`StreamBar.exe` se ele já estava rodando.
3. No painel, clique "🖥️ Tela do PC" — sem preencher a URL.

```bash
# Equivalente via curl, sem passar pelo painel:
curl -X POST http://localhost:8080/api/source \
  -H "Content-Type: application/json" \
  -d '{"type":"screen","url":""}'
```

Se o driver não estiver instalado, a transmissão não inicia e o erro real
(citando `virtual-audio-capturer`) aparece no console do servidor.

> **Limitação conhecida (v1):** captura sempre o monitor primário / desktop
> composto inteiro — sem seletor de monitor. Cursor do mouse aparece na
> transmissão (comportamento padrão, decisão consciente).

## Build completo

```bash
# Gera packages/agent-core/public/ e packages/agent-core/dist/
pnpm build
```

## Estrutura

```
packages/
├── agent-core/     # Node.js sidecar — FFmpeg→HLS, WebSocket /control, REST API, painel (/) e receiver (/tv)
├── web-receiver/   # Svelte 5 — player hls.js + overlay de signage, servido sob /tv
└── shared/         # Protocolo WS compartilhado (tipos TypeScript, sem build)
```

---

> **v1 (legado, abandonado):** a arquitetura anterior (MQTT + mpv + UDP Multicast +
> dashboard React) vive na branch `main` (`server/`, `client/`, `tv-agent/`). Ver
> `.specs/features/v2-hls-broadcast/spec.md` para o porquê da troca de arquitetura.
