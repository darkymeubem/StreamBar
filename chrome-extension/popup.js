const DEFAULT_SERVER = 'http://localhost:3000';

const elYoutube  = document.getElementById('youtube-section');
const elNotYT    = document.getElementById('not-youtube');
const elTitle    = document.getElementById('video-title');
const elUrl      = document.getElementById('video-url');
const elBtn      = document.getElementById('btn-transmit');
const elStatus   = document.getElementById('status');
const elServer   = document.getElementById('server-url');

// Extrai o video ID da URL do YouTube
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
  if (type === 'success') {
    setTimeout(() => { elStatus.className = 'status'; }, 3000);
  }
}

// Carrega URL do servidor salva
chrome.storage.local.get(['serverUrl'], (data) => {
  elServer.value = data.serverUrl || DEFAULT_SERVER;
});

// Salva URL ao digitar
elServer.addEventListener('input', () => {
  chrome.storage.local.set({ serverUrl: elServer.value.trim() });
});

// Detecta a aba atual
chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
  const tab = tabs[0];
  if (!tab?.url) { elNotYT.style.display = 'block'; return; }

  const videoId = extractVideoId(tab.url);

  if (!videoId) {
    elNotYT.style.display = 'block';
    return;
  }

  // Monta URL canônica
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const title = tab.title?.replace(' - YouTube', '').trim() || videoUrl;

  elTitle.textContent = title;
  elUrl.textContent   = videoUrl;
  elYoutube.style.display = 'flex';

  elBtn.addEventListener('click', async () => {
    const server = (elServer.value.trim() || DEFAULT_SERVER).replace(/\/$/, '');
    elBtn.disabled = true;
    elBtn.textContent = 'Transmitindo…';
    elStatus.className = 'status';

    try {
      const res = await fetch(`${server}/api/source`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'youtube', url: videoUrl }),
      });

      if (res.ok) {
        showStatus('✓ Transmitindo nas TVs!', 'success');
        elBtn.textContent = '✓ Transmitindo';
      } else {
        const err = await res.json().catch(() => ({}));
        showStatus(`Erro: ${err.error || res.statusText}`, 'error');
        elBtn.disabled = false;
        elBtn.textContent = '▶ Transmitir nas TVs';
      }
    } catch (e) {
      showStatus(`Servidor inacessível. Verifique a URL.`, 'error');
      elBtn.disabled = false;
      elBtn.textContent = '▶ Transmitir nas TVs';
    }
  });
});
