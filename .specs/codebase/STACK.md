# Stack Tecnológica — Referência Detalhada

## Backend — `server/`

| Pacote | Versão alvo | Função |
|---|---|---|
| Node.js | 20 LTS | Runtime principal |
| TypeScript | 5.x | Tipagem estática; proibido uso de `any` |
| Express | 4.x | Servidor HTTP e roteamento REST |
| Socket.io | 4.x | WebSocket para push de estado ao frontend |
| better-sqlite3 | 9.x | Persistência local (canais favoritos, histórico) |
| ts-node-dev | 2.x | Hot-reload em desenvolvimento |

## Frontend — `client/`

| Pacote | Versão alvo | Função |
|---|---|---|
| React | 18.x | UI reativa |
| Vite | 5.x | Build e dev server |
| Tailwind CSS | 3.x | Estilização utilitária |
| vite-plugin-pwa | latest | Manifest + Service Worker para instalação no celular |

## TV Agent — `tv-agent/`

| Pacote | Versão alvo | Função |
|---|---|---|
| Python | 3.11 | Runtime do agente |
| paho-mqtt | 1.6.x | Cliente MQTT |
| psutil | 5.x | Monitoramento de processos (CPU, memória do mpv) |

## Infraestrutura / Binários externos

| Ferramenta | Como instalar | Função |
|---|---|---|
| FFmpeg | `apt install ffmpeg` | Transcodificação e saída UDP Multicast |
| yt-dlp | `pip install yt-dlp` | Extração de URL direta do YouTube |
| mpv | `apt install mpv` | Player nas TV Boxes |
| Mosquitto | `apt install mosquitto` | Broker MQTT local |

## Notas de compatibilidade

- `yt-dlp` quebra com atualizações do YouTube — rodar `yt-dlp -U` antes de investigar erros de extração.
- `mpv` requer flag `--demuxer-max-bytes=500K` obrigatória em todas as invocações — não remover.
- UDP Multicast exige **AP Isolation = OFF** no roteador (TP-Link EAP225).
