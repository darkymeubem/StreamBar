# StreamBar — Guia de Setup

Ambiente local para desenvolvimento e organização do ambiente de produção (Linux).

---

## Instalação das dependências externas

Essas ferramentas precisam estar instaladas na máquina **antes** de rodar qualquer parte do projeto.

### Node.js 20

> **Ambiente:** dev + prod · **Agente:** servidor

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

> **Ambiente:** dev + prod · **Agente:** servidor, TV Box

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

> **Ambiente:** dev + prod · **Agente:** servidor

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

> **Ambiente:** dev + prod · **Agente:** servidor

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

> **Ambiente:** dev + prod · **Agente:** servidor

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

### mpv

> **Ambiente:** prod · **Agente:** TV Box

```bash
sudo apt-get install -y mpv
mpv --version
```

> Não é necessário em máquinas de desenvolvimento — o servidor e o frontend não usam mpv diretamente.

---

## Verificação rápida

> **Ambiente:** dev + prod · **Agente:** servidor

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

> **Ambiente:** dev · **Agente:** servidor, TV Box, cliente

O projeto tem **três arquivos `.env`**, cada um para um agente diferente:

| Arquivo | Agente | Criado a partir de |
|---|---|---|
| `.env` (raiz do projeto) | servidor + TV Agent | `.env.example` |
| `client/.env` | cliente (Vite) | `client/.env.example` |
| `server/.env` | servidor isolado (legado) | `server/.env.example` |

**Use `.env` da raiz como fonte-verdade.** O `server/.env.example` é mais antigo e está incompleto.

```bash
# Na raiz do projeto
cp .env.example .env
```

Abra `.env` e preencha no mínimo:

```
API_TOKEN=dev-token                    # pode ser qualquer string em dev
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<chave>
MQTT_USERNAME=                         # deixe em branco para broker sem auth
MQTT_PASSWORD=
```

### 2. Mosquitto (broker MQTT)

> **Ambiente:** dev · **Agente:** servidor

Use o arquivo de config sem autenticação já incluso no repositório:

```bash
# Linux / macOS — rode na raiz do projeto
mosquitto -v -c infra/mosquitto/mosquitto-dev.conf

# Windows (PowerShell) — rode na raiz do projeto
mosquitto -v -c infra\mosquitto\mosquitto-dev.conf
```

Isso sobe o broker na porta 1883 com `allow_anonymous true`, sem precisar tocar nas configs do sistema.

> Se preferir deixar o serviço do sistema sempre rodando, certifique-se de que ele está configurado com `allow_anonymous true` — o config de produção (`infra/mosquitto/mosquitto.conf`) tem autenticação habilitada e **não** deve ser copiado para dev.

### 3. Backend (Node.js)

> **Ambiente:** dev · **Agente:** servidor

O servidor lê variáveis de `server/.env`. Como a fonte-verdade é `.env` na raiz, copie-o:

```bash
# Na raiz do projeto
cp .env server/.env

cd server
npm install
npm run dev        # ts-node-dev com hot-reload na porta 3000
```

### 4. Frontend (React + Vite)

> **Ambiente:** dev · **Agente:** cliente

```bash
# Na raiz do projeto
cp client/.env.example client/.env
```

Abra `client/.env` e coloque o mesmo token do servidor:

```
VITE_API_TOKEN=dev-token
```

```bash
cd client
npm install
npm run dev        # dev server na porta 5173
```

Acesse em `http://localhost:5173`.

### 5. TV Agent (Python)

> **Ambiente:** dev · **Agente:** TV Box

```bash
cd tv-agent
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

As variáveis do agente ficam em `.env` (raiz), mas para rodar em dev você pode exportar diretamente:

```bash
export TV_ID=tv-local          # ID único desta TV — vira parte dos tópicos MQTT: tv/tv-local/status, tv/tv-local/metrics
export MQTT_BROKER=localhost:1883  # host:porta do broker MQTT
export STREAM_URL=tcp://127.0.0.1:1234  # URL passada ao mpv quando o backend mandar um comando "start"
export PUBLISH_INTERVAL=5      # intervalo em segundos entre cada publicação de heartbeat/métricas

python agent.py
```

> `STREAM_URL` tem default derivado do `MQTT_BROKER` (`tcp://<host>:1234`), então em dev com broker local ela pode ser omitida.

### 6. Monitorar MQTT em dev

> **Ambiente:** dev · **Agente:** servidor

```bash
mosquitto_sub -h localhost -t "tv/#" -v
```

---

## Testes

### Backend

> **Ambiente:** dev · **Agente:** servidor

```bash
cd server && npm test
```

### TV Agent

> **Ambiente:** dev · **Agente:** TV Box

```bash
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

> **Ambiente:** prod · **Agente:** servidor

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

> **Ambiente:** prod · **Agente:** servidor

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

> **Ambiente:** prod · **Agente:** servidor

```bash
useradd --system --no-create-home --shell /bin/false streambar
```

#### 3. Código e build

> **Ambiente:** prod · **Agente:** servidor

```bash
git clone https://github.com/darkymeubem/StreamBar.git /opt/streambar

cd /opt/streambar/server
npm install
npx tsc                           # gera dist/

chown -R streambar:streambar /opt/streambar
```

#### 4. Variáveis de ambiente

> **Ambiente:** prod · **Agente:** servidor, TV Agent, cliente

Em produção cada agente precisa do seu arquivo:

| Arquivo | Agente |
|---|---|
| `/opt/streambar/.env` | servidor + TV Agent |
| `/opt/streambar/client/.env` | cliente (build de produção) |

```bash
cp /opt/streambar/.env.example /opt/streambar/.env
nano /opt/streambar/.env   # preencha Supabase, API_TOKEN, MQTT_*
```

Gere o `API_TOKEN` com:

```bash
openssl rand -hex 32
```

Para o cliente (se servido como build estático):

```bash
cp /opt/streambar/client/.env.example /opt/streambar/client/.env
# Coloque o mesmo API_TOKEN gerado acima em VITE_API_TOKEN
nano /opt/streambar/client/.env
```

> Após editar `client/.env` é preciso rebuildar o frontend: `cd /opt/streambar/client && npm run build`

#### 5. Mosquitto com autenticação

> **Ambiente:** prod · **Agente:** servidor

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

> **Ambiente:** prod · **Agente:** servidor

```bash
ufw allow 22/tcp    comment "SSH"
ufw allow 3000/tcp  comment "StreamBar API"
ufw allow 1234/tcp  comment "StreamBar Stream"
ufw allow 1883/tcp  comment "MQTT"
ufw --force enable
```

#### 7. Serviço systemd do servidor

> **Ambiente:** prod · **Agente:** servidor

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

#### 1. Dependências

> **Ambiente:** prod · **Agente:** TV Box

```bash
apt-get install -y mpv python3 python3-venv
```

#### 2. Código do agente

> **Ambiente:** prod · **Agente:** TV Box

```bash
git clone https://github.com/darkymeubem/StreamBar.git /opt/streambar
cd /opt/streambar/tv-agent
python3 -m venv venv
venv/bin/pip install -r requirements.txt
```

#### 3. Serviços systemd

> **Ambiente:** prod · **Agente:** TV Box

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

> **Ambiente:** prod · **Agente:** servidor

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
