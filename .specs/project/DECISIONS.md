# Registro de Decisões Arquiteturais (ADR)

## ADR 001: Isolamento de Rede e Abstração de Autenticação no MVP
- **Status:** Aprovado
- **Contexto:** Em ambientes de bares e restaurantes, a agilidade do operador é crucial. Sistemas com logins complexos e expiração de tokens geram atrito operacional. Além disso, expor o sistema para a internet exige auditorias severas de segurança.
- **Decisão:** O sistema operará **exclusivamente em rede local (LAN)** isolada por um roteador dedicado que faz parte do kit do produto. Por estar atrás de uma barreira física e sem exposição externa, a autenticação foi removida do MVP. O controle de acesso é implícito: quem estiver conectado ao Wi-Fi corporativo do bar gerencia o sistema.
- **Consequência:** Simplificação drástica do desenvolvimento do frontend e backend, acelerando o time-to-market. A segurança será delegada às credenciais do Wi-Fi do roteador TP-Link EAP225.

## ADR 002: Adoção de UDP Multicast como Protocolo de Transporte Padrão
- **Status:** Aprovado
- **Contexto:** Transmitir vídeo em alta definição (1080p) via Wi-Fi Unicast (TCP ou UDP tradicional) para mais de 5 televisões simultaneamente satura rapidamente a banda do Access Point, pois o servidor precisa enviar pacotes duplicados para cada IP cliente.
- **Decisão:** Toda a distribuição de vídeo em produção usará **UDP Multicast** (`udp://239.0.0.1:1234`). O servidor central faz o broadcast de um único stream de dados na rede, e o roteador replica esses pacotes simultaneamente no nível de hardware para todos os clientes inscritos no grupo multicast.
- **Consequência:** Consumo de banda constante na rede, independentemente se há 2 ou 20 TVs conectadas. Exige que o roteador de produção tenha suporte a *IGMP Snooping* e que a flag *AP Isolation* esteja estritamente configurada como **OFF**.

## ADR 003: Orquestração Baseada em Single Global ChildProcess Instance
- **Status:** Aprovado
- **Contexto:** Múltiplas requisições paralelas de troca de canal enviadas pelo operador podem gerar concorrência na criação de processos do FFmpeg, causando picos de uso de CPU que travam o servidor central.
- **Decisão:** O serviço responsável pelo FFmpeg manterá uma única referência em memória para o processo filho em execução. Qualquer nova requisição de rota de alteração de fonte (`POST /api/source`) deve obrigatoriamente chamar o método de encerramento (`kill()`), aguardar a liberação das portas e descritores do sistema, e somente após a limpeza disparar o novo `spawn()`.
- **Consequência:** Previsibilidade total do uso de recursos computacionais do Servidor Principal.

## ADR 004: PO Token provider local (bgutil-ytdlp-pot-provider) para fontes YouTube (v2)
- **Status:** Aprovado
- **Contexto:** Achado real em 2026-08: o YouTube passou a exigir PO Token (proof-of-origin) pra liberar download real de mídia em praticamente todo client do yt-dlp. O client default (`android_vr`) passou a responder `HTTP Error 403` mesmo com `yt-dlp` atualizado; `web`/`ios`/`mweb` recusam explicitamente por falta de PO Token; `tv` passou a servir DRM. Testado contra múltiplos vídeos (não é falha pontual de um vídeo específico) — é rollout do YouTube, não bug do projeto. Sem correção, toda fonte YouTube (RF central do produto) fica inoperante.
- **Decisão:** Adotar `bgutil-ytdlp-pot-provider` (https://github.com/Brainicism/bgutil-ytdlp-pot-provider, pinado em `1.3.1`) como dependência externa: (a) plugin do yt-dlp instalado via zip em `%APPDATA%\yt-dlp\plugins\` (passo manual único por máquina, mesmo padrão do próprio yt-dlp/ffmpeg); (b) servidor HTTP local (Node.js, porta `4416`) que resolve o desafio BotGuard e serve os tokens — subido automaticamente pelo `agent-core` no boot (`src/ffmpeg/pot-server.ts`), best-effort (não derruba o boot se ausente). `sources.ts` foi ajustado pra usar o client `mweb` (único que funciona com esse provider sem cair no muro SABR-only do client `web`) + `--js-runtimes node` pro desafio de assinatura/`n`-challenge.
- **Consequência:** Nova dependência de infraestrutura local — um processo Node adicional precisa estar de pé (auto-gerenciado pelo agent-core) pra qualquer fonte YouTube funcionar. Não foi vendorizado no repo nem embutido no `StreamBar.exe` empacotado (pkg) porque `bgutil-ytdlp-pot-provider` tem dependência nativa (`canvas`) pesada — fica como instalação externa documentada em `SETUP.md`, igual ffmpeg/yt-dlp. **Pendência:** empacotamento pro `StreamBar.exe` de produção (Task 11) ainda não cobre esse servidor — precisa ser instalado manualmente em cada máquina de bar antes da homologação com hardware físico.