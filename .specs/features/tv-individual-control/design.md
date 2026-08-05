# Design — Controle Individual por TV

## Arquitetura

Abordagem: **MQTT puro**. Backend publica comandos via MQTT; agent assina e gerencia o mpv localmente. Segue a regra do projeto: MQTT é o único canal de controle remoto das TVs.

## Tópicos MQTT

| Tópico | Direção | Payload |
|---|---|---|
| `tv/+/status` | agent → broker → backend | `{ status, isStreaming, timestamp }` (existente) |
| `tv/+/metrics` | agent → broker → backend | `{ cpu, temperature }` (existente) |
| `tv/{id}/command` | backend → broker → agent | `{ action: "stop" \| "start" }` |

## Fluxos

| Evento | Backend publica |
|---|---|
| Operador para TV X | `tv/{id}/command` → `{ action: "stop" }` |
| Operador inicia TV X | `tv/{id}/command` → `{ action: "start" }` |
| Novo stream global (`POST /api/source`) | `tv/{id}/command` → `{ action: "start" }` para **todas** as TVs no store |
| Stop global (`POST /api/stop`) | nada — mpv perde a fonte TCP e encerra sozinho |

## Componentes alterados

### `server/src/services/mqtt.ts`
- Guarda referência ao `client` mqtt como campo da classe
- Expõe `publish(topic: string, payload: object): void`

### `server/src/routes/tv.ts` (novo)
- `POST /api/tv/:id/stop` → publica `{ action: "stop" }` para `tv/{id}/command`
- `POST /api/tv/:id/start` → publica `{ action: "start" }` para `tv/{id}/command`
- Retorna 404 se TV não existe no store; 409 se offline

### `server/src/routes/source.ts`
- Após iniciar stream com sucesso, itera `getAll()` do tv-store e publica `{ action: "start" }` para cada TV

### `server/src/types/index.ts`
- Adiciona `MqttCommandPayload: { action: 'stop' | 'start' }`

### `tv-agent/agent.py`
- Na conexão, assina `tv/{TV_ID}/command`
- Handler: `stop` → `pkill -f mpv`; `start` → `Popen(["mpv", STREAM_URL, "--demuxer-max-bytes=500K", "--fullscreen"])`
- `STREAM_URL` = env var `STREAM_URL` ou fallback `tcp://{MQTT_HOST}:1234`

### `client-setup/mock-agent.js`
- Assina `tv/{TV_ID}/command`
- Ao receber comando, loga e atualiza `isStreaming` simulado no próximo publish

### `client/src/components/TVCard.tsx`
- Botão **■ Parar** quando `isStreaming = true` e TV online
- Botão **▶ Ligar** quando `isStreaming = false` e TV online
- Ambos desabilitados durante loading e quando TV offline
- Chamam `POST /api/tv/:id/stop` e `POST /api/tv/:id/start`
- Estado atualiza via Socket.io automaticamente (sem polling)

## Sem mudanças em
- `tv-store.ts` — `isStreaming` reportado pelo agent continua sendo a fonte de verdade
- `socket.ts` — já emite `tv:update` corretamente
- Schema Supabase — nenhuma tabela nova necessária
