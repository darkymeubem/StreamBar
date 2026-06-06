import { useEffect, useState } from 'react';

export function useUptime(startedAt: number | null): string {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const interval = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, [startedAt]);

  if (!startedAt) return '—';

  const secs  = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const h     = Math.floor(secs / 3600);
  const m     = Math.floor((secs % 3600) / 60);
  const s     = secs % 60;

  if (h > 0) return `${h}h ${m.toString().padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${s.toString().padStart(2, '0')}s`;
  return `${s}s`;
}
