// Compatibilidade Chrome (chrome.*) e Firefox (browser.*)
const api = typeof browser !== 'undefined' ? browser : chrome;

const DEFAULT_SERVER = 'http://localhost:3000';

const elYoutube  = document.getElementById('youtube-section');
const elNotYT    = document.getElementById('not-youtube');
const elTitle    = document.getElementById('video-title');
const elUrl      = document.getElementById('video-url');
const elBtn      = document.getElementById('btn-transmit');
const elStatus   = document.getElementById('status');
const elServer   = document.getElementById('server-url');

function extractVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) return u.searchParams.get('v');
    if (u.hostname === 'youtu.be') return u.pathname.slice(1);
  } catch {}
  return null;
}

function showStatus(msg, type) {
  elStatus.textContent = msg;
  elStatus.className = `status ${type}`;
  elStatus.style.display = 'block';
  if (type === 'success') {
    setTimeout(() => { elStatus.style.display = 'none'; }, 3000);
  }
}

// Carrega URL salva
api.storage.local.get(['serverUrl'], (data) => {
  elServer.value = data.serverUrl || DEFAULT_SERVER;
});

// Salva ao digitar
elServer.addEventListener('input', () => {
  api.storage.local.set({ serverUrl: elServer.value.trim() });
});

// Detecta aba atual
api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (!tab?.url) { elNotYT.style.display = 'block'; return; }

  const videoId = extractVideoId(tab.url);
  if (!videoId) { elNotYT.style.display = 'block'; return; }

  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const title = tab.title?.replace(' - YouTube', '').trim() || videoUrl;

  elTitle.textContent = title;
  elUrl.textContent   = videoUrl;
  elYoutube.style.display = 'flex';

  elBtn.addEventListener('click', async () => {
    const server = (elServer.value.trim() || DEFAULT_SERVER).replace(/\/$/, '');
    elBtn.disabled = true;
    elBtn.textContent = 'Transmitindo…';
    elStatus.style.display = 'none';

    try {
      const res = await fetch(`${server}/api/source`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'youtube', url: videoUrl }),
      });

      if (res.ok) {
        showStatus('✓ Transmitindo nas TVs!', 'success');
        elBtn.textContent = '✓ Ao Vivo';
      } else {
        const err = await res.json().catch(() => ({}));
        showStatus(`Erro: ${err.error || res.statusText}`, 'error');
        elBtn.disabled = false;
        elBtn.textContent = '▶  Transmitir nas TVs';
      }
    } catch {
      showStatus('Servidor inacessível. Verifique a URL.', 'error');
      elBtn.disabled = false;
      elBtn.textContent = '▶  Transmitir nas TVs';
    }
  });
});
