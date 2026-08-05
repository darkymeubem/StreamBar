import type { Source } from '@streambar/shared'

export * from '@streambar/shared'

export interface ServerStatus {
  status: 'idle' | 'starting' | 'streaming' | 'error'
  connectedTVs: number
  source?: Source
}
