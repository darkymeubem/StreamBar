import { useEffect, useState, useCallback } from 'react';

export interface MetricRow {
  tv_id: string;
  cpu: number;
  temperature: number;
  recorded_at: string;
}

export interface EventRow {
  tv_id: string | null;
  event: string;
  payload: Record<string, unknown> | null;
  occurred_at: string;
}

export function useAnalytics() {
  const [metrics, setMetrics]   = useState<MetricRow[]>([]);
  const [events, setEvents]     = useState<EventRow[]>([]);
  const [loading, setLoading]   = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [mRes, eRes] = await Promise.all([
        fetch('/api/analytics/metrics?limit=200'),
        fetch('/api/analytics/events?limit=50'),
      ]);
      if (mRes.ok) setMetrics(await mRes.json());
      if (eRes.ok) setEvents(await eRes.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [refresh]);

  return { metrics, events, loading, refresh };
}
