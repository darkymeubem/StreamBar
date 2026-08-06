import fs from 'node:fs'
import path from 'node:path'
import type { WebSocket } from 'ws'
import type { TvInfo, ServerMessage } from '@streambar/shared'

const OFFLINE_TIMEOUT_MS = 15_000
const WS_OPEN = 1

interface Entry {
  info: TvInfo
  ws: WebSocket | null
}

/**
 * Registro em memória das TVs conectadas, com persistência best-effort de
 * nomes em disco (sobrevive a restart do servidor mesmo antes da TV
 * reconectar). `setInterval(sweep, ...)` fica FORA da classe (no wiring do
 * server) para a classe permanecer testável sem timers reais.
 */
export class TvStore {
  private readonly tvs = new Map<string, Entry>()

  constructor(private readonly snapshotPath: string) {
    // Carrega nomes salvos — hoje só serve de fonte para futura pré-população
    // de TVs conhecidas; nada além de "não travar se o arquivo não existir".
    this.loadNames()
  }

  private loadNames(): Record<string, string> {
    try {
      const raw = fs.readFileSync(this.snapshotPath, 'utf-8')
      return JSON.parse(raw) as Record<string, string>
    } catch {
      return {}
    }
  }

  private saveNames(): void {
    try {
      const names: Record<string, string> = {}
      for (const [id, entry] of this.tvs) names[id] = entry.info.name
      fs.writeFileSync(this.snapshotPath, JSON.stringify(names, null, 2))
    } catch {
      // Persistência é best-effort — não deve derrubar o registro da TV
    }
  }

  register(id: string, name: string, ws: WebSocket): void {
    this.tvs.set(id, {
      info: { id, name, online: true, live: true, lastSeen: Date.now() },
      ws,
    })
    this.saveNames()
  }

  heartbeat(id: string): void {
    const entry = this.tvs.get(id)
    if (!entry) return
    entry.info.lastSeen = Date.now()
    entry.info.online = true
  }

  list(): TvInfo[] {
    return [...this.tvs.values()].map((e) => e.info)
  }

  /** Envia `tv:live` pelo socket da TV. Retorna false se a TV está offline. */
  setLive(id: string, live: boolean): boolean {
    const entry = this.tvs.get(id)
    if (!entry || !entry.info.online || !entry.ws || entry.ws.readyState !== WS_OPEN) {
      return false
    }
    entry.info.live = live
    const msg: ServerMessage = { kind: 'tv:live', live }
    entry.ws.send(JSON.stringify(msg))
    return true
  }

  /** Marca offline qualquer TV sem heartbeat há mais de 15s. */
  sweep(nowMs: number): void {
    for (const entry of this.tvs.values()) {
      if (nowMs - entry.info.lastSeen > OFFLINE_TIMEOUT_MS) {
        entry.info.online = false
      }
    }
  }
}

/** Singleton usado pelo resto da aplicação. */
export const tvStore = new TvStore(path.join(process.cwd(), 'data', 'tvs.json'))
