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
  currentTitle: string | null;
  currentThumbnail: string | null;
  uptimeSeconds: number;
}

export type SourceType = 'youtube' | 'iptv';

export interface Channel {
  id: number;
  name: string;
  type: SourceType;
  url: string;
  created_at: string;
}

export interface SearchResult {
  title: string;
  url: string;
  duration: string;
  uploader: string;
}
