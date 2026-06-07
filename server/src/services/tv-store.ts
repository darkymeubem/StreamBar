import fs from 'fs';
import path from 'path';
import { TVState } from '../types/index';
import { telemetryBus } from './bus';
import { insertEvent } from './db';

const TIMEOUT_MS  = Number(process.env.TV_OFFLINE_TIMEOUT_MS ?? '15000');
const DATA_DIR    = path.join(__dirname, '..', '..', 'data');
const STORE_FILE  = path.join(DATA_DIR, 'tv-store.json');
const PERSIST_DEBOUNCE_MS = 2000;

const store  = new Map<string, TVState>();
const timers = new Map<string, NodeJS.Timeout>();
let persistTimer: NodeJS.Timeout | null = null;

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

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const ids = Array.from(store.keys()).map(id => ({ id }));
      fs.writeFileSync(STORE_FILE, JSON.stringify(ids));
    } catch (err) {
      console.warn(`[TVStore] falha ao persistir: ${err}`);
    }
  }, PERSIST_DEBOUNCE_MS);
}

function loadPersistedStore(): void {
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const tvs = JSON.parse(raw) as Array<{ id: string }>;
    for (const { id } of tvs) {
      store.set(id, {
        id,
        status: 'offline', // será atualizado no próximo heartbeat
        isStreaming: false,
        cpu: null,
        temperature: null,
        lastSeen: new Date(),
      });
    }
    console.log(`[TVStore] ${tvs.length} TV(s) carregadas do disco`);
  } catch {
    // arquivo não existe ainda — primeira execução
  }
}

// Carrega no startup
loadPersistedStore();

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
  schedulePersist();
  return updated;
}

export function getAll(): TVState[] {
  return Array.from(store.values());
}
