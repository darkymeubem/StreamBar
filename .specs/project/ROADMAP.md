# Cronograma de Desenvolvimento (Roadmap)

Este roadmap define as metas e milestones ordenados por dependência técnica para a construção estável do ecossistema AV over IP.

## Milestone 1: Core Stream Pipeline 🚧 [Foco Atual]
*O objetivo é estabelecer o pipeline de vídeo bruto do Servidor até o Player via linha de comando e endpoints REST estáveis.*
- [ ] Configuração do ambiente Node.js + TypeScript estruturado com caminhos absolutos.
- [ ] Implementação da classe isolada `FFmpegService` para gerenciamento de ciclo de vida de subprocessos (`ChildProcess`).
- [ ] Criação das rotas básicas de controle de fluxo: `POST /api/source`, `POST /api/stop`, `GET /api/status`.
- [ ] Validação de transcodificação em tempo real de YouTube e IPTV para o endereço multicast `udp://239.0.0.1:1234`.

## Milestone 2: Barramento de Comunicação e Telemetria (MQTT + WebSockets)
*O objetivo é conectar o servidor às TVs para saber exatamente quem está online e transmitir comandos de controle remoto.*
- [ ] Subida do Broker Eclipse Mosquitto no servidor central via service local.
- [ ] Integração do cliente MQTT no backend Express para ler tópicos de status e métricas (`tv/+/status`, `tv/+/metrics`).
- [ ] Implementação de servidor Socket.io pareado ao Express para espelhar a saúde do ecossistema para a camada de visualização.

## Milestone 3: Interface do Operador (Dashboard PWA)
*O objetivo é dar ao usuário final o controle total das TVs pelo celular.*
- [ ] Setup do projeto React + Vite + Tailwind CSS configurado para suporte a Progressive Web App (PWA).
- [ ] Construção do componente `TVGrid` com cards reativos que piscam ou mudam de cor se a TV Box perder frames ou ficar offline.
- [ ] Integração com serviço de busca do YouTube (yt-dlp ou API dedicada) para evitar cópia manual de links.
- [ ] Criação do sistema de persistência de canais favoritos (Globo, SporTV, etc.) no SQLite via backend.

## Milestone 4: Automação e Watchdog do Cliente (TV Agent)
*O objetivo é fechar o ciclo tornando o cliente robusto contra instabilidades de rede sem fio.*
- [ ] Criação do script Python `agent.py` integrado com a biblioteca `paho-mqtt`.
- [ ] Implementação do loop de verificação do IPC Socket do `mpv` para coletar métricas de renderização de frames em tempo real.
- [ ] Escrita dos arquivos de unidade do `systemd` (`tv-player.service` e `tv-agent.service`) com diretivas de restart imediato.
- [ ] Homologação em ambiente real (stress-test de 24 horas contínuas de transmissão).