import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_KEY;

if (!url || !key) {
  console.warn('[DB] SUPABASE_URL ou SUPABASE_KEY não definidas — persistência desativada');
}

export const db = url && key ? createClient(url, key) : null;

export async function insertMetric(tvId: string, cpu: number, temperature: number): Promise<void> {
  if (!db) return;
  const { error } = await db.from('tv_metrics').insert({ tv_id: tvId, cpu, temperature });
  if (error) console.error(`[DB] insertMetric: ${error.message}`);
}

export async function insertEvent(tvId: string | null, event: string, payload?: object): Promise<void> {
  if (!db) return;
  const { error } = await db.from('tv_events').insert({ tv_id: tvId, event, payload: payload ?? null });
  if (error) console.error(`[DB] insertEvent: ${error.message}`);
}
