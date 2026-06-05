const { spawn, execSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { io } = require('socket.io-client');
const mqtt = require('mqtt');

const MOSQUITTO_EXE = 'C:\\Program Files\\mosquitto\\mosquitto.exe';
const TEST_MQTT_PORT = 11883;
const TMP_CONF = path.join(__dirname, 'test-mosquitto.conf');

let serverProc;
let mosquittoProc;
let passed = 0;
let failed = 0;

function ok(label) { console.log('[PASS]', label); passed++; }
function fail(label, detail) { console.log('[FAIL]', label, detail ? '— ' + detail : ''); failed++; }
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

function reqGet(urlPath) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: 3000, path: urlPath }, (res) => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (_) { resolve(data); } });
    }).on('error', reject);
  });
}

async function waitForServer(maxMs = 15000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try { await reqGet('/api/tvs'); return; }
    catch (_) { await wait(300); }
  }
  throw new Error('Servidor não ficou pronto em ' + maxMs + 'ms');
}

// Aguarda um único evento socket com timeout — sem dupla contagem
function waitEvent(emitter, event, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(event, handler);
      reject(new Error('Timeout de ' + timeoutMs + 'ms aguardando "' + event + '"'));
    }, timeoutMs);
    function handler(data) {
      clearTimeout(timer);
      resolve(data);
    }
    emitter.once(event, handler);
  });
}

async function startMosquitto() {
  fs.writeFileSync(TMP_CONF, `listener ${TEST_MQTT_PORT}\nallow_anonymous true\npersistence false\n`);
  mosquittoProc = spawn(MOSQUITTO_EXE, ['-c', TMP_CONF], { stdio: ['ignore', 'pipe', 'pipe'] });
  mosquittoProc.stdout.on('data', d => process.stdout.write('  [MQTT] ' + d));
  mosquittoProc.stderr.on('data', d => process.stdout.write('  [MQTT] ' + d));
  await wait(1500);
}

function cleanup() {
  if (serverProc) { try { serverProc.kill(); } catch (_) {} serverProc = null; }
  if (mosquittoProc) { try { mosquittoProc.kill(); } catch (_) {} mosquittoProc = null; }
  try { fs.unlinkSync(TMP_CONF); } catch (_) {}
}

process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

