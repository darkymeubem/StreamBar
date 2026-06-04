import mqtt from 'mqtt';
import { upsert } from './tv-store';
import { telemetryBus } from './bus';
import { MqttStatusPayload, MqttMetricsPayload } from '../types/index';

const BROKER_URL = process.env.MQTT_BROKER ?? 'mqtt://localhost:1883';

function ts(): string { return new Date().toISOString(); }

class MqttService {
  connect(): void {
    const client = mqtt.connect(BROKER_URL, {
      reconnectPeriod: 3000,
      connectTimeout: 10000,
    });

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
          const state = upsert(id, { status: 'online', isStreaming: Boolean(p.isStreaming) });
          telemetryBus.emit('tv:update', state);
        } else if (type === 'metrics') {
          const p = data as MqttMetricsPayload;
          const state = upsert(id, { cpu: Number(p.cpu), temperature: Number(p.temperature) });
          telemetryBus.emit('tv:update', state);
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
