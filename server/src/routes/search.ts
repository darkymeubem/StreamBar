import { Router, Request, Response } from 'express';
import { spawn } from 'child_process';

const router = Router();

// GET /api/search?q=lofi+music&limit=8
router.get('/', async (req: Request, res: Response): Promise<void> => {
  const q     = typeof req.query['q']     === 'string' ? req.query['q'].trim()   : '';
  const limit = typeof req.query['limit'] === 'string' ? Math.min(Number(req.query['limit']), 20) : 8;

  if (!q) { res.status(400).json({ error: 'q é obrigatório' }); return; }

  const args = [
    '--js-runtimes', 'node',
    '--no-download',
    '--print', '%(title)s|||%(webpage_url)s|||%(duration_string)s|||%(uploader)s',
    '--flat-playlist',
    `ytsearch${limit}:${q}`,
  ];

  const ytdlp = spawn('yt-dlp', args);
  let stdout = '';
  let stderr = '';

  ytdlp.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
  ytdlp.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });

  ytdlp.on('close', (code) => {
    if (code !== 0) {
      res.status(500).json({ error: 'yt-dlp falhou', detail: stderr.slice(0, 300) });
      return;
    }
    const results = stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(line => {
        const [title, url, duration, uploader] = line.split('|||');
        return { title: title ?? '', url: url ?? '', duration: duration ?? '', uploader: uploader ?? '' };
      })
      .filter(r => r.url.startsWith('http'));

    res.json(results);
  });

  ytdlp.on('error', (err) => {
    res.status(500).json({ error: 'yt-dlp não encontrado', detail: err.message });
  });
});

export default router;
