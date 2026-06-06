/**
 * StreamBar — Mock TV Agent (Windows)
 * Simula o tv-agent Python para testes no Windows.
 * Publica status e métricas via MQTT a cada 5s.
 *
 * Uso:
 *   node mock-agent.js [IP_SERVIDOR] [TV_ID]
 *
 * Exemplos:
 *   node mock-agent.js 192.168.1.27 tv-01
 *   node mock-agent.js localhost tv-notebook
 */

const path = require('path');
const os   = require('os');

// Procura mqtt no server/node_modules se não estiver instalado globalmente
let mqtt;
try {
  mqtt = require('mqtt');
} catch {
  mqtt = require(path.join(__dirname, '..', 'server', 'node_modules', 'mqtt'));
}

const SERVER_IP = process.argv[2] || 'localhost';
const TV_ID     = process.argv[3] || 'tv-notebook';
const BROKER    = `mqtt://${SERVER_IP}:1883`;
const INTERVAL  = 5000;

console.log(`\n[MockAgent] TV_ID=${TV_ID}  Broker=${BROKER}\n`);

const client = mqtt.connect(BROKER, { reconnectPeriod: 3000 });

client.on('connect', () => {
  console.log(`[MockAgent] Conectado ao broker`);
  publish();
  setInterval(publish, INTERVAL);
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
    status: 'online',
    isStreaming: true,   // simula mpv reproduzindo
    timestamp: Date.now(),
  };

  const metrics = {
    cpu:         getCpu(),
    temperature: Math.round(45 + Math.random() * 15), // 45–60°C simulado
  };

  client.publish(`tv/${TV_ID}/status`,  JSON.stringify(status));
  client.publish(`tv/${TV_ID}/metrics`, JSON.stringify(metrics));

  console.log(`[MockAgent] Publicado — CPU: ${metrics.cpu}%  Temp: ${metrics.temperature}°C`);
}
