# Especificação de Feature — Barramento de Comunicação e Telemetria (comm-bus)

## Contexto e Justificativa

O operador do estabelecimento precisa saber em tempo real quais TVs estão online, se o stream está sendo reproduzido e a saúde do hardware (CPU, temperatura). Sem esse canal de telemetria, falhas passam despercebidas até alguém reclamar presencialmente.

O backend já gerencia o pipeline de vídeo (Milestone 1). Este milestone adiciona a camada de comunicação bidirecional: o backend escuta as TV Boxes via MQTT e espelha esse estado para o dashboard via Socket.io.

## Histórias de Usuário

- **Como** operador do estabelecimento,
  **eu quero** ver no dashboard quais TVs estão online e reproduzindo o stream,
  **para que** eu saiba imediatamente se alguma TV parou sem precisar ir até ela.

- **Como** operador do estabelecimento,
  **eu quero** ser avisado automaticamente quando uma TV fica offline,
  **para que** eu possa agir antes que o cliente perceba.

- **Como** operador do estabelecimento,
  **eu quero** ver a temperatura e CPU de cada TV Box,
  **para que** eu saiba se algum hardware está sobrecarregado.

## Pré-requisitos

- Mosquitto instalado e rodando na porta 1883 (localhost)
- TV Agent Python publicando em `tv/{id}/status` e `tv/{id}/metrics` a cada 5s

## Escopo Técnico

### 1. Módulos novos no backend (`server/src/`)

| Arquivo | Responsabilidade |
|---|---|
| `services/bus.ts` | EventEmitter singleton — canal interno entre serviços |
| `services/tv-store.ts` | Map em memória com estado de cada TV + watchdog de timeout |
| `services/mqtt.ts` | Cliente MQTT: conecta ao Mosquitto, parseia payloads, alimenta o store |
| `services/socket.ts` | Servidor Socket.io: escuta o bus, emite eventos para o dashboard |

### 2. Tópicos MQTT subscritos

| Tópico | Payload | Atualiza |
|---|---|---|
| `tv/+/status` | `{ id, status, isStreaming, timestamp }` | status, isStreaming, lastSeen |
| `tv/+/metrics` | `{ id, cpu, temperature }` | cpu, temperature, lastSeen |

O ID da TV é extraído do tópico (`tv/tv-01/status` → `"tv-01"`), não do payload.

### 3. Eventos internos (TelemetryBus)

| Evento | Payload | Emissor | Receptor |
|---|---|---|---|
| `tv:update` | `TVState` | MqttService | SocketService |
| `tv:offline` | `{ id: string }` | TVStateStore (watchdog) | SocketService |

### 4. Eventos Socket.io (backend → dashboard)

| Evento | Payload | Quando |
|---|---|---|
| `tv:snapshot` | `TVState[]` | cliente Socket.io conecta |
| `tv:update` | `TVState` | estado de qualquer TV muda |
| `tv:offline` | `{ id: string }` | TV atinge 15s sem heartbeat |

### 5. Endpoint REST novo

```
GET /api/tvs → TVState[]
```

Retorna snapshot síncrono do store para o carregamento inicial do dashboard.

## Critérios de Aceite

1. Ao receber uma mensagem MQTT em `tv/tv-01/status`, o estado da TV-01 é atualizado no store e o evento `tv:update` é emitido via Socket.io para todos os clientes conectados.
2. Após 15s sem mensagem de `tv-01`, o estado muda para `offline` e o evento `tv:offline` é emitido.
3. `GET /api/tvs` retorna array com o estado atual de todas as TVs conhecidas.
4. Um cliente Socket.io que conecta após TVs já estarem online recebe `tv:snapshot` com o estado completo imediatamente.
5. Reconexão ao Mosquitto é tentada automaticamente em caso de queda do broker.

## Fora de Escopo (MVP)

- Persistência de histórico de métricas em SQLite (só memória no MVP)
- Alertas por push notification
- Frames perdidos (adicionado em milestone posterior)
