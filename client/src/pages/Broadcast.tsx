import { useState } from 'react';
import type { StreamStatus, SourceType } from '../types';

interface Props { status: StreamStatus | null; onRefresh: () => void; }

function formatUptime(s: number): string {
  if (s < 60)  return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60)  return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function Broadcast({ status, onRefresh }: Props) {
  const [sourceType, setSourceType] = useState<SourceType>('youtube');
  const [url, setUrl]   = useState('');
  const [loading, setLoading] = useState(false);
  const isLive = status?.isStreaming ?? false;

  async function handleStart() {
    if (!url.trim()) return;
    setLoading(true);
    try {
      await fetch('/api/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: sourceType, url: url.trim() }),
      });
      setUrl('');
      setTimeout(onRefresh, 600);
    } finally { setLoading(false); }
  }

  async function handleStop() {
    setLoading(true);
    try {
      await fetch('/api/stop', { method: 'POST' });
      setTimeout(onRefresh, 600);
    } finally { setLoading(false); }
  }

  return (
    <div className="flex flex-col gap-5 max-w-xl">
      {/* Status atual */}
      <div className={['card p-5 flex flex-col gap-3', isLive ? 'border-[rgba(229,34,34,0.4)]' : ''].join(' ')}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-[#555]">Transmissão Atual</h3>
          {isLive && (
            <span className="inline-flex items-center gap-1.5 text-[#E52222] text-xs font-semibold uppercase tracking-widest animate-live_ring">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E52222] animate-dot_pulse" />
              Ao Vivo
            </span>
          )}
        </div>

        {isLive ? (
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-[#555]">Uptime</span>
              <span className="font-mono text-white">{formatUptime(status?.uptimeSeconds ?? 0)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-[#555]">Tipo</span>
              <span className="font-mono text-white">{status?.currentType === 'youtube' ? 'YouTube' : 'IPTV'}</span>
            </div>
            {status?.currentUrl && (
              <div className="flex flex-col gap-1 pt-1">
                <span className="text-xs text-[#555]">URL</span>
                <span className="text-xs font-mono text-[#666] break-all">{status.currentUrl}</span>
              </div>
            )}
            <div className="pt-2">
              <button className="btn-ghost" onClick={handleStop} disabled={loading}>
                {loading ? 'Parando…' : 'Parar Transmissão'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[#444]">Nenhuma transmissão ativa.</p>
        )}
      </div>

      {/* Nova transmissão */}
      <div className="card p-5 flex flex-col gap-5">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#555]">Nova Transmissão</h3>

        {/* Source type */}
        <div className="flex flex-col gap-2">
          <label className="text-xs text-[#555] font-mono uppercase tracking-wider">Fonte</label>
          <div className="flex gap-2">
            {(['youtube', 'iptv'] as SourceType[]).map(t => (
              <button
                key={t}
                onClick={() => setSourceType(t)}
                className={[
                  'flex-1 py-2 rounded-lg text-sm font-semibold border transition-all duration-150',
                  sourceType === t
                    ? 'bg-[rgba(229,34,34,0.12)] border-[rgba(229,34,34,0.5)] text-[#E52222]'
                    : 'bg-transparent border-[#2A2A2A] text-[#555] hover:border-[#3A3A3A] hover:text-[#888]',
                ].join(' ')}
              >
                {t === 'youtube' ? 'YouTube' : 'IPTV'}
              </button>
            ))}
          </div>
        </div>

        {/* URL */}
        <div className="flex flex-col gap-2">
          <label className="text-xs text-[#555] font-mono uppercase tracking-wider">
            {sourceType === 'youtube' ? 'URL do YouTube' : 'URL do stream'}
          </label>
          <input
            className="input-field"
            placeholder={sourceType === 'youtube' ? 'https://youtube.com/watch?v=...' : 'http://stream.exemplo.com/live'}
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && url.trim()) handleStart(); }}
            spellCheck={false}
          />
        </div>

        <button className="btn-red" onClick={handleStart} disabled={!url.trim() || loading}>
          {loading ? 'Iniciando…' : 'Iniciar Transmissão'}
        </button>

        <p className="text-[11px] text-[#333] font-mono">Saída: tcp://0.0.0.0:1234</p>
      </div>
    </div>
  );
}
