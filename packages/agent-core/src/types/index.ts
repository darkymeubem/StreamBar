export interface Source {
  // 'file' entra oficialmente no protocolo compartilhado na Task 4 — union local até lá.
  type: 'iptv' | 'youtube' | 'file'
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
