# Design — StreamBar V2: Transmissão HLS para TVs via browser

**Spec:** [spec.md](spec.md) · **Status:** aprovado (04/07/2026)

## Decisões arquiteturais (ADR resumido)

| # | Decisão | Alternativa rejeitada | Motivo |
|---|---|---|---|
| D1 | Vídeo por **HLS + hls.js** (HTTP pull) | fMP4 por WebSocket + MSE manual (direção anterior da V2) | hls.js resolve reconexão, buffer, QuotaExceeded e gaps — código maduro em vez de meses de edge cases nossos. HTTP pull isola as TVs entre si. Custo: ~4–8s de latência absoluta (aceito, RNF4). |
| D2 | **Tauri removido** do projeto | Manter app desktop como casca do painel | O painel é web; a janela nativa só embrulhava um browser. Um exe + browser é mais simples de construir, instalar e explicar. |
| D3 | Servidor empacotado como **exe único** (`pkg` ou `bun build --compile`) + FFmpeg na mesma pasta | Instalador MSI/NSIS; Node instalado no PC do bar | "Instalar" = copiar pasta e dar duplo clique. |
| D4 | **WS só para plano de controle** (comandos, relógio, overlay, heartbeat) | WS carregando vídeo | Mensagens pequenas; perda de WS não interrompe o vídeo. |
| D5 | YouTube via **download acompanhado** (yt-dlp → arquivo, FFmpeg lê com follow) | `--get-url` (código atual da V2) | URL crua expira e sofre SABR throttling; a V1 já pagou esse aprendizado (premature-EOF, follow-reader). |
| D6 | Sincronia por **relógio do servidor + playbackRate** | Sem sincronia ativa; ou sync <100ms nível frame | ≤0,5s é imperceptível entre paredes e barato; <100ms exigiria engenharia agressiva contra a simplicidade. |

## Arquitetura

```
StreamBar.exe  (PC Windows do bar — duplo clique)
   ├─ sobe agent-core na porta 8080
   ├─ abre o browser em http://localhost:8080 (painel)
   └─ janela de console: título "StreamBar — feche esta janela para parar"
      (Task 11: bandeja exigiria dependência nativa; console com título e
      instrução clara cumpre o mesmo papel — parar = fechar a janela —
      com zero complexidade extra.)

agent-core (Node + TypeScript)
   ├─ HTTP (Express)
   │    ├─ /            painel do gerente (web app responsiva — PC e celular)
   │    ├─ /tv          receiver das boxes (Svelte + hls.js)
   │    └─ /hls/*       playlist + segmentos (estáticos, do tmpdir)
   ├─ WS (mesma porta)
   │    ├─ tv:*         registro, heartbeat, comandos on/off, overlay
   │    ├─ clock        relógio do servidor p/ sincronia
   │    └─ panel:*      estado das TVs e da transmissão em tempo real
   └─ pipeline
        ├─ sources.ts   resolve fonte → input do FFmpeg
        ├─ hls.ts       spawna FFmpeg → HLS no tmpdir
        └─ watchdog     restart com backoff, eventos de erro

TV Box Android (por TV)
   └─ kiosk browser (ex.: Fully Kiosk) → http://IP:8080/tv no boot
```

## Componentes

### 1. Pipeline (`agent-core/src/pipeline/`)

- **`sources.ts`** — mapeia fonte → input:
  - *YouTube:* yt-dlp baixa para `<tmpdir>/streambar-yt-*.mp4` (`--no-part`), FFmpeg lê via follow-reader (porta de `ffmpeg.ts` da V1, branch main — não reescrever do zero). `yt-dlp -U` no startup.
  - *IPTV:* FFmpeg lê a URL direto com flags de reconexão.
  - *Arquivo local:* caminho direto.
- **`hls.ts`** — um processo FFmpeg por canal (MVP: 1):
  `-c:v h264 -c:a aac -maxrate 8M -bufsize 16M -f hls -hls_time 2 -hls_list_size 6 -hls_flags delete_segments` → `<tmpdir>/streambar-hls/live.m3u8`. Trocar de fonte mata o processo anterior antes de criar o novo (regra da V1 mantida).
  - **Qualidade:** resolução e framerate da fonte são preservados (1080p60 incluso); o teto de 8 Mbps é o ponto onde H.264 1080p60 fica visualmente transparente para conteúdo esportivo. Se a fonte já é H.264 dentro do teto, usar `-c:v copy` (sem transcodificar — zero perda e CPU quase nula).
  - **Conta de capacidade (documentar no painel/manual):** N TVs × 8 Mbps → 5 TVs ≈ 40 Mbps, 10 TVs ≈ 80 Mbps. Exige as boxes no **Wi-Fi 5 GHz** (ou cabo); em 2,4 GHz saturado, reduzir o teto no painel (config `maxrate`: 8/5/3 Mbps).
