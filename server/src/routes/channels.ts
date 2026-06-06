import { Router, Request, Response } from 'express';
import { db } from '../services/db';

const router = Router();

// GET /api/channels
router.get('/', async (_req: Request, res: Response): Promise<void> => {
  if (!db) { res.json([]); return; }
  const { data, error } = await db
    .from('channels')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data ?? []);
});

// POST /api/channels  { name, type, url }
router.post('/', async (req: Request, res: Response): Promise<void> => {
  if (!db) { res.status(503).json({ error: 'DB não configurado' }); return; }
  const { name, type, url } = req.body as Record<string, unknown>;
  if (!name || !type || !url) {
    res.status(400).json({ error: 'name, type e url são obrigatórios' }); return;
  }
  if (type !== 'youtube' && type !== 'iptv') {
    res.status(400).json({ error: "type deve ser 'youtube' ou 'iptv'" }); return;
  }
  const { data, error } = await db
    .from('channels')
    .insert({ name, type, url })
    .select()
    .single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.status(201).json(data);
});

// DELETE /api/channels/:id
router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  if (!db) { res.status(503).json({ error: 'DB não configurado' }); return; }
  const { error } = await db
    .from('channels')
    .delete()
    .eq('id', req.params['id']);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ ok: true });
});

export default router;
