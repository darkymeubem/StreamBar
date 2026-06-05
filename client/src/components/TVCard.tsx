import type { TVState } from '../types';

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="h-[3px] rounded-full bg-[#1E1830] overflow-hidden">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  );
}

function metricColor(v: number, warn: number, crit: number) {
  if (v >= crit) return '#F87171';
  if (v >= warn) return '#F59E0B';
  return '#4ADE80';
}

export function TVCard({ tv }: { tv: TVState }) {
  const online    = tv.status === 'online';
  const streaming = tv.isStreaming && online;

  return (
    <div className={['card p-4 flex flex-col gap-4 transition-all duration-400', !online ? 'opacity-40' : ''].join(' ')}
         style={streaming ? { borderColor: 'rgba(236,72,153,0.35)' } : undefined}>

      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-sans font-semibold text-sm text-white uppercase tracking-wide">{tv.id}</span>
        <div className="flex items-center gap-1.5">
          <span className={['w-1.5 h-1.5 rounded-full', online ? 'bg-green animate-dot_pulse' : 'bg-[#3A2F5A]'].join(' ')} />
          <span className={`text-[11px] font-mono ${online ? 'text-green' : 'text-[#5A4D78]'}`}>
            {online ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>

      {/* Live badge */}
      {streaming ? (
        <span className="inline-flex items-center gap-1.5 self-start
                         bg-pink-dim border border-[rgba(236,72,153,0.35)]
                         text-pink text-[11px] font-sans font-semibold uppercase tracking-widest
                         rounded-md px-2.5 py-1 animate-live_ring">
          <span className="w-1.5 h-1.5 rounded-full bg-pink animate-dot_pulse" />
          Ao Vivo
        </span>
      ) : (
        <span className="text-[11px] text-[#3A2F5A] font-mono uppercase tracking-wider">Sem sinal</span>
      )}

      {/* Metrics */}
      <div className="flex flex-col gap-3 pt-3 border-t border-[#1A1530]">
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#5A4D78] font-mono uppercase tracking-wider">CPU</span>
            {tv.cpu !== null
              ? <span className="font-mono font-medium" style={{ color: metricColor(tv.cpu, 70, 85) }}>{tv.cpu}%</span>
              : <span className="text-[#2A2040] font-mono">—</span>}
          </div>
          {tv.cpu !== null && <Bar value={tv.cpu} max={100} color={metricColor(tv.cpu, 70, 85)} />}
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#5A4D78] font-mono uppercase tracking-wider">Temp</span>
            {tv.temperature !== null
              ? <span className="font-mono font-medium" style={{ color: metricColor(tv.temperature, 60, 75) }}>{tv.temperature}°C</span>
              : <span className="text-[#2A2040] font-mono">—</span>}
          </div>
          {tv.temperature !== null && <Bar value={tv.temperature} max={90} color={metricColor(tv.temperature, 60, 75)} />}
        </div>
      </div>
    </div>
  );
}