- **`watchdog`** — exit code ≠ SIGTERM = crash → restart, backoff 3s, máx. 3; depois `stream:error` no WS.

### 2. Servidor (`agent-core/src/`)

- Express serve painel, receiver e `/hls/*` com `Cache-Control: no-store` na playlist.
- WS (o `ws/server.ts` atual evolui): protocolo tipado em `types/` (mensagens `tv:register`, `tv:heartbeat`, `tv:command`, `overlay:update`, `clock`, `state:update`). Estado das TVs em memória + snapshot em arquivo (sobrevive a restart).

### 3. Receiver (`web-receiver/`, rota `/tv`)

- `hls-player.ts` substitui `mse-player.ts`: hls.js em modo live, autoplay muted (política de autoplay), retry infinito.
- **Sincronia:** offset do relógio via WS (média de N pings); alvo global = live edge − 6s; erro >0,15s → `playbackRate` 0.95–1.05 até convergir; erro >3s → seek.
- **Telas:** pareamento (nome da TV, 1ª vez, `localStorage`) → descanso (logo do bar) → ao vivo (vídeo + `SignageOverlay.svelte`) → reconectando.

### 4. Painel (rota `/`)

- O painel atual servido em `/panel` passa a ser a raiz. Responsivo (o celular do gerente é o uso principal). Mostra URL/QR de `/tv`, grid de TVs (online/offline, no ar/descanso), busca YouTube, fontes favoritas, controle do overlay, banner de erro do pipeline.

### 5. Empacotamento (`release/` — Task 11)

- Build: painel + receiver compilados para estáticos embutidos; `agent-core` → `StreamBar.exe` (esbuild + `@yao-pkg/pkg`); pasta final = exe + `ffmpeg.exe` + `yt-dlp.exe` + `README.txt`.
- No boot: acha IP da LAN, sobe servidor, abre browser, janela de console (ver Arquitetura acima — não é tray icon). Firewall do Windows: instruir permitir na 1ª execução.

## Estrutura de pacotes resultante

```
packages/
├── agent-core/     servidor + pipeline (vira o StreamBar.exe)
├── web-receiver/   receiver /tv (Svelte + hls.js)
├── panel/          painel / (extraído de onde vive hoje, se necessário)
└── shared/         tipos do protocolo WS (novo — única fonte de verdade)
packages/tauri-agent/  ← REMOVIDO
```

## Tratamento de falhas

| Falha | Comportamento |
|---|---|
| FFmpeg morre | Watchdog reinicia (3×, backoff); TVs seguram último buffer e retomam pela playlist |
| Servidor reinicia | Receiver em retry infinito; estado das TVs restaurado do snapshot |
| Box perde Wi-Fi | hls.js re-bufferiza sozinho; heartbeat some → painel marca offline |
| yt-dlp quebra | Erro no painel; `yt-dlp -U` já rodou no startup |
| Playlist estagnada (fonte travou) | Receiver detecta live edge parado >10s → overlay "sinal instável" + watchdog avisado |

## Testes

- **Vitest (agent-core):** montagem de args FFmpeg por tipo de fonte; máquina de estados do watchdog; protocolo WS (registro/heartbeat/comando); matemática da sincronia (offset, decisão rate/seek) como funções puras.
- **Vitest (web-receiver):** lógica de sincronia e telas (sem browser real).
- **Campo (milestone 1, manual):** box Android barata real + Chrome/WebView: hls.js toca, autoplay muted funciona, kiosk sobrevive a reboot. É o único risco externo restante — validar antes de construir o resto.

## Ordem de implementação (resumo p/ tasks.md)

1. **Prova de risco:** pipeline HLS mínimo + página `/tv` crua com hls.js → testar na box real.
2. Receiver completo (telas, sincronia, overlay) + protocolo WS em `shared/`.
3. Fontes robustas (porta do follow-reader da V1 p/ YouTube) + watchdog.
4. Painel na raiz + registro/controle de TVs.
5. Empacotamento StreamBar.exe + remoção do tauri-agent.
6. Homologação: critérios de sucesso da spec (instalação 3 passos, vídeo 35min, sync lado a lado, queda do servidor).
