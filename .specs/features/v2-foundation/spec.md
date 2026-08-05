# Spec: StreamBar v2 — Fundação Arquitetural (Tauri + MSE + Svelte)

## Status: Em Desenvolvimento (branch v2)

## Contexto

A v1.0.0 (tagged) validou o conceito de pipeline: FFmpeg + yt-dlp → MPEG-TS → UDP Multicast → mpv em TV boxes via MQTT. O sistema funciona, mas exige TV boxes Linux/Android customizadas, router com IGMP Snooping + AP Isolation OFF e agentes Python por TV.

O pivô v2 elimina todas essas dependências de hardware ao mirar em **TVs com browser nativo** (Chromecasts, Android dongles em modo Kiosk WebView, Samsung Smart TVs). A inteligência sai dos agentes por TV e vai para um único **executável Desktop Tauri** no Windows do caixa do bar.

## Problema

- TV boxes customizadas têm custo operacional e friação de manutenção
- MQTT nas pontas exige configuração por dispositivo
- UDP Multicast exige configuração específica de roteador (inviável em campo)
- HLS tradicional tem latência de 6+ segundos (inaceitável para esportes ao vivo)

## Solução

Sistema com dois componentes:

1. **Agente Local** — executável Tauri v2 (Windows) que roda no PC do caixa. Orquestra FFmpeg, serve o Web Receiver via HTTP, e distribui o stream via WebSocket.
2. **Web Receiver** — página Svelte 5 servida pelo Agente. Roda no browser das TVs. Usa MSE (Media Source Extensions) para playback de baixíssima latência via `mpegts.js`. Exibe overlays de Digital Signage em camada CSS separada.

## User Stories

### US-01: Iniciar stream numa TV
**Como** operador do bar  
**Quero** chamar `POST /api/source` com uma URL IPTV ou YouTube  
**Para que** todas as TVs abertas em `http://<ip-do-caixa>:8080` comecem a exibir o vídeo automaticamente

**Critérios de aceite:**
- FFmpeg spawna em ≤ 2s após a requisição
- Browser na TV conecta ao WebSocket `/stream` e vídeo começa a tocar
- Latência end-to-end < 2 segundos (IPTV direto)
- Se já existe stream ativo, o processo anterior é encerrado limpo antes do novo spawn

### US-02: Trocar de canal
**Como** operador  
**Quero** chamar `POST /api/source` com nova URL enquanto um stream está rodando  
**Para que** as TVs troquem de canal sem interrupção prolongada e sem processos zumbi

**Critérios de aceite:**
- FFmpeg anterior recebe SIGTERM e encerra em ≤ 3s
- Se não encerrar, recebe SIGKILL
- Novo FFmpeg spawna após confirmação de encerramento do anterior
- Nenhum processo `ffmpeg.exe` zumbi no Gerenciador de Tarefas

### US-03: Exibir promoção sobreposta
**Como** operador  
**Quero** chamar `POST /api/signage` com `{"action":"show_promo","title":"Cerveja R$8"}`  
**Para que** um banner apareça sobre o vídeo em todas as TVs simultaneamente, sem interromper o stream

**Critérios de aceite:**
- Banner aparece em ≤ 500ms nas TVs conectadas
- Vídeo continua rodando sem artefatos
- `POST /api/signage {"action":"clear"}` remove o banner

### US-04: TV reconecta automaticamente
**Como** operador  
**Quero** que a TV reconecte ao WebSocket se a conexão cair (Wi-Fi instável)  
**Para que** o bar não precise intervenção manual para retomar o stream

**Critérios de aceite:**
- Web Receiver tenta reconectar com backoff exponencial (1s → 2s → 4s → 8s → 16s max)
- Após reconexão, stream retoma do ponto atual (live edge)

### US-05: Verificar status do sistema
**Como** operador  
**Quero** chamar `GET /api/status`  
**Para que** eu saiba o estado atual do FFmpeg e quantas TVs estão conectadas

**Critérios de aceite:**
- Retorna `{ status: 'idle'|'starting'|'streaming'|'error', connectedTVs: number, source?: Source }`

## Restrições Técnicas

- **Codec:** H.264 baseline profile level 3.1 + AAC (máxima compatibilidade com Samsung Tizen)
- **Container:** MPEG-TS via stdout do FFmpeg para o WebSocket
- **Latência máxima alvo:** < 2s end-to-end para fontes IPTV
- **Bandwidth:** aceitável até ~15 TVs simultâneas (~45Mbps em AP de 100Mbps)
- **Windows:** o Agente Local deve rodar em Windows 10/11 sem WSL
- **Standalone:** `node dist/index.js` deve funcionar sem o wrapper Tauri (para dev/lab)

## O que NÃO está no escopo desta fase

- ADB over Wi-Fi (acordar dongles Android)
- Cast Protocol (Chromecast via SDK)
- Interface visual polida (controle do operador)
- Autenticação / multi-tenancy
- Métricas de telemetria das TVs
