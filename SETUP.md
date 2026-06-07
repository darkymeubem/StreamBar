# StreamBar — Guia de Setup

Ambiente local para desenvolvimento e organização do ambiente de produção (Linux).

---

## Instalação das dependências externas

Essas ferramentas precisam estar instaladas na máquina **antes** de rodar qualquer parte do projeto.

### Node.js 20

**Ubuntu/Debian:**
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo bash -
sudo apt-get install -y nodejs
node -v   # deve exibir v20.x.x
```

**macOS (Homebrew):**
```bash
brew install node@20
node -v
```

**Windows:**  
Baixe o instalador LTS em nodejs.org. Marque "Add to PATH" durante a instalação.

---

### Python 3.11+

**Ubuntu/Debian:**
```bash
sudo apt-get install -y python3 python3-pip python3-venv
python3 --version
```

**macOS:**
```bash
brew install python@3.11
```

**Windows:**  
Baixe em python.org. Marque "Add Python to PATH" durante a instalação.

---

### FFmpeg

**Ubuntu/Debian:**
```bash
sudo apt-get install -y ffmpeg
ffmpeg -version
```

**macOS:**
```bash
brew install ffmpeg
```

**Windows:**  
Baixe o build estático em ffmpeg.org/download (seção "Windows builds by BtbN").  
Extraia e adicione a pasta `bin/` ao PATH do sistema.

---

### yt-dlp

Instale sempre como binário — é atualizado com mais frequência que o pacote pip.

**Linux/macOS:**
```bash
sudo curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
    -o /usr/local/bin/yt-dlp
sudo chmod +x /usr/local/bin/yt-dlp
yt-dlp --version
```

**Windows (PowerShell como admin):**
```powershell
Invoke-WebRequest -Uri "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" `
    -OutFile "C:\Windows\System32\yt-dlp.exe"
yt-dlp --version
```

> **Importante:** o yt-dlp quebra com frequência quando o YouTube muda sua API.  
> Antes de investigar erros de stream do YouTube, sempre rode: `yt-dlp -U`

---

### Mosquitto (broker MQTT)

**Ubuntu/Debian:**
```bash
sudo apt-get install -y mosquitto mosquitto-clients
sudo systemctl enable mosquitto
sudo systemctl start mosquitto
mosquitto -v   # ou: systemctl status mosquitto
```

**macOS:**
```bash
brew install mosquitto
brew services start mosquitto
```

**Windows:**  
Baixe o instalador em mosquitto.org/download.  
Após instalar, o serviço `Mosquitto Broker` aparece no Gerenciador de Serviços.

---

### mpv (apenas TV Boxes / produção)

```bash
sudo apt-get install -y mpv
mpv --version
```

> Não é necessário em máquinas de desenvolvimento — o servidor e o frontend não usam mpv diretamente.

---

## Verificação rápida

Rode esse bloco para confirmar que tudo está instalado corretamente:

```bash
node -v          # v20.x.x
python3 --version # 3.11+
ffmpeg -version  # ffmpeg version 6+
yt-dlp --version
mosquitto -v     # ou: mosquitto --version
```

---

## Ambiente Local (Desenvolvimento)

### 1. Variáveis de ambiente

```bash
# Raiz do projeto — cria o .env unificado
cp .env.example .env
```

Abra `.env` e preencha no mínimo:

```
API_TOKEN=qualquer-string-para-dev     # pode ser "dev-token"
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<chave>
MQTT_USERNAME=                         # deixe em branco se o broker estiver anônimo
MQTT_PASSWORD=
```

O `server/.env.example` também existe para quem sobe só o servidor isolado — use o `.env` da raiz como fonte-verdade.

### 2. Mosquitto (broker MQTT)

Para dev, rode o broker sem autenticação:

```bash
# Linux / macOS
mosquitto -v

# Windows (PowerShell, com Mosquitto instalado)
mosquitto -v
```

Ou deixe o serviço do sistema rodando — ele sobe na porta 1883 por padrão.

> Para desabilitar auth em dev, edite (ou crie) `/etc/mosquitto/conf.d/local.conf`:
> ```
> listener 1883
> allow_anonymous true
> ```

### 3. Backend (Node.js)

```bash
cd server
npm install
npm run dev        # ts-node-dev com hot-reload na porta 3000
```

Variáveis lidas de `server/.env` (ou do `.env` da raiz se você usar um link simbólico).  
Se preferir apontar direto para o `.env` raiz:

```bash
cd server
cp ../.env .env    # ou crie um link: ln -s ../.env .env
npm run dev
```

### 4. Frontend (React + Vite)

```bash
cd client
npm install
```

Crie `client/.env` com o mesmo `API_TOKEN` que o servidor:

```
VITE_API_TOKEN=dev-token
```

```bash
npm run dev        # dev server na porta 5173
```

Acesse em `http://localhost:5173`.

### 5. TV Agent (Python)

```bash
cd tv-agent
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt

# Variáveis mínimas para dev
export TV_ID=tv-local
export MQTT_BROKER=localhost:1883
export STREAM_URL=tcp://127.0.0.1:1234
export PUBLISH_INTERVAL=5

python agent.py
```

