#!/bin/bash
# StreamBar — Setup do servidor Linux
# Testado em Ubuntu 22.04 / Debian 12
# Uso: sudo bash setup-server.sh

set -e

INSTALL_DIR="/opt/streambar"
SERVICE_USER="streambar"
REPO_URL="https://github.com/darkymeubem/StreamBar.git"

echo ""
echo "╔══════════════════════════════════╗"
echo "║   StreamBar — Setup do Servidor  ║"
echo "╚══════════════════════════════════╝"
echo ""

# ── Dependências do sistema ──────────────────────────────────
echo "[1/7] Instalando dependências do sistema..."
apt-get update -qq
apt-get install -y -qq \
    curl git ffmpeg mosquitto mosquitto-clients \
    python3 python3-pip python3-venv \
    ufw

# ── Node.js 20 ───────────────────────────────────────────────
echo "[2/7] Instalando Node.js 20..."
if ! command -v node &>/dev/null || [[ "$(node -v)" != v20* ]]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
fi
echo "     Node.js $(node -v) — OK"

# ── yt-dlp ───────────────────────────────────────────────────
echo "[3/7] Instalando yt-dlp..."
curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
chmod +x /usr/local/bin/yt-dlp
echo "     yt-dlp $(yt-dlp --version) — OK"

# ── Usuário de serviço ───────────────────────────────────────
echo "[4/7] Criando usuário '$SERVICE_USER'..."
id "$SERVICE_USER" &>/dev/null || useradd --system --no-create-home --shell /bin/false "$SERVICE_USER"

# ── Clonar / atualizar repositório ──────────────────────────
echo "[5/7] Instalando código em $INSTALL_DIR..."
if [ -d "$INSTALL_DIR/.git" ]; then
    git -C "$INSTALL_DIR" pull --quiet
else
    git clone --quiet "$REPO_URL" "$INSTALL_DIR"
fi

# Build do backend
cd "$INSTALL_DIR/server"
npm install --silent
npx tsc

chown -R "$SERVICE_USER:$SERVICE_USER" "$INSTALL_DIR"

# ── .env ─────────────────────────────────────────────────────
if [ ! -f "$INSTALL_DIR/server/.env" ]; then
    echo "[6/7] Criando .env — preencha as variáveis depois:"
    cp "$INSTALL_DIR/server/.env.example" "$INSTALL_DIR/server/.env"
    echo "     ⚠  Edite $INSTALL_DIR/server/.env com suas credenciais Supabase"
else
    echo "[6/7] .env já existe — pulando"
fi

# ── Mosquitto ────────────────────────────────────────────────
cp "$INSTALL_DIR/infra/mosquitto/mosquitto.conf" /etc/mosquitto/conf.d/streambar.conf
systemctl enable mosquitto --quiet
systemctl restart mosquitto

# ── Firewall ─────────────────────────────────────────────────
echo "[7/7] Configurando firewall (ufw)..."
ufw allow 22/tcp    comment "SSH"       >/dev/null
ufw allow 3000/tcp  comment "StreamBar API" >/dev/null
ufw allow 1234/tcp  comment "StreamBar Stream TCP" >/dev/null
ufw allow 1883/tcp  comment "MQTT Broker" >/dev/null
ufw --force enable >/dev/null

# ── Systemd ──────────────────────────────────────────────────
cp "$INSTALL_DIR/infra/systemd/streambar-server.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable streambar-server --quiet
systemctl start streambar-server

echo ""
echo "╔══════════════════════════════════════════════════════╗"
echo "║  Instalação concluída!                               ║"
echo "╠══════════════════════════════════════════════════════╣"
echo "║  1. Edite as credenciais:                            ║"
echo "║     nano /opt/streambar/server/.env                  ║"
echo "║  2. Reinicie o serviço:                              ║"
echo "║     systemctl restart streambar-server               ║"
echo "║  3. Verifique os logs:                               ║"
echo "║     journalctl -u streambar-server -f                ║"
echo "╚══════════════════════════════════════════════════════╝"
echo ""

IP=$(hostname -I | awk '{print $1}')
echo "  IP do servidor: $IP"
echo "  API:    http://$IP:3000"
echo "  Stream: tcp://$IP:1234"
echo ""
