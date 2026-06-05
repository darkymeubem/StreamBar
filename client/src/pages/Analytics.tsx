import type { MetricRow, EventRow } from '../hooks/useAnalytics';

interface Props { metrics: MetricRow[]; events: EventRow[]; loading: boolean; }

function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60)   return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  return `${Math.floor(diff / 3600)}h`;
}

function metricColor(v: number, warn: number, crit: number) {
  if (v >= crit) return '#F87171';
  if (v >= warn) return '#F59E0B';
  return '#4ADE80';
}

const EVENT_META: Record<string, { label: string; color: string }> = {
  'stream:start': { label: 'Stream iniciado',  color: '#A78BFA' },
  'stream:stop':  { label: 'Stream parado',    color: '#5A4D78' },
  'tv:online':    { label: 'TV online',        color: '#4ADE80' },
  'tv:offline':   { label: 'TV offline',       color: '#F59E0B' },
};

export function Analytics({ metrics, events, loading }: Props) {
  if (loading) return <p className="text-sm text-[#3A2F5A] font-mono">Carregando dados…</p>;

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
    <div className="flex flex-col gap-6">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'TVs',       value: tvList.length,                                    color: '#F0EEFF'  },
          { label: 'CPU média', value: avgCpu  != null ? `${avgCpu}%`   : '—',           color: avgCpu  != null ? metricColor(avgCpu,  70, 85) : '#3A2F5A' },
          { label: 'Temp média',value: avgTemp != null ? `${avgTemp}°C` : '—',           color: avgTemp != null ? metricColor(avgTemp, 60, 75) : '#3A2F5A' },
          { label: 'Leituras',  value: metrics.length,                                   color: '#A78BFA'  },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <span className="text-[11px] text-[#5A4D78] font-mono uppercase tracking-wider">{s.label}</span>
            <span className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</span>
          </div>
        ))}
      </div>

      {/* Per-TV */}
      {tvList.length > 0 && (
        <div className="card p-5 flex flex-col gap-4">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-[#5A4D78]">Métricas por TV</h3>
          <div className="flex flex-col divide-y divide-[#140F22]">
            {tvList.map(tv => (
              <div key={tv.tv_id} className="flex items-center gap-4 py-3">
                <span className="font-mono text-sm text-white w-20 shrink-0 uppercase">{tv.tv_id}</span>
                <div className="flex-1 flex flex-col gap-1.5">
                  {[
                    { label: 'CPU',  val: tv.cpu,         max: 100, warn: 70, crit: 85  },
                    { label: 'Temp', val: tv.temperature, max: 90,  warn: 60, crit: 75  },
                  ].map(row => (
                    <div key={row.label} className="flex items-center gap-2">
                      <span className="text-[10px] text-[#5A4D78] w-8 shrink-0 font-mono">{row.label}</span>
                      <div className="flex-1 h-[3px] rounded-full bg-[#1A1530] overflow-hidden">
                        <div className="h-full rounded-full" style={{
                          width: `${row.val != null ? Math.min(100, (row.val / row.max) * 100) : 0}%`,
                          backgroundColor: row.val != null ? metricColor(row.val, row.warn, row.crit) : '#2A2040',
                        }} />
                      </div>
                      <span className="font-mono text-[11px] w-12 text-right shrink-0" style={{ color: row.val != null ? metricColor(row.val, row.warn, row.crit) : '#2A2040' }}>
                        {row.val != null ? (row.label === 'CPU' ? `${row.val}%` : `${row.val}°C`) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
                <span className="text-[10px] text-[#2A2040] font-mono shrink-0">{timeAgo(tv.recorded_at)} atrás</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Events */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#5A4D78]">Histórico de Eventos</h3>
        {events.length === 0 ? (
          <p className="text-sm text-[#2A2040] font-mono">Nenhum evento registrado.</p>
        ) : (
          <div className="flex flex-col divide-y divide-[#140F22]">
            {events.map((e, i) => {
              const meta = EVENT_META[e.event] ?? { label: e.event, color: '#7B7098' };
              return (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                  <span className="text-sm flex-1" style={{ color: meta.color }}>{meta.label}</span>
                  {e.tv_id && <span className="text-xs font-mono text-[#3A2F5A] shrink-0">{e.tv_id}</span>}
                  {e.payload && typeof e.payload['url'] === 'string' && (
                    <span className="hidden sm:block text-[10px] font-mono text-[#2A2040] truncate max-w-[160px]">
                      {e.payload['url']}
                    </span>
                  )}
                  <span className="text-xs text-[#2A2040] font-mono shrink-0">{timeAgo(e.occurred_at)} atrás</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
