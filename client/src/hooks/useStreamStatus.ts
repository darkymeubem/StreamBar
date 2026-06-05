import { useEffect, useState, useCallback } from 'react';
import type { StreamStatus } from '../types';

export function useStreamStatus() {
  const [status, setStatus] = useState<StreamStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (res.ok) setStatus(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, [refresh]);

  return { status, refresh };
}
