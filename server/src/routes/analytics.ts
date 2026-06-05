import { Router, Request, Response } from 'express';
import { db } from '../services/db';

const router = Router();

// GET /api/analytics/metrics?tvId=tv-01&limit=60
router.get('/metrics', async (req: Request, res: Response): Promise<void> => {
  if (!db) { res.json([]); return; }
  const tvId  = typeof req.query['tvId']  === 'string' ? req.query['tvId']  : undefined;
  const limit = typeof req.query['limit'] === 'string' ? Math.min(Number(req.query['limit']), 500) : 60;

  let query = db.from('tv_metrics').select('tv_id,cpu,temperature,recorded_at').order('recorded_at', { ascending: false }).limit(limit);
  if (tvId) query = query.eq('tv_id', tvId);

  const { data, error } = await query;
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data ?? []);
});

// GET /api/analytics/events?limit=50
router.get('/events', async (_req: Request, res: Response): Promise<void> => {
  if (!db) { res.json([]); return; }
  const { data, error } = await db
    .from('tv_events')
    .select('tv_id,event,payload,occurred_at')
    .order('occurred_at', { ascending: false })
    .limit(50);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data ?? []);
});

export default router;
