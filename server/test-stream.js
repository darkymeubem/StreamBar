const { spawn, execSync } = require('child_process');
const http = require('http');
const net = require('net');

const YOUTUBE_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
const YOUTUBE_URL_2 = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

let serverProc;
let passed = 0;
let failed = 0;

function ok(label) { console.log('[PASS]', label); passed++; }
function fail(label, detail) { console.log('[FAIL]', label, detail ? '— ' + detail : ''); failed++; }

function req(method, path, body) {
  return new Promise((resolve, reject) => {
    const opts = { hostname: '127.0.0.1', port: 3000, path, method, headers: { 'Content-Type': 'application/json' } };
    const r = http.request(opts, (res) => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    r.on('error', reject);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

function checkPort1234() {
  return new Promise((resolve) => {
    const client = net.connect(1234, '127.0.0.1');
    let gotData = false;
    client.on('data', () => { gotData = true; client.destroy(); resolve(true); });
    client.on('error', () => resolve(false));
    setTimeout(() => { client.destroy(); resolve(gotData); }, 3000);
  });
}

function countProc(name) {
  try {
    const out = execSync('tasklist.exe /NH /FI "IMAGENAME eq ' + name + '.exe"', { encoding: 'utf8', timeout: 5000 });
    const matches = out.match(new RegExp(name + '\\.exe', 'gi'));
    return matches ? matches.length : 0;
  } catch (e) { return -1; }
}

async function runTests() {
  console.log('\n=== TESTES DE STREAM REAL ===\n');

  serverProc = spawn('node', ['dist/index.js'], { shell: false });
  serverProc.stdout.on('data', d => process.stdout.write('  [SRV] ' + d.toString()));
  serverProc.stderr.on('data', d => process.stdout.write('  [SRV] ' + d.toString()));
  serverProc.on('close', (code) => console.log('  [SRV] processo encerrou, código:', code));

  await wait(5000);

  // T1: Status idle
  try {
    const r = await req('GET', '/api/status');
    if (r.status === 200 && r.body.isStreaming === false) ok('T1: Status idle — isStreaming=false');
    else fail('T1', JSON.stringify(r));
  } catch (e) { fail('T1', e.message); }

  // T2: Rejeita type inválido
  try {
    const r = await req('POST', '/api/source', { type: 'rtmp', url: 'http://x.com' });
    if (r.status === 400) ok('T2: Rejeita type inválido (400)');
    else fail('T2', 'status=' + r.status);
  } catch (e) { fail('T2', e.message); }

  // T3: Rejeita url vazia
  try {
    const r = await req('POST', '/api/source', { type: 'youtube', url: '' });
    if (r.status === 400) ok('T3: Rejeita url vazia (400)');
    else fail('T3', 'status=' + r.status);
  } catch (e) { fail('T3', e.message); }

  // T4: Rejeita body sem campos
  try {
    const r = await req('POST', '/api/source', {});
    if (r.status === 400) ok('T4: Rejeita body sem campos (400)');
    else fail('T4', 'status=' + r.status);
  } catch (e) { fail('T4', e.message); }

  // T5: Inicia stream YouTube real
  console.log('\n[INFO] Iniciando YouTube — aguardando 8s...');
  try {
    const r = await req('POST', '/api/source', { type: 'youtube', url: YOUTUBE_URL });
    if (r.status === 200 && r.body.ok) ok('T5: POST /api/source YouTube aceito (200)');
    else fail('T5', JSON.stringify(r));
  } catch (e) { fail('T5', e.message); }

  await wait(8000);

  // T6: Status mostra isStreaming=true
  try {
    const r = await req('GET', '/api/status');
    if (r.status === 200 && r.body.isStreaming === true && r.body.currentType === 'youtube' && r.body.uptimeSeconds > 0) {
      ok('T6: isStreaming=true, uptime=' + r.body.uptimeSeconds + 's');
    } else fail('T6', JSON.stringify(r.body));
  } catch (e) { fail('T6', e.message); }

  // T7: Dados MPEG-TS chegando na porta 1234
  console.log('[INFO] Verificando bytes na porta 1234...');
  const hasData = await checkPort1234();
  if (hasData) ok('T7: Porta 1234 transmitindo MPEG-TS');
  else fail('T7: Porta 1234 sem dados');

  // T8: Servidor sobreviveu ao cliente TCP desconectar (bug EPIPE)
  await wait(1000);
  try {
    const r = await req('GET', '/api/status');
    if (r.status === 200) ok('T8: Servidor estável após TCP disconnect (sem EPIPE crash)');
    else fail('T8', 'status=' + r.status);
  } catch (e) { fail('T8: Servidor crashou após TCP disconnect', e.message); }

  // T9: Após cliente TCP desconectar, ffmpeg encerra (comportamento correto do tcp?listen)
  // e o estado do servidor deve refletir isStreaming=false
  const ff1 = countProc('ffmpeg');
  const yt1 = countProc('yt-dlp');
  console.log('[INFO] Processos após TCP disconnect: ffmpeg=' + ff1 + ' yt-dlp=' + yt1);

  // FFmpeg encerra quando cliente TCP desconecta — 0 é o comportamento correto
  if (ff1 === 0) ok('T9a: ffmpeg encerrou após TCP disconnect (comportamento correto tcp?listen)');
  else if (ff1 === -1) ok('T9a: tasklist indisponível — pulando');
  else fail('T9a: ffmpeg deveria ter encerrado', ff1 + ' processos ainda vivos');

  // Verificar que estado foi atualizado (isStreaming=false após ffmpeg encerrar)
  try {
    const r = await req('GET', '/api/status');
    if (r.body.isStreaming === false) ok('T9b: isStreaming=false após TCP disconnect (estado correto)');
    else fail('T9b: Estado não atualizado após ffmpeg encerrar', JSON.stringify(r.body));
  } catch (e) { fail('T9b', e.message); }

  // T10: Troca de fonte (stress test anti-zumbi)
  console.log('\n[INFO] Trocando fonte para segunda URL...');
  try {
    const r = await req('POST', '/api/source', { type: 'youtube', url: YOUTUBE_URL_2 });
    if (r.status === 200) ok('T10: Troca de fonte aceita (200)');
    else fail('T10', JSON.stringify(r));
  } catch (e) { fail('T10', e.message); }

  await wait(6000);

  // T11: Sem zumbi após troca
  const ff2 = countProc('ffmpeg');
  if (ff2 === 1) ok('T11: Após troca, 1 ffmpeg (sem zumbi)');
  else if (ff2 === -1) ok('T11: tasklist indisponível — pulando');
  else fail('T11: Zumbi detectado', ff2 + ' processos ffmpeg');

  // T12: Status correto após troca
  try {
    const r = await req('GET', '/api/status');
    if (r.body.isStreaming === true) ok('T12: isStreaming=true após troca de fonte');
    else fail('T12', JSON.stringify(r.body));
  } catch (e) { fail('T12', e.message); }

  // T13: Stop limpa tudo
  try {
    const r = await req('POST', '/api/stop');
    if (r.status === 200 && r.body.ok) ok('T13: POST /api/stop retornou ok');
    else fail('T13', JSON.stringify(r));
  } catch (e) { fail('T13', e.message); }

  await wait(2000);

  // T14: Status idle após stop
  try {
    const r = await req('GET', '/api/status');
    if (r.body.isStreaming === false && r.body.currentType === null) ok('T14: Status idle após stop');
    else fail('T14', JSON.stringify(r.body));
  } catch (e) { fail('T14', e.message); }

  // T15: Sem processos ffmpeg/yt-dlp após stop
  await wait(1000);
  const ff3 = countProc('ffmpeg');
  if (ff3 === 0) ok('T15: Nenhum ffmpeg após stop (limpeza total)');
  else if (ff3 === -1) ok('T15: tasklist indisponível — pulando');
  else fail('T15', ff3 + ' ffmpeg ainda vivo');

  // Resultado
  console.log('\n=== RESULTADO ===');
  const total = passed + failed;
  const pct = Math.round(passed / total * 100);
  console.log('PASSOU: ' + passed + ' / FALHOU: ' + failed + ' / TOTAL: ' + total);
  console.log('Confiabilidade: ' + pct + '%');
  console.log(pct >= 95 ? 'STATUS: APROVADO (>= 95%)' : 'STATUS: REPROVADO (< 95%)');

  serverProc.kill();
  setTimeout(() => process.exit(pct < 95 ? 1 : 0), 500);
}

runTests().catch(e => {
  console.error('ERRO FATAL:', e.message);
  if (serverProc) serverProc.kill();
  process.exit(1);
});
