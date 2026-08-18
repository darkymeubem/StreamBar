export interface Source { type: 'iptv' | 'youtube' | 'file' | 'screen'; url: string }

export type SignageEvent =
  | { action: 'show_promo'; title: string; description: string; price?: string }
  | { action: 'clear' }
  | { action: 'ping' }

export interface TvInfo {
  id: string
  name: string
  online: boolean
  /** true = exibindo transmissão; false = tela de descanso */
  live: boolean
  lastSeen: number
}

export interface StreamState {
  status: 'idle' | 'starting' | 'streaming' | 'error'
  source?: Source
}

/** TV/painel → servidor */
export type ClientMessage =
  | { kind: 'register'; id: string; name: string } // TV se apresenta
  | { kind: 'heartbeat'; id: string }
  | { kind: 'clock:ping'; t0: number } // t0 = Date.now() da TV
  | { kind: 'panel:subscribe' } // painel quer receber state

/** servidor → TV/painel */
export type ServerMessage =
  | { kind: 'clock:pong'; t0: number; server: number } // server = Date.now() do servidor
  | { kind: 'tv:live'; live: boolean } // liga/desliga esta TV
  | { kind: 'signage'; event: SignageEvent }
  | { kind: 'state'; tvs: TvInfo[]; stream: StreamState }
