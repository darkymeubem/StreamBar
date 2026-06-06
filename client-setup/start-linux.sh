#!/bin/bash
# StreamBar — Script de inicialização do cliente (Linux / Raspberry Pi)
# Uso: ./start-linux.sh [IP_DO_SERVIDOR] [TV_ID]
#
# Exemplo:
#   ./start-linux.sh 192.168.1.100 tv-01

SERVER_IP="${1:-localhost}"
TV_ID="${2:-tv-01}"
STREAM_PORT="${STREAM_PORT:-1234}"
MQTT_PORT="${MQTT_PORT:-1883}"

echo ""
echo " StreamBar - Cliente de TV"
echo " Servidor : $SERVER_IP"
echo " TV ID    : $TV_ID"
echo ""

# ── Instalar dependências se necessário ──────────────────────
if ! command -v mpv &>/dev/null; then
    echo " Instalando mpv..."
    sudo apt-get install -y mpv
fi

if ! command -v python3 &>/dev/null; then
    echo " Python3 não encontrado. Instale manualmente."
    exit 1
fi

AGENT_DIR="$(dirname "$0")/../tv-agent"
if [ -f "$AGENT_DIR/requirements.txt" ] && [ ! -d "$AGENT_DIR/venv" ]; then
    echo " Criando virtualenv do agente..."
    python3 -m venv "$AGENT_DIR/venv"
    "$AGENT_DIR/venv/bin/pip" install -q -r "$AGENT_DIR/requirements.txt"
fi

# ── Inicia mpv em background ─────────────────────────────────
echo " Iniciando mpv..."
mpv \
    --fullscreen \
    --no-terminal \
    --no-osc \
    --osd-level=0 \
    --no-input-default-bindings \
    --cursor-autohide=always \
    --idle=yes \
    --input-ipc-server=/tmp/mpv.sock \
    --demuxer-max-bytes=500K \
    "tcp://$SERVER_IP:$STREAM_PORT" &
MPV_PID=$!

# ── Inicia tv-agent ──────────────────────────────────────────
echo " Iniciando tv-agent (TV_ID=$TV_ID)..."
if [ -f "$AGENT_DIR/venv/bin/python" ]; then
    PYTHON="$AGENT_DIR/venv/bin/python"
else
    PYTHON="python3"
fi

TV_ID="$TV_ID" \
MQTT_BROKER="$SERVER_IP:$MQTT_PORT" \
MPV_SOCKET="/tmp/mpv.sock" \
"$PYTHON" "$AGENT_DIR/agent.py" &
AGENT_PID=$!

echo ""
echo " Rodando. Pressione Ctrl+C para encerrar."
echo ""

# ── Encerra tudo ao sair ─────────────────────────────────────
trap "kill $MPV_PID $AGENT_PID 2>/dev/null; echo ' Encerrado.'" INT TERM
wait $AGENT_PID
