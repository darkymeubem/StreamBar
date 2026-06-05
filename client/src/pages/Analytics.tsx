import type { MetricRow, EventRow } from '../hooks/useAnalytics';

interface Props { metrics: MetricRow[]; events: EventRow[]; loading: boolean; }

function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60)   return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  return `${Math.floor(diff / 3600)}h`;
}

function metricColor(v: number, warn: number, crit: number) {
  if (v >= crit) return '#DC2626';
  if (v >= warn) return '#D97706';
  return '#16A34A';
}

const EVENT_META: Record<string, { label: string; color: string }> = {
  'stream:start': { label: 'Stream iniciado',  color: '#7C3AED' },
  'stream:stop':  { label: 'Stream parado',    color: '#7B6FA0' },
  'tv:online':    { label: 'TV online',        color: '#16A34A' },
  'tv:offline':   { label: 'TV offline',       color: '#D97706' },
};

export function Analytics({ metrics, events, loading }: Props) {
  if (loading) return <p className="text-sm text-muted font-mono">Carregando dados…</p>;

  const latestByTv = new Map<string, MetricRow>();
  for (const m of metrics) {
    if (!latestByTv.has(m.tv_id)) latestByTv.set(m.tv_id, m);
  }
  const tvList  = Array.from(latestByTv.values());
  const cpuVals = tvList.map(t => t.cpu).filter(v => v != null);
  const tmpVals = tvList.map(t => t.temperature).filter(v => v != null);
  const avgCpu  = cpuVals.length ? Math.round(cpuVals.reduce((a, b) => a + b, 0) / cpuVals.length) : null;
  const avgTemp = tmpVals.length ? Math.round(tmpVals.reduce((a, b) => a + b, 0) / tmpVals.length) : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'TVs',        value: tvList.length,                           color: '#1A1020'  },
          { label: 'CPU média',  value: avgCpu  != null ? `${avgCpu}%`   : '—', color: avgCpu  != null ? metricColor(avgCpu,  70, 85) : '#B8AED4' },
          { label: 'Temp média', value: avgTemp != null ? `${avgTemp}°C` : '—', color: avgTemp != null ? metricColor(avgTemp, 60, 75) : '#B8AED4' },
          { label: 'Leituras',   value: metrics.length,                          color: '#7C3AED'  },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <span className="text-[11px] text-muted font-mono uppercase tracking-wider">{s.label}</span>
            <span className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</span>
          </div>
        ))}
      </div>

      {/* Per-TV */}
      {tvList.length > 0 && (
        <div className="card p-5 flex flex-col gap-4">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Métricas por TV</h3>
          <div className="flex flex-col divide-y divide-border">
            {tvList.map(tv => (
              <div key={tv.tv_id} className="flex items-center gap-4 py-3">
                <span className="font-mono font-semibold text-sm text-text w-20 shrink-0 uppercase">{tv.tv_id}</span>
                <div className="flex-1 flex flex-col gap-1.5">
                  {[
                    { label: 'CPU',  val: tv.cpu,         max: 100, warn: 70, crit: 85 },
                    { label: 'Temp', val: tv.temperature, max: 90,  warn: 60, crit: 75 },
                  ].map(row => (
                    <div key={row.label} className="flex items-center gap-2">
                      <span className="text-[10px] text-muted w-8 shrink-0 font-mono">{row.label}</span>
                      <div className="flex-1 h-[3px] rounded-full bg-surface-2 overflow-hidden">
                        <div className="h-full rounded-full" style={{
                          width: `${row.val != null ? Math.min(100, (row.val / row.max) * 100) : 0}%`,
                          backgroundColor: row.val != null ? metricColor(row.val, row.warn, row.crit) : '#E0D9F5',
                        }} />
                      </div>
                      <span className="font-mono text-[11px] font-semibold w-12 text-right shrink-0"
                            style={{ color: row.val != null ? metricColor(row.val, row.warn, row.crit) : '#B8AED4' }}>
                        {row.val != null ? (row.label === 'CPU' ? `${row.val}%` : `${row.val}°C`) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
                <span className="text-[10px] text-[#C4BAD8] font-mono shrink-0">{timeAgo(tv.recorded_at)} atrás</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Events */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Histórico de Eventos</h3>
        {events.length === 0 ? (
          <p className="text-sm text-[#C4BAD8] font-mono">Nenhum evento registrado.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {events.map((e, i) => {
              const meta = EVENT_META[e.event] ?? { label: e.event, color: '#7B6FA0' };
              return (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                  <span className="text-sm font-medium flex-1" style={{ color: meta.color }}>{meta.label}</span>
                  {e.tv_id && <span className="text-xs font-mono text-muted shrink-0">{e.tv_id}</span>}
                  {e.payload && typeof e.payload['url'] === 'string' && (
                    <span className="hidden sm:block text-[10px] font-mono text-[#C4BAD8] truncate max-w-[160px]">
                      {e.payload['url']}
                    </span>
                  )}
                  <span className="text-xs text-[#C4BAD8] font-mono shrink-0">{timeAgo(e.occurred_at)} atrás</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
