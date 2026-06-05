import type { MetricRow, EventRow } from '../hooks/useAnalytics';

interface Props { metrics: MetricRow[]; events: EventRow[]; loading: boolean; }

function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60)   return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  return `${Math.floor(diff / 3600)}h`;
}

function metricColor(v: number, warn: number, crit: number) {
  if (v >= crit) return '#E52222';
  if (v >= warn) return '#F59E0B';
  return '#4ADE80';
}

const EVENT_LABELS: Record<string, { label: string; color: string }> = {
  'stream:start': { label: 'Stream iniciado',  color: '#E52222' },
  'stream:stop':  { label: 'Stream parado',    color: '#555'    },
  'tv:online':    { label: 'TV online',        color: '#4ADE80' },
  'tv:offline':   { label: 'TV offline',       color: '#F59E0B' },
};

export function Analytics({ metrics, events, loading }: Props) {
  if (loading) {
    return <p className="text-sm text-[#444] font-mono">Carregando dados…</p>;
  }

  // Aggregate: latest reading per TV
  const latestByTv = new Map<string, MetricRow>();
  for (const m of metrics) {
    if (!latestByTv.has(m.tv_id)) latestByTv.set(m.tv_id, m);
  }
  const tvList = Array.from(latestByTv.values());

  // Averages
  const cpuVals  = tvList.map(t => t.cpu).filter(v => v != null);
  const tempVals = tvList.map(t => t.temperature).filter(v => v != null);
  const avgCpu   = cpuVals.length  ? Math.round(cpuVals.reduce((a, b) => a + b, 0)  / cpuVals.length)  : null;
  const avgTemp  = tempVals.length ? Math.round(tempVals.reduce((a, b) => a + b, 0) / tempVals.length) : null;

  return (
    <div className="flex flex-col gap-6">
      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="stat-card">
          <span className="text-[11px] text-[#555] font-mono uppercase tracking-wider">TVs monitoradas</span>
          <span className="text-2xl font-bold text-white">{tvList.length}</span>
        </div>
        <div className="stat-card">
          <span className="text-[11px] text-[#555] font-mono uppercase tracking-wider">CPU média</span>
          <span className="text-2xl font-bold" style={{ color: avgCpu != null ? metricColor(avgCpu, 70, 85) : '#333' }}>
            {avgCpu != null ? `${avgCpu}%` : '—'}
          </span>
        </div>
        <div className="stat-card">
          <span className="text-[11px] text-[#555] font-mono uppercase tracking-wider">Temp média</span>
          <span className="text-2xl font-bold" style={{ color: avgTemp != null ? metricColor(avgTemp, 60, 75) : '#333' }}>
            {avgTemp != null ? `${avgTemp}°C` : '—'}
          </span>
        </div>
        <div className="stat-card">
          <span className="text-[11px] text-[#555] font-mono uppercase tracking-wider">Leituras</span>
          <span className="text-2xl font-bold text-white">{metrics.length}</span>
        </div>
      </div>

      {/* Per-TV metrics */}
      {tvList.length > 0 && (
        <div className="card p-5 flex flex-col gap-4">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-[#555]">Métricas por TV</h3>
          <div className="flex flex-col divide-y divide-[#1A1A1A]">
            {tvList.map(tv => (
              <div key={tv.tv_id} className="flex items-center gap-4 py-3">
                <span className="font-mono text-sm text-white w-20 shrink-0 uppercase">{tv.tv_id}</span>

                <div className="flex-1 flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#555] w-8 shrink-0">CPU</span>
                    <div className="flex-1 h-[3px] rounded-full bg-[#1A1A1A] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${tv.cpu ?? 0}%`, backgroundColor: metricColor(tv.cpu, 70, 85) }} />
                    </div>
                    <span className="font-mono text-[11px] w-10 text-right" style={{ color: metricColor(tv.cpu, 70, 85) }}>
                      {tv.cpu != null ? `${tv.cpu}%` : '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#555] w-8 shrink-0">Temp</span>
                    <div className="flex-1 h-[3px] rounded-full bg-[#1A1A1A] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${((tv.temperature ?? 0) / 90) * 100}%`, backgroundColor: metricColor(tv.temperature, 60, 75) }} />
                    </div>
                    <span className="font-mono text-[11px] w-10 text-right" style={{ color: metricColor(tv.temperature, 60, 75) }}>
                      {tv.temperature != null ? `${tv.temperature}°C` : '—'}
                    </span>
                  </div>
                </div>

                <span className="text-[10px] text-[#333] font-mono shrink-0">{timeAgo(tv.recorded_at)} atrás</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Events timeline */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#555]">Histórico de Eventos</h3>
        {events.length === 0 ? (
          <p className="text-sm text-[#3A3A3A] font-mono">Nenhum evento registrado.</p>
        ) : (
          <div className="flex flex-col divide-y divide-[#1A1A1A]">
            {events.map((e, i) => {
              const meta = EVENT_LABELS[e.event] ?? { label: e.event, color: '#888' };
              return (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                  <span className="text-sm flex-1" style={{ color: meta.color }}>{meta.label}</span>
                  {e.tv_id && <span className="text-xs font-mono text-[#444] shrink-0">{e.tv_id}</span>}
                  {e.payload && typeof e.payload['url'] === 'string' && (
                    <span className="hidden sm:block text-[10px] font-mono text-[#333] truncate max-w-[160px]">
                      {e.payload['url']}
                    </span>
                  )}
                  <span className="text-xs text-[#333] font-mono shrink-0">{timeAgo(e.occurred_at)} atrás</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
