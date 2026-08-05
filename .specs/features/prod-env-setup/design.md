# Design — Preparação do Ambiente de Teste em Produção

## Arquitetura do ambiente de teste

```
┌─────────────────────────────────────────────┐
│  PC Windows (servidor)                      │
│                                             │
│  ┌──────────────────────────────────────┐   │
│  │  WSL2 (Ubuntu 22.04)                 │   │
│  │  networkingMode=mirrored             │   │
│  │  systemd=true                        │   │
│  │                                      │   │
│  │  mosquitto.service  :1883            │   │
│  │  streambar-server.service  :3000     │   │
│  │  (FFmpeg → stream TCP :1234)         │   │
│  └──────────────────────────────────────┘   │
│                                             │
│  IP: 192.168.x.PC (visível na LAN via       │
│       mirrored networking)                  │
└──────────────────┬──────────────────────────┘
                   │ LAN Wi-Fi / Ethernet
┌──────────────────▼──────────────────────────┐
│  Notebook (TV box simulada)                 │
│  Ubuntu 22.04 dual boot                     │
│                                             │
│  tv-agent.service  (paho-mqtt + psutil)     │
│  tv-player.service (mpv)                    │
│                                             │
│  TV_ID=tv-01                                │
│  MQTT_BROKER=192.168.x.PC:1883             │
└─────────────────────────────────────────────┘
```

## Componentes

### 1. Configuração WSL2 (arquivos no repositório)

**`infra/wsl/.wslconfig`** — copiado para `C:\Users\<user>\.wslconfig`:
```ini
[wsl2]
networkingMode=mirrored
```

**`infra/wsl/wsl.conf`** — copiado para `/etc/wsl.conf` dentro do WSL2:
```ini
[boot]
systemd=true
```

Após aplicar: `wsl --shutdown` + reiniciar WSL2.

### 2. Script de setup da TV box

**`infra/setup-tvbox.sh`** — executado no notebook Ubuntu:

```
Argumentos: <TV_ID> <SERVER_IP> [USERNAME]
Exemplo:    sudo bash setup-tvbox.sh tv-01 192.168.1.100 felipe
```

`USERNAME` é o usuário Linux que roda a sessão gráfica (dono do DISPLAY). Default: `$SUDO_USER`.

Passos internos:
1. `apt install mpv python3 python3-pip python3-venv`
2. Criar `/opt/streambar/tv-agent/venv` + instalar `paho-mqtt psutil`
3. Clonar/copiar `tv-agent/agent.py` para `/opt/streambar/tv-agent/`
4. Substituir variáveis nos unit files antes de copiar para `/etc/systemd/system/`:
   - `tv-agent.service`: `TV_ID`, `MQTT_BROKER`
   - `tv-player.service`: `User`, `tcp://SERVER_IP:1234`, `XAUTHORITY=/home/USERNAME/`
5. `systemctl daemon-reload && systemctl enable --now tv-agent tv-player`

### 3. Runbook de validação

**`infra/FIELD-TEST.md`** — checklist executável passo a passo para o operador,
com comandos exatos para verificar cada etapa e o que fazer se falhar.

## Fluxo de dados no teste

```
Dashboard (browser)
  → POST /api/source  (Bearer token)
    → FFmpegService spawna yt-dlp + ffmpeg
      → stream TCP tcp://0.0.0.0:1234
        → MQTT publish tv/tv-01/command {action: "play", url: "tcp://192.168.x.PC:1234"}
          → tv-agent recebe comando
            → mpv abre tcp://192.168.x.PC:1234
              → vídeo aparece no notebook
```

## Decisões

- **TCP em vez de UDP multicast:** notebook e PC podem estar em redes diferentes
  (Wi-Fi vs Ethernet). TCP é mais robusto para o teste de campo sem depender do roteador.
  Multicast UDP validado em etapa separada com EAP225 configurado.
- **WSL2 mirrored em vez de NAT:** evita configuração manual de port forwarding para
  cada porta (3000, 1883, 1234). Com mirrored, o IP do WSL2 = IP do PC.
- **`setup-tvbox.sh` parametrizado:** `TV_ID` e `MQTT_BROKER_IP` como argumentos
  para facilitar múltiplas TVs no futuro sem editar o script.
