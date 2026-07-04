# Spec — StreamBar V2: Transmissão HLS para TVs via browser

**Status:** aprovada (brainstorm 04/07/2026)
**Substitui:** arquitetura V1 (multicast + MQTT + mpv) e a direção anterior da V2 (WS+MSE manual, Tauri)

## Problema

Bares e restaurantes querem exibir o mesmo conteúdo (jogos via YouTube/IPTV, vídeos) em várias TVs, controlado do celular, com cara de transmissão profissional — "uma Cazé TV do bar". A V1 resolve isso com UDP multicast + mpv + MQTT, mas:

- Multicast exige configuração de roteador (AP Isolation OFF) — frágil fora do laboratório.
- Cada TV precisa de agente Python + mpv + systemd — instalação exige técnico.
- A direção anterior da V2 (fMP4 via WebSocket + MSE manual) transferia para nós toda a complexidade de buffer/reconexão que bibliotecas maduras já resolvem.

## Visão do produto

**Experiência de "casting":** o operador escolhe o conteúdo no celular; todas as TVs obedecem na hora. Ninguém toca na TV depois de instalada.

**Promessa de instalação (critério de aceite nº 1):**
1. No PC do bar: rodar `StreamBar.exe` (duplo clique). O browser abre no painel mostrando a URL/QR das TVs.
2. Em cada TV box: abrir a URL `/tv` num kiosk browser com autostart, uma única vez.
3. Todo o controle a partir daí é pelo painel web (PC ou celular, mesma URL).

## Usuários e hardware

| Papel | Dispositivo | Interface |
|---|---|---|
| Operador (gerente/dono) | Celular ou PC | Painel web em `http://IP:8080/` |
| TV | TV Box Android barata (R$100–200) + kiosk browser | Receiver em `http://IP:8080/tv` |
| Servidor | PC/notebook Windows do bar | `StreamBar.exe` (bandeja, sem janela própria) |

O painel web é **hospedado pelo próprio servidor** — não existe app desktop nem app de celular; é uma web app responsiva só.

## Requisitos funcionais

- **RF1 — Fontes:** YouTube (canal primário — resolução via yt-dlp com download acompanhado, nunca URL crua), IPTV (M3U8/MPEG-TS), arquivo de vídeo local.
- **RF2 — Transmissão:** FFmpeg gera HLS (segmentos ~2s, H.264/AAC, janela deslizante) servido por HTTP. As TVs tocam com hls.js.
- **RF3 — Controle:** painel web único: escolher fonte, iniciar/parar transmissão, ligar/desligar cada TV individualmente (TV "fora do ar" mostra tela de descanso com identidade do bar).
- **RF4 — Sincronia:** TVs convergem para o mesmo ponto da transmissão com defasagem ≤ ~0,5s entre si (relógio do servidor via WS + ajuste de `playbackRate`; seek se desviar >3s).
- **RF5 — Overlay:** lower-third estilo broadcast (já existente no web-receiver) controlado em tempo real pelo painel.
- **RF6 — Registro de TVs:** na primeira abertura o receiver pede um nome ("Balcão", "Varanda"), persiste em `localStorage` e aparece no painel com estado online/offline (heartbeat WS).
- **RF7 — Resiliência:**
  - FFmpeg crasha → watchdog reinicia com backoff (máx. 3 tentativas), erro visível no painel.
  - Servidor cai/reinicia → receiver mostra "reconectando" e tenta para sempre; volta sozinho.
  - Box perde WS → vídeo continua (HLS é HTTP); WS reconecta sozinho.
  - yt-dlp falha → erro claro no painel; `yt-dlp -U` automático no startup (lição da V1).

## Requisitos não-funcionais

- **RNF1 — Simplicidade de operação:** o sistema inteiro tem 3 peças: um exe, um browser por box, FFmpeg. Sem MQTT, sem Python, sem mpv, sem Tauri, sem instalador.
- **RNF2 — Isolamento por TV:** o vídeo viaja por HTTP pull; uma box lenta nunca degrada as demais.
- **RNF3 — Rede:** funciona em Wi-Fi comum sem configuração de roteador (unicast HTTP). Boxes preferencialmente em Wi-Fi 5 GHz; teto de bitrate ajustável no painel para redes fracas.
- **RNF5 — Qualidade:** transmissões modernas em qualidade elevada — 1080p60 preservado da fonte, teto padrão de 8 Mbps (transparente para esporte em H.264); quando a fonte já é H.264 compatível, repasse sem transcodificação (`-c:v copy`).
- **RNF4 — Latência:** 4–8s atrás da fonte é aceitável; o que importa é a sincronia ENTRE TVs (RF4).

## Escopo do MVP (corte YAGNI)

**Dentro:** 1 canal global; on/off por TV; fontes RF1; sincronia; overlay; tela de descanso; empacotamento em exe único.

**Fora (Fase 2, já suportado pelo design sem retrabalho):** múltiplos canais simultâneos (N pipelines FFmpeg → N playlists, cada TV escolhe a sua); autenticação; agendamento de conteúdo; empacotamento Linux.

## Critérios de sucesso

1. Instalação do zero (PC + 2 boxes) por pessoa leiga seguindo 3 passos, sem suporte técnico.
2. Vídeo do YouTube de 35+ min roda até o fim sem truncar (regressão da V1 coberta).
3. Duas TVs lado a lado: defasagem imperceptível a olho nu (≤ ~0,5s).
4. Derrubar o servidor e religar: TVs voltam sozinhas, sem tocar nas boxes.
5. hls.js validado no Chrome/WebView de uma box Android barata real na primeira milestone.
