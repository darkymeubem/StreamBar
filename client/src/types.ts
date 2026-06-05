export interface TVState {
  id: string;
  status: 'online' | 'offline';
  isStreaming: boolean;
  cpu: number | null;
  temperature: number | null;
  lastSeen: string;
}

export interface StreamStatus {
  isStreaming: boolean;
  currentType: 'youtube' | 'iptv' | null;
  currentUrl: string | null;
  uptimeSeconds: number;
}

export type SourceType = 'youtube' | 'iptv';
