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

const EVENT_LABELS: Record<string, { label: string; color: string; dot: string }> = {
  'stream:start': { label: 'Stream iniciado',  color: '#E52222', dot: '#E52222' },
  'stream:stop':  { label: 'Stream parado',    color: '#888',    dot: '#444'    },
  'tv:online':    { label: 'TV entrou online', color: '#4ADE80', dot: '#4ADE80' },
  'tv:offline':   { label: 'TV ficou offline', color: '#F59E0B', dot: '#F59E0B' },
};

export function Home({ tvs, status, events, onGoToBroadcast }: Props) {
  const online    = tvs.filter(t => t.status === 'online').length;
  const streaming = tvs.filter(t => t.isStreaming).length;
  const isLive    = status?.isStreaming ?? false;

  return (
    <div className="flex flex-col gap-6">
      {/* Live banner */}
      <div className={['card p-5 flex items-center justify-between gap-4', isLive ? 'border-[rgba(229,34,34,0.4)]' : ''].join(' ')}>
        <div className="flex items-center gap-4">
          {isLive ? (
            <span className="inline-flex items-center gap-2 bg-[rgba(229,34,34,0.15)] border border-[rgba(229,34,34,0.4)] text-[#E52222] text-xs font-semibold uppercase tracking-widest rounded-md px-3 py-1.5 animate-live_ring shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E52222] animate-dot_pulse" />
              Ao Vivo
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 bg-[#1A1A1A] border border-[#2A2A2A] text-[#555] text-xs font-semibold uppercase tracking-widest rounded-md px-3 py-1.5 shrink-0">
              Offline
            </span>
          )}
          <div className="flex flex-col min-w-0">
            {isLive && status?.currentUrl ? (
              <>
                <span className="text-sm font-semibold text-white truncate">{status.currentType === 'youtube' ? 'YouTube' : 'IPTV'}</span>
                <span className="text-xs text-[#555] font-mono truncate">{status.currentUrl}</span>
              </>
            ) : (
              <span className="text-sm text-[#555]">Nenhuma transmissão ativa</span>
            )}
          </div>
        </div>
        {!isLive && (
          <button className="btn-red shrink-0" style={{ width: 'auto', padding: '0.5rem 1.25rem', fontSize: '0.82rem' }} onClick={onGoToBroadcast}>
            Transmitir
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="stat-card">
          <span className="text-[11px] text-[#555] uppercase tracking-wider font-mono">TVs Total</span>
          <span className="text-2xl font-bold text-white">{tvs.length}</span>
        </div>
        <div className="stat-card">
          <span className="text-[11px] text-[#555] uppercase tracking-wider font-mono">Online</span>
          <span className="text-2xl font-bold" style={{ color: online > 0 ? '#4ADE80' : '#555' }}>{online}</span>
        </div>
        <div className="stat-card">
          <span className="text-[11px] text-[#555] uppercase tracking-wider font-mono">Ao Vivo</span>
          <span className="text-2xl font-bold" style={{ color: streaming > 0 ? '#E52222' : '#555' }}>{streaming}</span>
        </div>
        <div className="stat-card">
          <span className="text-[11px] text-[#555] uppercase tracking-wider font-mono">Uptime</span>
          <span className="text-2xl font-bold text-white">
            {isLive && status ? `${Math.floor(status.uptimeSeconds / 60)}m` : '—'}
          </span>
        </div>
      </div>

      {/* Recent events */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#555]">Eventos Recentes</h3>
        {events.length === 0 ? (
          <p className="text-sm text-[#3A3A3A] font-mono">Nenhum evento registrado ainda.</p>
        ) : (
          <div className="flex flex-col divide-y divide-[#1A1A1A]">
            {events.slice(0, 10).map((e, i) => {
              const meta = EVENT_LABELS[e.event] ?? { label: e.event, color: '#888', dot: '#444' };
              return (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: meta.dot }} />
                  <span className="text-sm flex-1 truncate" style={{ color: meta.color }}>{meta.label}</span>
                  {e.tv_id && <span className="text-xs font-mono text-[#444] shrink-0">{e.tv_id}</span>}
                  <span className="text-xs text-[#3A3A3A] font-mono shrink-0">{timeAgo(e.occurred_at)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
