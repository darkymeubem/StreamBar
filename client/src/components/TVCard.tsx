import { useState } from 'react';
import type { TVState } from '../types';
import { apiFetch } from '../lib/api';

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="h-[3px] rounded-full bg-surface-2 overflow-hidden">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  );
}

function metricColor(v: number, warn: number, crit: number) {
  if (v >= crit) return '#DC2626';
  if (v >= warn) return '#D97706';
  return '#16A34A';
}

export function TVCard({ tv }: { tv: TVState }) {
  const online    = tv.status === 'online';
  const streaming = tv.isStreaming && online;
  const [loading, setLoading] = useState<'stop' | 'start' | null>(null);
  const [cmdError, setCmdError] = useState<string | null>(null);

  async function sendCommand(action: 'stop' | 'start') {
    setLoading(action);
    setCmdError(null);
    try {
      const res = await apiFetch(`/api/tv/${tv.id}/${action}`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        setCmdError(body.error ?? `Erro ${res.status}`);
      }
    } catch {
      setCmdError('Sem resposta do servidor');
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className={['card p-4 flex flex-col gap-4 transition-all duration-400', !online ? 'opacity-50' : ''].join(' ')}
         style={streaming ? { borderColor: 'rgba(219,39,119,0.4)', boxShadow: '0 2px 12px rgba(219,39,119,0.08)' } : undefined}>

      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-sans font-bold text-sm text-text uppercase tracking-wide">{tv.id}</span>
        <div className="flex items-center gap-1.5">
          <span className={['w-1.5 h-1.5 rounded-full', online ? 'bg-green animate-dot_pulse' : 'bg-[#D0C8E8]'].join(' ')} />
          <span className={`text-[11px] font-mono font-medium ${online ? 'text-green' : 'text-muted'}`}>
            {online ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>

      {/* Live badge */}
      {streaming ? (
        <span className="inline-flex items-center gap-1.5 self-start
                         bg-pink-dim border border-[rgba(219,39,119,0.3)]
                         text-pink text-[11px] font-semibold uppercase tracking-widest
                         rounded-md px-2.5 py-1 animate-live_ring">
          <span className="w-1.5 h-1.5 rounded-full bg-pink animate-dot_pulse" />
          Ao Vivo
        </span>
      ) : (
        <span className="text-[11px] text-[#C4BAD8] font-mono uppercase tracking-wider">Sem sinal</span>
      )}

      {/* Controle individual */}
      {online && (
        <div className="pt-1">
          {streaming ? (
            <button
              onClick={() => sendCommand('stop')}
              disabled={loading !== null}
              className="w-full py-1.5 rounded-lg text-[11px] font-semibold border transition-all
                         border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.06)] text-[#DC2626]
                         hover:bg-[rgba(220,38,38,0.15)] disabled:opacity-40 disabled:cursor-not-allowed">
              {loading === 'stop' ? '…' : '■ Parar'}
            </button>
          ) : (
            <button
              onClick={() => sendCommand('start')}
              disabled={loading !== null}
              className="w-full py-1.5 rounded-lg text-[11px] font-semibold border transition-all
                         border-[rgba(22,163,74,0.3)] bg-[rgba(22,163,74,0.06)] text-[#16A34A]
                         hover:bg-[rgba(22,163,74,0.15)] disabled:opacity-40 disabled:cursor-not-allowed">
              {loading === 'start' ? '…' : '▶ Ligar'}
            </button>
          )}
          {cmdError && (
            <p className="text-[10px] text-[#DC2626] font-mono mt-1">{cmdError}</p>
          )}
        </div>
      )}

      {/* Metrics */}
      <div className="flex flex-col gap-3 pt-3 border-t border-border">
        {[
          { label: 'CPU',  val: tv.cpu,         max: 100, warn: 70, crit: 85 },
          { label: 'Temp', val: tv.temperature, max: 90,  warn: 60, crit: 75 },
        ].map(row => (
          <div key={row.label} className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-muted font-mono uppercase tracking-wider">{row.label}</span>
              {row.val !== null
                ? <span className="font-mono font-semibold" style={{ color: metricColor(row.val, row.warn, row.crit) }}>
                    {row.label === 'CPU' ? `${row.val}%` : `${row.val}°C`}
                  </span>
                : <span className="text-[#D0C8E8] font-mono">—</span>}
            </div>
            {row.val !== null && <Bar value={row.val} max={row.max} color={metricColor(row.val, row.warn, row.crit)} />}
          </div>
        ))}
      </div>
    </div>
  );
}
