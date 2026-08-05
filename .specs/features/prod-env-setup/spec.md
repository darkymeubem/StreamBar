# Spec — Preparação do Ambiente de Teste em Produção

## Contexto

O projeto está funcional em laboratório (dev no Windows). Para validar o fluxo real
(stream → MQTT → mpv), é necessário montar um ambiente que simule a produção:

- **Servidor:** PC Windows com WSL2 (mirrored networking + systemd) simulando o servidor Linux dedicado
- **TV box:** Notebook com Ubuntu (dual boot) simulando uma TV box real

O servidor de produção final será uma máquina Linux dedicada separada — o `setup-server.sh`
já cobre esse caminho. Este spec cobre o ambiente de **teste de campo intermediário**.

## Objetivos

1. Servidor rodando em modo produção (systemd) via WSL2 no PC Windows
2. TV box simulada no notebook Ubuntu com tv-agent + mpv gerenciados por systemd
3. Fluxo completo validado: dashboard → API → FFmpeg → stream → MQTT → mpv

## Fora de escopo

- Instalar dual boot no notebook (passo manual do usuário, fora do código)
- Resolver driver de rede do Linux nativo no PC servidor
- Multicast UDP (validado em etapa posterior com roteador EAP225)
- Stress-test de 24h (etapa seguinte após este setup)

## Requisitos

### Servidor (WSL2)
- WSL2 com `networkingMode=mirrored` — IP do PC visível na rede local
- Systemd habilitado dentro do WSL2
- `setup-server.sh` rodado dentro do WSL2 → instala Node.js 20, FFmpeg, yt-dlp, Mosquitto
- `streambar-server.service` e `mosquitto.service` ativo e em `enabled`
- `.env` com Bearer token e credenciais Supabase configurado

### TV box (notebook Ubuntu)
- Script `infra/setup-tvbox.sh` novo, executável como `sudo bash setup-tvbox.sh <TV_ID> <MQTT_BROKER_IP>`
- Instala: `mpv`, Python 3 + venv, `paho-mqtt`, `psutil`
- Copia e ativa `tv-agent.service` com `TV_ID` e `MQTT_BROKER` parametrizados
- Copia e ativa `tv-player.service`
- Ao final: `tv-agent` conectado ao broker, aparece no dashboard

### Runbook de validação
- Checklist em `infra/FIELD-TEST.md` cobrindo:
  1. Verificar conectividade PC ↔ notebook
  2. Confirmar broker MQTT acessível (`mosquitto_pub` de teste)
  3. Confirmar TV aparece no dashboard (`GET /api/tvs`)
  4. Iniciar stream YouTube pelo dashboard
  5. Confirmar mpv abrindo no notebook
  6. Observar 10 min sem truncagem
  7. Verificar logs (`journalctl -u tv-agent -f` e `journalctl -u streambar-server -f`)

## Critério de sucesso

Vídeo YouTube rodando no mpv do notebook, sem truncagem, gerenciado por systemd
nos dois lados, por pelo menos 10 minutos.