async function runTests() {
  console.log('\n=== TESTES COMM-BUS ===\n');

  console.log('[INFO] Iniciando Mosquitto na porta ' + TEST_MQTT_PORT + '...');
  await startMosquitto();

  console.log('[INFO] Compilando TypeScript...');
  execSync('npx tsc', { cwd: __dirname, stdio: 'inherit' });

  console.log('[INFO] Iniciando servidor...');
  serverProc = spawn('node', ['dist/index.js'], {
    cwd: __dirname,
    shell: false,
    env: {
      ...process.env,
      TV_OFFLINE_TIMEOUT_MS: '4000',
      MQTT_BROKER: 'mqtt://localhost:' + TEST_MQTT_PORT
    }
  });
  serverProc.stdout.on('data', d => process.stdout.write('  [SRV] ' + d));
  serverProc.stderr.on('data', d => process.stdout.write('  [SRV] ' + d));

  console.log('[INFO] Aguardando servidor ficar pronto...');
  await waitForServer();
  console.log('[INFO] Servidor pronto.\n');

  // T1: GET /api/tvs retorna array vazio inicialmente
  try {
    const tvs = await reqGet('/api/tvs');
    if (Array.isArray(tvs) && tvs.length === 0) ok('T1: GET /api/tvs retorna [] inicialmente');
    else fail('T1', JSON.stringify(tvs));
  } catch (e) { fail('T1', e.message); }

  // T2: Socket.io conecta e recebe tv:snapshot vazio
  const socket = io('http://127.0.0.1:3000', { transports: ['websocket'] });
  try {
    const data = await waitEvent(socket, 'tv:snapshot', 5000);
    if (Array.isArray(data) && data.length === 0) ok('T2: Socket.io recebe tv:snapshot vazio na conexão');
    else fail('T2', JSON.stringify(data));
  } catch (e) { fail('T2', e.message); }

  // T3: Publicar status MQTT → tv:update no Socket.io
  const publisher = mqtt.connect('mqtt://localhost:' + TEST_MQTT_PORT);
  await new Promise(r => publisher.on('connect', r));

  const t3 = waitEvent(socket, 'tv:update', 5000);
  publisher.publish('tv/tv-01/status', JSON.stringify({ status: 'online', isStreaming: true, timestamp: Date.now() }));
  try {
    const state = await t3;
    if (state.id === 'tv-01' && state.status === 'online' && state.isStreaming === true) {
      ok('T3: tv:update recebido via Socket.io com dados corretos');
    } else fail('T3', JSON.stringify(state));
  } catch (e) { fail('T3', e.message); }

  // T4: GET /api/tvs mostra tv-01 online
  await wait(300);
  try {
    const tvs = await reqGet('/api/tvs');
    const tv01 = Array.isArray(tvs) && tvs.find(t => t.id === 'tv-01');
    if (tv01 && tv01.status === 'online' && tv01.isStreaming === true) ok('T4: GET /api/tvs retorna tv-01 online');
    else fail('T4', JSON.stringify(tvs));
  } catch (e) { fail('T4', e.message); }

  // T5: Publicar métricas → tv:update com cpu e temperature
  const t5 = waitEvent(socket, 'tv:update', 5000);
  publisher.publish('tv/tv-01/metrics', JSON.stringify({ cpu: 55, temperature: 48 }));
  try {
    const state = await t5;
    if (state.id === 'tv-01' && state.cpu === 55 && state.temperature === 48) {
      ok('T5: métricas recebidas via tv:update (cpu=55, temp=48)');
    } else fail('T5', JSON.stringify(state));
  } catch (e) { fail('T5', e.message); }

  // T6: Watchdog — após 4s sem heartbeat, tv:offline emitido
  console.log('\n[INFO] Aguardando watchdog de 4s (TV_OFFLINE_TIMEOUT_MS=4000)...');
  try {
    const payload = await waitEvent(socket, 'tv:offline', 7000);
    if (payload.id === 'tv-01') ok('T6: tv:offline recebido após timeout (id=tv-01)');
    else fail('T6', JSON.stringify(payload));
  } catch (e) { fail('T6', e.message); }

  // T7: GET /api/tvs mostra tv-01 offline após watchdog
  try {
    const tvs = await reqGet('/api/tvs');
    const tv01 = Array.isArray(tvs) && tvs.find(t => t.id === 'tv-01');
    if (tv01 && tv01.status === 'offline' && tv01.cpu === null) ok('T7: GET /api/tvs mostra tv-01 offline');
    else fail('T7', JSON.stringify(tvs));
  } catch (e) { fail('T7', e.message); }

  // T8: Novo cliente Socket.io recebe tv:snapshot com estado atual
  const socket2 = io('http://127.0.0.1:3000', { transports: ['websocket'] });
  try {
    const data = await waitEvent(socket2, 'tv:snapshot', 5000);
    if (Array.isArray(data) && data.length > 0) {
      ok('T8: novo cliente recebe tv:snapshot com ' + data.length + ' TV(s)');
    } else fail('T8: snapshot vazio para novo cliente', JSON.stringify(data));
  } catch (e) { fail('T8', e.message); }

  // Resultado
  console.log('\n=== RESULTADO ===');
  const total = passed + failed;
  const pct = Math.round(passed / total * 100);
  console.log('PASSOU: ' + passed + ' / FALHOU: ' + failed + ' / TOTAL: ' + total);
  console.log('Confiabilidade: ' + pct + '%');
  console.log(pct >= 95 ? 'STATUS: APROVADO (>= 95%)' : 'STATUS: REPROVADO (< 95%)');

  socket.disconnect();
  socket2.disconnect();
  publisher.end();
  cleanup();
  setTimeout(() => process.exit(pct < 95 ? 1 : 0), 500);
}

runTests().catch(e => {
  console.error('ERRO FATAL:', e.message);
  cleanup();
  process.exit(1);
});
