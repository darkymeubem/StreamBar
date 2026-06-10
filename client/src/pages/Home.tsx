import { useState } from 'react';
import type { TVState, StreamStatus } from '../types';
import type { EventRow } from '../hooks/useAnalytics';
import { useUptime } from '../hooks/useUptime';

interface Props {
  tvs: TVState[];
  status: StreamStatus | null;
  events: EventRow[];
  onGoToBroadcast: () => void;
  onRefresh: () => void;
}

function timeAgo(iso: string): string {
  const diff   = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  const mins   = Math.floor(diff / 60);
  const hours  = Math.floor(diff / 3600);
  const days   = Math.floor(diff / 86400);
  const months = Math.floor(days / 30);
  const years  = Math.floor(days / 365);
  if (years  > 0) return `${years}a atrás`;
  if (months > 0) return `${months}m atrás`;
  if (days   > 0) return `${days}d atrás`;
  if (hours  > 0) return `${hours}h atrás`;
  if (mins   > 0) return `${mins}min atrás`;
  return `${diff}s atrás`;
}

const EVENT_META: Record<string, { label: string; color: string; bg: string }> = {
  'stream:start': { label: 'Stream iniciado',  color: '#7C3AED', bg: 'rgba(124,58,237,0.08)' },
  'stream:stop':  { label: 'Stream parado',    color: '#7B6FA0', bg: 'transparent'            },
  'tv:online':    { label: 'TV entrou online', color: '#16A34A', bg: 'rgba(22,163,74,0.08)'   },
  'tv:offline':   { label: 'TV ficou offline', color: '#D97706', bg: 'rgba(217,119,6,0.08)'   },
};

export function Home({ tvs, status, events, onGoToBroadcast, onRefresh }: Props) {
  const [stopping, setStopping] = useState(false);
  const online    = tvs.filter(t => t.status === 'online').length;
  const streaming = tvs.filter(t => t.isStreaming).length;
  const isLive    = status?.isStreaming ?? false;
  const uptime    = useUptime(status?.startedAt ?? null);

  async function handleStop() {
    setStopping(true);
    try {
      await fetch('/api/stop', { method: 'POST' });
      setTimeout(onRefresh, 600);
    } finally { setStopping(false); }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Live banner */}
      <div className={['card p-4 flex items-center gap-4', isLive ? 'border-[rgba(219,39,119,0.35)]' : ''].join(' ')}
           style={isLive ? { boxShadow: '0 2px 16px rgba(219,39,119,0.07)' } : undefined}>

        {/* Thumbnail */}
        {isLive && status?.currentThumbnail && (
          <div className="shrink-0 rounded-lg overflow-hidden bg-black" style={{ width: 120, height: 68 }}>
            <img src={status.currentThumbnail} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        {/* Info */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          {isLive ? (
            <>
              <span className="inline-flex items-center gap-1.5 self-start
                               bg-pink-dim border border-[rgba(219,39,119,0.3)] text-pink
                               text-[10px] font-bold uppercase tracking-widest rounded-md px-2 py-0.5
                               animate-live_ring">
                <span className="w-1 h-1 rounded-full bg-pink animate-dot_pulse" />
                Ao Vivo
              </span>
              <p className="text-sm font-bold text-text leading-snug truncate">
                {status?.currentTitle ?? (status?.currentType === 'youtube' ? 'YouTube' : 'IPTV')}
              </p>
              <p className="text-[11px] text-muted font-mono truncate">{status?.currentUrl}</p>
            </>
          ) : (
            <p className="text-sm text-muted">Nenhuma transmissão ativa</p>
          )}
        </div>

        {isLive ? (
          <button onClick={handleStop} disabled={stopping}
            className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all"
            style={{ borderColor: 'rgba(219,39,119,0.4)', color: '#DB2777', background: 'rgba(219,39,119,0.06)' }}>
            {stopping ? 'Parando…' : '■ Parar'}
          </button>
        ) : (
          <button className="btn-purple shrink-0"
            style={{ width: 'auto', padding: '0.5rem 1.25rem', fontSize: '0.82rem' }}
            onClick={onGoToBroadcast}>
            Transmitir
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'TVs Total', value: tvs.length,  color: '#1A1020' },
          { label: 'Online',    value: online,       color: online > 0    ? '#16A34A' : '#B8AED4' },
          { label: 'Ao Vivo',   value: streaming,    color: streaming > 0 ? '#DB2777' : '#B8AED4' },
          { label: 'Uptime',    value: isLive ? uptime : '—',  color: '#7C3AED' },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <span className="text-[11px] text-muted uppercase tracking-wider font-mono">{s.label}</span>
            <span className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</span>
          </div>
        ))}
      </div>

      {/* Recent events */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Eventos Recentes</h3>
        {events.length === 0 ? (
          <p className="text-sm text-[#C4BAD8] font-mono">Nenhum evento registrado ainda.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {events.slice(0, 10).map((e, i) => {
              const meta = EVENT_META[e.event] ?? { label: e.event, color: '#7B6FA0', bg: 'transparent' };
              return (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                  <span className="text-sm flex-1 font-medium truncate" style={{ color: meta.color }}>{meta.label}</span>
                  {e.tv_id && <span className="text-xs font-mono text-muted shrink-0">{e.tv_id}</span>}
                  <span className="text-xs text-[#C4BAD8] font-mono shrink-0">{timeAgo(e.occurred_at)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
