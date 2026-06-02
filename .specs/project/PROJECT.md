# Visão Geral do Projeto — AV over IP para Bares e Restaurantes

## Objetivo do Produto
Este sistema foi concebido para resolver o problema de sincronização e distribuição de vídeo de alta definição para múltiplas televisões em ambientes comerciais (bares, restaurantes e arenas de eventos) utilizando a infraestrutura de rede local (Wi-Fi), minimizando custos de cabeamento estruturado e matrizes HDMI caras.

## Escopo do MVP
O sistema operará de forma totalmente local, permitindo que o operador gerencie transmissões simultâneas a partir de um dispositivo móvel (via PWA) com latência imperceptível entre telas (< 100ms).

### Requisitos Funcionais Core:
1. **Ingestão Multi-fonte:** Suporte nativo a streams de IPTV ao vivo (M3U8/MPEG-TS), extração dinâmica do YouTube (via yt-dlp) e execução de arquivos de vídeo locais.
2. **Distribuição via UDP Multicast:** Replicação eficiente de pacotes de vídeo através da rede sem fio sem sobrecarregar o ponto de acesso, garantindo sincronia perfeita.
3. **Painel de Controle Unificado:** Dashboard simplificado, sem necessidade de autenticação inicial (V1), operando via PWA Mobile-First.
4. **Resiliência Automatizada (Watchdog):** Agentes leves instalados nos clientes (TV Boxes) que monitoram a integridade do player e reiniciam o fluxo autonomamente em caso de falhas ou congelamento de pacotes.

## Matriz de Stack Tecnológica

| Camada | Tecnologia | Motivação Arquitetural |
| :--- | :--- | :--- |
| **Ingestão & Transcodificação** | FFmpeg | Padrão da indústria para manipulação de streams de áudio/vídeo em tempo real. |
| **Extração de Stream** | yt-dlp | Utilitário robusto e atualizado constantemente para contornar restrições e extrair URLs diretas do YouTube. |
| **Player de Destino** | mpv | Player altamente customizável via linha de comando com controle fino de buffers e latência zero. |
| **Backend de Controle** | Node.js + TypeScript + Express | Rapidez no desenvolvimento de APIs REST e tipagem estática para evitar quebras em runtime. |
| **Mensageria de Tempo Real** | Socket.io (WebSockets) | Atualização instantânea do estado do grid de TVs no painel do operador. |
| **Broker de Telemetria** | Mosquitto (MQTT) | Protocolo pub/sub leve ideal para IoT, perfeito para gerenciar o heartbeat e comandos das TV Boxes. |
| **Dashboard Frontend** | React + Tailwind (PWA) | Interface reativa, responsiva e instalável no celular do operador sem fricção de App Stores. |
| **Agente Cliente** | Python 3 + paho-mqtt | Script enxuto de automação, fácil de manter e integrar com o barramento MQTT e IPC socket do mpv. |
| **Persistência Local** | SQLite | Banco relacional leve e local (arquivo) para salvar canais favoritos e histórico de reprodução. |
| **Gerenciador de Processos** | systemd | Garante que tanto o servidor quanto os agentes subam no boot do hardware e se recuperem de crash catastróficos. |