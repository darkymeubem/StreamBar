import { TVState } from '../types/index';
import { telemetryBus } from './bus';
import { insertEvent } from './db';

const TIMEOUT_MS = Number(process.env.TV_OFFLINE_TIMEOUT_MS ?? '15000');

const store = new Map<string, TVState>();
const timers = new Map<string, NodeJS.Timeout>();

function defaultState(id: string): TVState {
  return {
    id,
    status: 'online',
    isStreaming: false,
    cpu: null,
    temperature: null,
    lastSeen: new Date(),
  };
}

export function upsert(
  id: string,
  partial: Partial<Omit<TVState, 'id' | 'lastSeen'>>
): TVState {
  const existing = store.get(id) ?? defaultState(id);
  const updated: TVState = { ...existing, ...partial, lastSeen: new Date() };
  store.set(id, updated);

  const existingTimer = timers.get(id);
  if (existingTimer) clearTimeout(existingTimer);

  const timer = setTimeout(() => {
    const current = store.get(id);
    if (!current) return;
    const offline: TVState = { ...current, status: 'offline', cpu: null, temperature: null };
    store.set(id, offline);
    timers.delete(id);
    telemetryBus.emit('tv:offline', { id });
    void insertEvent(id, 'tv:offline');
    console.log(`[${new Date().toISOString()}] [TVStore] ${id} offline (timeout ${TIMEOUT_MS}ms)`);
  }, TIMEOUT_MS);

  timers.set(id, timer);
  return updated;
}

export function getAll(): TVState[] {
  return Array.from(store.values());
}
