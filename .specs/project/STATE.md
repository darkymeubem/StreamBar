# Registro de Estado de Sessão (STATE)

## Última Modificação
- **Data:** 05 de Junho de 2026
- **Status Geral:** Milestone 2 concluído — Barramento de Comunicação e Telemetria operacional

## Marcos Concluídos
- [x] Documento de Arquitetura de Alto Nível consolidado no `CLAUDE.md`.
- [x] Comandos CLI do FFmpeg, yt-dlp e mpv validados manualmente em laboratório via conexões TCP e UDP.
- [x] Definição da topologia de hardware e especificações de infraestrutura de rede (Roteador TP-Link EAP225 com AP Isolation desabilitado).
- [x] Specs SDD completas: `core-pipeline`, `tv-control`, `comm-bus`, estrutura de codebase (`STACK.md`, `ARCHITECTURE.md`).
- [x] **Milestone 1 — Core Stream Pipeline:** servidor Express + TypeScript com `FFmpegService` (Singleton), rotas REST e entrypoint validados. Endpoints funcionando: `POST /api/source`, `POST /api/stop`, `GET /api/status`. Teste com stream YouTube real: 16/16 (100%).
- [x] **Milestone 2 — Comm Bus (MQTT + Socket.io):** `TelemetryBus`, `TVStateStore` (watchdog 15s), `MqttService`, `SocketService` implementados. `GET /api/tvs` adicionado. Teste de integração: 8/8 (100%). Mosquitto instalado via winget.

## Bloqueios / Impedimentos Atuais
- Nenhum.

## Próximos Passos Imediatos
1. Iniciar Milestone 3: Dashboard frontend (React + Vite + Tailwind + Socket.io client).
2. Criar spec de `tv-monitoring` (visualização em tempo real no dashboard).
3. Criar spec do `tv-agent` Python (publica em `tv/{id}/status` e `tv/{id}/metrics` via paho-mqtt).