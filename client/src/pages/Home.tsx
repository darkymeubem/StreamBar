import type { TVState, StreamStatus } from '../types';
import type { EventRow } from '../hooks/useAnalytics';

interface Props {
  tvs: TVState[];
  status: StreamStatus | null;
  events: EventRow[];
  onGoToBroadcast: () => void;
}

function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60)   return `${diff}s atrás`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min atrás`;
  return `${Math.floor(diff / 3600)}h atrás`;
}

const EVENT_META: Record<string, { label: string; color: string; bg: string }> = {
  'stream:start': { label: 'Stream iniciado',  color: '#7C3AED', bg: 'rgba(124,58,237,0.08)' },
  'stream:stop':  { label: 'Stream parado',    color: '#7B6FA0', bg: 'transparent'            },
  'tv:online':    { label: 'TV entrou online', color: '#16A34A', bg: 'rgba(22,163,74,0.08)'   },
  'tv:offline':   { label: 'TV ficou offline', color: '#D97706', bg: 'rgba(217,119,6,0.08)'   },
};

export function Home({ tvs, status, events, onGoToBroadcast }: Props) {
  const online    = tvs.filter(t => t.status === 'online').length;
  const streaming = tvs.filter(t => t.isStreaming).length;
  const isLive    = status?.isStreaming ?? false;

  return (
    <div className="flex flex-col gap-5">
      {/* Live banner */}
      <div className={['card p-5 flex items-center justify-between gap-4',
        isLive ? 'border-[rgba(219,39,119,0.35)]' : ''].join(' ')}
        style={isLive ? { boxShadow: '0 2px 16px rgba(219,39,119,0.07)' } : undefined}>
        <div className="flex items-center gap-4 min-w-0">
          {isLive ? (
            <span className="inline-flex items-center gap-2 bg-pink-dim border border-[rgba(219,39,119,0.3)]
                             text-pink text-xs font-bold uppercase tracking-widest rounded-lg px-3 py-1.5
                             animate-live_ring shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-pink animate-dot_pulse" />
              Ao Vivo
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 bg-surface-2 border border-border
                             text-muted text-xs font-semibold uppercase tracking-widest rounded-lg px-3 py-1.5 shrink-0">
              Offline
            </span>
          )}
          <div className="flex flex-col min-w-0">
            {isLive && status?.currentUrl ? (
              <>
                <span className="text-sm font-bold text-text">{status.currentType === 'youtube' ? 'YouTube' : 'IPTV'}</span>
                <span className="text-xs text-muted font-mono truncate">{status.currentUrl}</span>
              </>
            ) : (
              <span className="text-sm text-muted">Nenhuma transmissão ativa</span>
            )}
          </div>
        </div>
        {!isLive && (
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
          { label: 'Uptime',    value: isLive && status ? `${Math.floor(status.uptimeSeconds / 60)}m` : '—', color: '#7C3AED' },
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
