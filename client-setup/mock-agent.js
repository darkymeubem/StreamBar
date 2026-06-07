/**
 * StreamBar — Mock TV Agent (Windows)
 * Simula o tv-agent Python para testes no Windows.
 * Publica status e métricas via MQTT a cada 5s.
 * Assina tv/{TV_ID}/command e simula stop/start do mpv.
 *
 * Uso:
 *   node mock-agent.js [IP_SERVIDOR] [TV_ID]
 */

const path = require('path');
const os   = require('os');

let mqtt;
try {
  mqtt = require('mqtt');
} catch {
  mqtt = require(path.join(__dirname, '..', 'server', 'node_modules', 'mqtt'));
}

const SERVER_IP      = process.argv[2] || 'localhost';
const TV_ID          = process.argv[3] || 'tv-notebook';
const BROKER         = `mqtt://${SERVER_IP}:1883`;
const INTERVAL       = 5000;
const MQTT_USERNAME  = process.env.MQTT_USERNAME;
const MQTT_PASSWORD  = process.env.MQTT_PASSWORD;

let simulatedStreaming = true;

console.log(`\n[MockAgent] TV_ID=${TV_ID}  Broker=${BROKER}\n`);

const mqttOpts = {
  reconnectPeriod: 3000,
  ...(MQTT_USERNAME && MQTT_PASSWORD ? { username: MQTT_USERNAME, password: MQTT_PASSWORD } : {}),
};
const client = mqtt.connect(BROKER, mqttOpts);

client.on('connect', () => {
  console.log(`[MockAgent] Conectado ao broker`);
  client.subscribe(`tv/${TV_ID}/command`);
  publish();
  setInterval(publish, INTERVAL);
});

client.on('message', (_topic, message) => {
  try {
    const { action } = JSON.parse(message.toString());
    console.log(`[MockAgent] Comando recebido: ${action}`);
    simulatedStreaming = action === 'start';
  } catch {
    console.error('[MockAgent] Payload de comando inválido');
  }
});

client.on('error', (err) => {
  console.error(`[MockAgent] Erro MQTT: ${err.message}`);
});

client.on('reconnect', () => {
  console.log(`[MockAgent] Reconectando...`);
});

function getCpu() {
  const cpus  = os.cpus();
  const total = cpus.reduce((acc, c) => {
    const t = Object.values(c.times).reduce((a, b) => a + b, 0);
    return { idle: acc.idle + c.times.idle, total: acc.total + t };
  }, { idle: 0, total: 0 });
  return Math.round((1 - total.idle / total.total) * 100);
}

function publish() {
  const status = {
    status:      'online',
    isStreaming: simulatedStreaming,
    timestamp:   Date.now(),
  };

  const metrics = {
    cpu:         getCpu(),
    temperature: Math.round(45 + Math.random() * 15),
  };

  client.publish(`tv/${TV_ID}/status`,  JSON.stringify(status));
  client.publish(`tv/${TV_ID}/metrics`, JSON.stringify(metrics));

  console.log(`[MockAgent] Publicado — CPU: ${metrics.cpu}%  Temp: ${metrics.temperature}°C  Streaming: ${simulatedStreaming}`);
}
