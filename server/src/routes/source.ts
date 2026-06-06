import { Router, Request, Response } from 'express';
import { ffmpegService } from '../services/ffmpeg';
import { insertEvent } from '../services/db';
import { SourceRequest } from '../types/index';
import { getAll } from '../services/tv-store';
import { mqttService } from '../services/mqtt';

const router = Router();

// POST /source → POST /api/source
router.post('/source', (req: Request, res: Response): void => {
  try {
    const body: unknown = req.body;

    if (
      typeof body !== 'object' ||
      body === null ||
      !('type' in body) ||
      !('url' in body)
    ) {
      res.status(400).json({ error: "Body deve conter 'type' e 'url'" });
      return;
    }

    const { type, url } = body as Record<string, unknown>;

    if (type !== 'youtube' && type !== 'iptv') {
      res.status(400).json({ error: "type deve ser 'youtube' ou 'iptv'" });
      return;
    }

    if (typeof url !== 'string' || url.trim() === '') {
      res.status(400).json({ error: "url deve ser uma string não vazia" });
      return;
    }

    const source: SourceRequest = { type, url };

    if (source.type === 'youtube') {
      ffmpegService.startYouTube(source.url);
    } else {
      ffmpegService.startIPTV(source.url);
    }

    // Notifica todas as TVs para reconectar ao novo stream
    for (const tv of getAll()) {
      mqttService.publish(`tv/${tv.id}/command`, { action: 'start' });
    }

    void insertEvent(null, 'stream:start', { type: source.type, url: source.url });
    res.status(200).json({ ok: true, type: source.type, url: source.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${new Date().toISOString()}] [SourceRoute] [ERRO] -> ${message}`);
    res.status(500).json({ error: message });
  }
});

// POST /stop → POST /api/stop
router.post('/stop', (_req: Request, res: Response): void => {
  try {
    ffmpegService.stopStream();
    void insertEvent(null, 'stream:stop');
    res.status(200).json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${new Date().toISOString()}] [SourceRoute] [ERRO] -> ${message}`);
    res.status(500).json({ error: message });
  }
});

// GET /status → GET /api/status
router.get('/status', (_req: Request, res: Response): void => {
  try {
    const status = ffmpegService.getStatus();
    res.status(200).json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${new Date().toISOString()}] [SourceRoute] [ERRO] -> ${message}`);
    res.status(500).json({ error: message });
  }
});

export default router;
