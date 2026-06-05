import type { TVState } from '../types';

interface Props {
  tv: TVState;
}

function MetricBar({ value, max, colorFn }: { value: number; max: number; colorFn: (v: number) => string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="h-1 bg-border rounded-full overflow-hidden">
      <div
        className="h-full rounded-full transition-all duration-500"
        style={{ width: `${pct}%`, backgroundColor: colorFn(value) }}
      />
    </div>
  );
}

function cpuColor(v: number) {
  if (v >= 85) return '#EF4444';
  if (v >= 70) return '#F59E0B';
  return '#22C55E';
}

function tempColor(v: number) {
  if (v >= 75) return '#EF4444';
  if (v >= 60) return '#F59E0B';
  return '#22C55E';
}

export function TVCard({ tv }: Props) {
  const isOnline = tv.status === 'online';
  const isStreaming = tv.isStreaming && isOnline;

  return (
    <div
      className={[
        'card p-4 flex flex-col gap-3 transition-all duration-500 select-none',
        isOnline ? '' : 'opacity-50',
        isStreaming ? 'animate-glow' : '',
      ].join(' ')}
      style={isStreaming ? { borderColor: 'rgba(34,197,94,0.5)' } : undefined}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-display text-sm font-bold text-[#E2E8F0] uppercase tracking-widest">
          {tv.id}
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className={[
              'inline-block w-2 h-2 rounded-full',
              isOnline ? 'bg-green animate-pulse_dot' : 'bg-red',
            ].join(' ')}
          />
          <span
            className={`text-[10px] font-mono uppercase ${isOnline ? 'text-green' : 'text-red'}`}
          >
            {tv.status}
          </span>
        </div>
      </div>

      {/* Streaming badge */}
      <div>
        {isStreaming ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-green/10 text-green border border-green/30 rounded px-2 py-0.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-green animate-pulse_dot" />
            AO VIVO
          </span>
        ) : (
          <span className="text-[10px] font-mono text-[#3A4556] uppercase tracking-wider">
            Sem sinal
          </span>
        )}
      </div>

      {/* Metrics */}
      <div className="flex flex-col gap-2">
        {tv.cpu !== null ? (
          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center">
              <span className="text-[10px] text-[#64748B] uppercase tracking-wider">CPU</span>
              <span
                className="text-[11px] font-mono font-medium"
                style={{ color: cpuColor(tv.cpu) }}
              >
                {tv.cpu}%
              </span>
            </div>
            <MetricBar value={tv.cpu} max={100} colorFn={cpuColor} />
          </div>
        ) : (
          <div className="flex justify-between">
            <span className="text-[10px] text-[#3A4556] uppercase tracking-wider">CPU</span>
            <span className="text-[10px] text-[#3A4556]">—</span>
          </div>
        )}

        {tv.temperature !== null ? (
          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center">
              <span className="text-[10px] text-[#64748B] uppercase tracking-wider">TEMP</span>
              <span
                className="text-[11px] font-mono font-medium"
                style={{ color: tempColor(tv.temperature) }}
              >
                {tv.temperature}°C
              </span>
            </div>
            <MetricBar value={tv.temperature} max={90} colorFn={tempColor} />
          </div>
        ) : (
          <div className="flex justify-between">
            <span className="text-[10px] text-[#3A4556] uppercase tracking-wider">TEMP</span>
            <span className="text-[10px] text-[#3A4556]">—</span>
          </div>
        )}
      </div>
    </div>
  );
}
