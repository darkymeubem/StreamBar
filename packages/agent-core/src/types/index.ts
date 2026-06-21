export interface Source {
  type: 'iptv' | 'youtube'
  url: string
}

export type SignageEvent =
  | { action: 'show_promo'; title: string; description: string; price?: string }
  | { action: 'clear' }
  | { action: 'ping' }

export interface ServerStatus {
  status: 'idle' | 'starting' | 'streaming' | 'error'
  connectedTVs: number
  source?: Source
}
