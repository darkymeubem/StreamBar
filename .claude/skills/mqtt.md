# Skill — MQTT (Mosquitto)

Padrões de MQTT deste projeto. Broker: Mosquitto em `localhost:1883`.

---

## Tópicos

| Tópico | Direção | Payload |
|---|---|---|
| `tv/all/command` | servidor → todas as TVs | `{"action": "..."}` |
| `tv/{id}/command` | servidor → TV específica | `{"action": "..."}` |
| `tv/{id}/status` | TV → servidor | `{"id", "status", "timestamp", "reason?"}` |
| `tv/{id}/metrics` | TV → servidor | `{"cpu", "temp"}` |

---

## Ações de comando

| action | Quem age | Comportamento |
|---|---|---|
| `restart_player` | TV Agent | mata e reinicia mpv |
| `source_changed` | TV Agent | ack — mpv reconecta automaticamente |

---

## No servidor (Node.js — pacote `mqtt`)

```typescript
import mqtt from 'mqtt'

const client = mqtt.connect(process.env.MQTT_BROKER ?? 'mqtt://localhost:1883')

client.on('connect', () => {
  client.subscribe('tv/+/status')
  client.subscribe('tv/+/metrics')
})

client.on('message', (topic, payload) => {
  const [, tvId, event] = topic.split('/')
  const data = JSON.parse(payload.toString())
  // processar por event: 'status' | 'metrics'
})

// Enviar comando
client.publish('tv/all/command', JSON.stringify({ action: 'source_changed' }))
client.publish('tv/tv-01/command', JSON.stringify({ action: 'restart_player' }))
```

---

## Na TV Box (Python — pacote `paho-mqtt`)

```python
import paho.mqtt.client as mqtt
import json

def on_message(client, userdata, msg):
    command = json.loads(msg.payload.decode())
    action = command.get('action')
    # tratar por action

client = mqtt.Client(client_id=TV_ID)
client.on_message = on_message
client.connect(MQTT_BROKER, 1883, keepalive=60)
client.subscribe(f'tv/{TV_ID}/command')
client.subscribe('tv/all/command')
client.loop_start()  # assíncrono — não bloqueia

# Publicar
client.publish(f'tv/{TV_ID}/status', json.dumps({
    "id": TV_ID,
    "status": "online",
    "timestamp": int(time.time())
}))
```

---

## Detecção de TV offline (no servidor)

Sem mecanismo nativo de "will" neste projeto.
Usar `setInterval` a cada 5s no backend:

```typescript
setInterval(() => {
  const now = Date.now()
  for (const [id, tv] of tvRegistry) {
    if (now - tv.lastSeen > 15_000 && tv.status !== 'offline') {
      tvRegistry.set(id, { ...tv, status: 'offline' })
      io.emit('tv:status', { id, status: 'offline' })
    }
  }
}, 5_000)
```

---

## Monitorar via CLI

```bash
# Ver tudo
mosquitto_sub -h localhost -t "tv/#" -v

# Ver só status
mosquitto_sub -h localhost -t "tv/+/status" -v

# Enviar comando manual
mosquitto_pub -h localhost -t "tv/tv-01/command" \
  -m '{"action":"restart_player"}'
```