### 6. Monitorar MQTT em dev

```bash
mosquitto_sub -h localhost -t "tv/#" -v
```

---

## Testes

```bash
# Backend
cd server && npm test

# TV Agent
cd tv-agent && python -m pytest test_agent.py -v
```

---

## Ambiente de Produção (Linux)

### Visão geral da instalação

```
/opt/streambar/
├── server/          ← build Node.js (dist/)
│   └── .env         ← credenciais reais
├── tv-agent/        ← script Python + venv
└── infra/           ← arquivos de configuração
```

### Setup automático (servidor central)

Execute uma única vez em um servidor Ubuntu 22.04 / Debian 12:

```bash
sudo bash infra/setup-server.sh
```

O script faz tudo: instala Node.js 20, FFmpeg, yt-dlp, Mosquitto, clona o repositório em `/opt/streambar`, compila o TypeScript e habilita o serviço systemd.

Após o script, edite as credenciais reais:

```bash
sudo nano /opt/streambar/server/.env
sudo systemctl restart streambar-server
```

### Setup manual passo a passo

Se preferir controle total:

#### 1. Dependências do sistema

```bash
apt-get install -y curl git ffmpeg mosquitto mosquitto-clients \
    python3 python3-pip python3-venv ufw

# Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs

# yt-dlp (binário direto — mais atualizado que o pip)
curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
    -o /usr/local/bin/yt-dlp
chmod +x /usr/local/bin/yt-dlp
```

#### 2. Usuário de serviço

```bash
useradd --system --no-create-home --shell /bin/false streambar
```

#### 3. Código e build

```bash
git clone https://github.com/darkymeubem/StreamBar.git /opt/streambar

cd /opt/streambar/server
npm install
npx tsc                           # gera dist/

chown -R streambar:streambar /opt/streambar
```

#### 4. Variáveis de ambiente

```bash
cp /opt/streambar/server/.env.example /opt/streambar/server/.env
nano /opt/streambar/server/.env   # preencha Supabase, API_TOKEN, MQTT_*
```

Gere o `API_TOKEN` com:

```bash
openssl rand -hex 32
```

#### 5. Mosquitto com autenticação

```bash
sudo bash /opt/streambar/infra/mosquitto/setup-auth.sh
# Escolha uma senha para o usuário "streambar"
```

Copie a configuração:

```bash
cp /opt/streambar/infra/mosquitto/mosquitto.conf /etc/mosquitto/conf.d/streambar.conf
systemctl restart mosquitto
```

#### 6. Firewall

```bash
ufw allow 22/tcp    comment "SSH"
ufw allow 3000/tcp  comment "StreamBar API"
ufw allow 1234/tcp  comment "StreamBar Stream"
ufw allow 1883/tcp  comment "MQTT"
ufw --force enable
```

#### 7. Serviço systemd do servidor

```bash
cp /opt/streambar/infra/systemd/streambar-server.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable streambar-server
systemctl start streambar-server
```

Verificar:

```bash
systemctl status streambar-server
journalctl -u streambar-server -f
```

---

### Setup nas TV Boxes

Cada TV Box roda dois serviços: o player (`mpv`) e o agente Python.

#### 1. Dependências

```bash
apt-get install -y mpv python3 python3-venv
```

#### 2. Código do agente

```bash
git clone https://github.com/darkymeubem/StreamBar.git /opt/streambar
cd /opt/streambar/tv-agent
python3 -m venv venv
venv/bin/pip install -r requirements.txt
```

#### 3. Serviços systemd

Edite `infra/systemd/tv-agent.service` e `tv-player.service` com o IP real do servidor e o ID da TV:

```bash
# tv-agent.service — ajuste:
#   Environment=TV_ID=tv-02            ← ID único por TV
#   Environment=MQTT_BROKER=192.168.1.100:1883

# tv-player.service — ajuste:
#   tcp://192.168.1.100:1234           ← IP do servidor central
```

Instale os serviços:

```bash
cp /opt/streambar/infra/systemd/tv-agent.service  /etc/systemd/system/
cp /opt/streambar/infra/systemd/tv-player.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable tv-agent tv-player
systemctl start tv-agent tv-player
```

---

## Referência rápida de portas

| Porta | Protocolo | Serviço |
|---|---|---|
| 3000 | TCP | Backend REST + Socket.io |
| 1234 | TCP | Stream de vídeo (MPEG-TS) |
| 1883 | TCP | Mosquitto MQTT |
| 5173 | TCP | Frontend Vite (dev apenas) |

---

## Checklist de diagnóstico

```bash
# Servidor rodando?
systemctl status streambar-server

# MQTT recebendo heartbeat das TVs?
mosquitto_sub -h localhost -u streambar -P <senha> -t "tv/#" -v

# Stream ativo?
ffprobe tcp://localhost:1234

# Logs do servidor
journalctl -u streambar-server -f

# yt-dlp desatualizado? (causa mais comum de falha no YouTube)
yt-dlp -U
```
