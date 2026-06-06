import { Router, Request, Response } from 'express';
import { getAll } from '../services/tv-store';
import { mqttService } from '../services/mqtt';

const router = Router();

function ts(): string { return new Date().toISOString(); }

const VALID_ID = /^[a-zA-Z0-9_-]{1,32}$/;

function validateId(id: string, res: Response): boolean {
  if (!VALID_ID.test(id)) {
    res.status(400).json({ error: 'ID inválido — use apenas letras, números, _ e - (máx 32 chars)' });
    return false;
  }
  return true;
}

router.post('/:id/stop', (req: Request, res: Response): void => {
  const id = String(req.params['id'] ?? '');
  if (!validateId(id, res)) return;
  const tv = getAll().find(t => t.id === id);
  if (!tv) {
    res.status(404).json({ error: 'TV não encontrada' });
    return;
  }
  if (tv.status === 'offline') {
    res.status(409).json({ error: 'TV offline' });
    return;
  }
  mqttService.publish(`tv/${id}/command`, { action: 'stop' });
  console.log(`[${ts()}] [TVRoute] stop → ${id}`);
  res.json({ ok: true });
});

router.post('/:id/start', (req: Request, res: Response): void => {
  const id = String(req.params['id'] ?? '');
  if (!validateId(id, res)) return;
  const tv = getAll().find(t => t.id === id);
  if (!tv) {
    res.status(404).json({ error: 'TV não encontrada' });
    return;
  }
  if (tv.status === 'offline') {
    res.status(409).json({ error: 'TV offline' });
    return;
  }
  mqttService.publish(`tv/${id}/command`, { action: 'start' });
  console.log(`[${ts()}] [TVRoute] start → ${id}`);
  res.json({ ok: true });
});

export default router;
