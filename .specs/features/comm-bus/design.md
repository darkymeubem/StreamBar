# Design: Barramento de Comunicação e Telemetria (comm-bus)

## Arquitetura

```
Mosquitto :1883
    │ MQTT sub (tv/+/status, tv/+/metrics)
    ▼
MqttService
    │ parseia payload, extrai id do tópico
    ▼
TVStateStore (Map<string, TVState>)
    ├── upsert(id, partial) → atualiza campos + reinicia watchdog
    └── watchdog setTimeout(15s) → emite tv:offline no bus
    │
    ▼
TelemetryBus (EventEmitter singleton)
    │ eventos: tv:update, tv:offline
    ▼
SocketService
    ├── on('connection') → emite tv:snapshot com store.getAll()
    ├── on bus 'tv:update' → emit('tv:update', state) para todos
    └── on bus 'tv:offline' → emit('tv:offline', { id }) para todos

GET /api/tvs → store.getAll()
```

## Contratos de Tipos (adicionar em `src/types/index.ts`)

```typescript
interface TVState {
  id: string;
  status: 'online' | 'offline';
  isStreaming: boolean;
  cpu: number | null;
  temperature: number | null;
  lastSeen: Date;
}

// Payload MQTT tv/+/status
interface MqttStatusPayload {
  status: 'online' | 'offline';
  isStreaming: boolean;
  timestamp: number;
}

// Payload MQTT tv/+/metrics
interface MqttMetricsPayload {
  cpu: number;
  temperature: number;
}
```

## Inicialização no `src/index.ts`

```typescript
import { createServer } from 'http';
import { initSocket } from './services/socket';
import { mqttService } from './services/mqtt';

const httpServer = createServer(app);
initSocket(httpServer);        // Socket.io precisa do httpServer, não do app
mqttService.connect();         // conecta ao Mosquitto
httpServer.listen(PORT, ...);  // substituir app.listen
```

`app.listen` deve ser trocado por `httpServer.listen` para que Socket.io compartilhe o mesmo servidor HTTP.

## Dependências npm a instalar

```
npm install socket.io mqtt
npm install -D @types/mqtt
```

`socket.io` inclui seus próprios tipos. `mqtt` é o cliente MQTT para Node.js (biblioteca `MQTT.js`).

## Configuração do Mosquitto

Arquivo `infra/mosquitto/mosquitto.conf`:
```conf
listener 1883
allow_anonymous true
```

Comando para rodar (desenvolvimento):
```bash
mosquitto -c infra/mosquitto/mosquitto.conf
```

## Variáveis de ambiente

| Var | Padrão | Descrição |
|---|---|---|
| `MQTT_BROKER` | `mqtt://localhost:1883` | URL do broker |
| `TV_OFFLINE_TIMEOUT_MS` | `15000` | ms sem heartbeat para marcar offline |

## Reconexão MQTT

Usar opção nativa do cliente MQTT.js:
```typescript
mqtt.connect(BROKER_URL, {
  reconnectPeriod: 3000,   // tenta reconectar a cada 3s
  connectTimeout: 10000,
})
```
