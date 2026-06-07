import mqtt from 'mqtt';
import { upsert } from './tv-store';
import { telemetryBus } from './bus';
import { insertMetric, insertEvent } from './db';
import { MqttStatusPayload, MqttMetricsPayload, MqttCommandPayload } from '../types/index';

const BROKER_URL = process.env.MQTT_BROKER ?? 'mqtt://localhost:1883';

function ts(): string { return new Date().toISOString(); }

class MqttService {
  private client: mqtt.MqttClient | null = null;

  publish(topic: string, payload: MqttCommandPayload): void {
    if (!this.client) {
      console.warn(`[${ts()}] [MqttService] publish ignorado — client não conectado`);
      return;
    }
    this.client.publish(topic, JSON.stringify(payload), { qos: 1 });
  }

  connect(): void {
    const username = process.env.MQTT_USERNAME;
    const password = process.env.MQTT_PASSWORD;

    const client = mqtt.connect(BROKER_URL, {
      reconnectPeriod: 3000,
      connectTimeout: 10000,
      ...(username && password ? { username, password } : {}),
    });

    this.client = client;

    client.on('connect', () => {
      console.log(`[${ts()}] [MqttService] conectado a ${BROKER_URL}`);
      client.subscribe(['tv/+/status', 'tv/+/metrics'], (err) => {
        if (err) {
          console.error(`[${ts()}] [MqttService] [ERRO] -> subscribe: ${err.message}`);
        }
      });
    });

    client.on('message', (topic: string, payload: Buffer) => {
      const parts = topic.split('/');
      if (parts.length !== 3) return;
      const id = parts[1];
      const type = parts[2];

      try {
        const data: unknown = JSON.parse(payload.toString());

        if (type === 'status') {
          const p = data as MqttStatusPayload;
          const wasOnline = upsert(id, {}).status === 'online';
          const state = upsert(id, { status: 'online', isStreaming: Boolean(p.isStreaming) });
          telemetryBus.emit('tv:update', state);
          if (!wasOnline) void insertEvent(id, 'tv:online');
        } else if (type === 'metrics') {
          const p = data as MqttMetricsPayload;
          const cpu = Number(p.cpu);
          const temperature = Number(p.temperature);
          const state = upsert(id, { cpu, temperature });
          telemetryBus.emit('tv:update', state);
          void insertMetric(id, cpu, temperature);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[${ts()}] [MqttService] [ERRO] -> parse "${topic}": ${msg}`);
      }
    });

    client.on('error', (err: Error) => {
      console.error(`[${ts()}] [MqttService] [ERRO] -> ${err.message}`);
    });

    client.on('reconnect', () => {
      console.log(`[${ts()}] [MqttService] tentando reconectar...`);
    });

    client.on('offline', () => {
      console.log(`[${ts()}] [MqttService] broker inacessível`);
    });
  }
}

export const mqttService = new MqttService();
