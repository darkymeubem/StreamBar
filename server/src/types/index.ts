// POST /api/source
export interface SourceRequest {
  type: "youtube" | "iptv";
  url: string;
}

// GET /api/status
export interface StatusResponse {
  isStreaming: boolean;
  currentType: "youtube" | "iptv" | null;
  currentUrl: string | null;
  currentTitle: string | null;
  currentThumbnail: string | null;
  startedAt: number | null;
}

export interface TVState {
  id: string;
  status: 'online' | 'offline';
  isStreaming: boolean;
  cpu: number | null;
  temperature: number | null;
  lastSeen: Date;
}

export interface MqttStatusPayload {
  status: 'online' | 'offline';
  isStreaming: boolean;
  timestamp: number;
}

export interface MqttMetricsPayload {
  cpu: number;
  temperature: number;
}

export interface MqttCommandPayload {
  action: 'stop' | 'start';
}
