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
  const mins  = Math.floor(secs / 60);
  const hours = Math.floor(secs / 3600);
  const days  = Math.floor(secs / 86400);
  const months = Math.floor(days / 30);
  const years  = Math.floor(days / 365);

  if (years  > 0) return `${years}a ${Math.floor((days % 365) / 30)}m`;
  if (months > 0) return `${months}m ${days % 30}d`;
  if (days   > 0) return `${days}d ${hours % 24}h`;
  if (hours  > 0) return `${hours}h ${(mins % 60).toString().padStart(2, '0')}m`;
  if (mins   > 0) return `${mins}m ${(secs % 60).toString().padStart(2, '0')}s`;
  return `${secs}s`;
}
