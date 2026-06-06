import { useState, useEffect } from 'react';
import type { StreamStatus, SourceType } from '../types';

interface Props {
  status: StreamStatus | null;
  onRefresh: () => void;
  pendingUrl?: string | null;
  pendingType?: SourceType;
  onPendingConsumed?: () => void;
}

function formatUptime(s: number): string {
  if (s < 60)  return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60)  return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function Broadcast({ status, onRefresh, pendingUrl, pendingType, onPendingConsumed }: Props) {
  const [sourceType, setSourceType] = useState<SourceType>('youtube');
  const [url, setUrl]     = useState('');
  const [loading, setLoading] = useState(false);
  const isLive = status?.isStreaming ?? false;

  // Preenche campos quando vem de Canais
  useEffect(() => {
    if (pendingUrl) {
      setUrl(pendingUrl);
      if (pendingType) setSourceType(pendingType);
      onPendingConsumed?.();
    }
  }, [pendingUrl, pendingType, onPendingConsumed]);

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
      <div className={['card p-5 flex flex-col gap-3', isLive ? 'border-[rgba(219,39,119,0.35)]' : ''].join(' ')}
           style={isLive ? { boxShadow: '0 2px 16px rgba(219,39,119,0.07)' } : undefined}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Transmissão Atual</h3>
          {isLive && (
            <span className="inline-flex items-center gap-1.5 text-pink text-xs font-bold uppercase tracking-widest animate-live_ring">
              <span className="w-1.5 h-1.5 rounded-full bg-pink animate-dot_pulse" />
              Ao Vivo
            </span>
          )}
        </div>
        {isLive ? (
          <div className="flex flex-col gap-2.5">
            {/* Thumbnail + título */}
            {status?.currentThumbnail && (
              <div className="relative rounded-lg overflow-hidden" style={{ aspectRatio: '16/9' }}>
                <img src={status.currentThumbnail} alt="" className="w-full h-full object-cover" />
                {status.currentTitle && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex items-end p-2">
                    <p className="text-white text-xs font-semibold leading-snug">{status.currentTitle}</p>
                  </div>
                )}
              </div>
            )}
            {[
              { label: 'Uptime', value: formatUptime(status?.uptimeSeconds ?? 0) },
              { label: 'Tipo',   value: status?.currentType === 'youtube' ? 'YouTube' : 'IPTV' },
            ].map(r => (
              <div key={r.label} className="flex justify-between text-sm">
                <span className="text-muted">{r.label}</span>
                <span className="font-mono font-semibold text-text">{r.value}</span>
              </div>
            ))}
            {status?.currentUrl && (
              <div className="flex flex-col gap-1 pt-1">
                <span className="text-xs text-muted">URL</span>
                <span className="text-xs font-mono text-[#9E8FC4] break-all">{status.currentUrl}</span>
              </div>
            )}
            <div className="pt-1">
              <button className="btn-ghost" onClick={handleStop} disabled={loading}>
                {loading ? 'Parando…' : 'Parar Transmissão'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Nenhuma transmissão ativa.</p>
        )}
      </div>

      {/* Nova transmissão */}
      <div className="card p-5 flex flex-col gap-5">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Nova Transmissão</h3>

        <div className="flex flex-col gap-2">
          <label className="text-xs text-muted font-mono uppercase tracking-wider">Fonte</label>
          <div className="flex gap-2">
            {(['youtube', 'iptv'] as SourceType[]).map(t => (
              <button key={t} onClick={() => setSourceType(t)}
                className={['flex-1 py-2 rounded-lg text-sm font-semibold border transition-all duration-150',
                  sourceType === t
                    ? 'bg-purple-dim border-[rgba(124,58,237,0.4)] text-purple'
                    : 'bg-transparent border-border text-muted hover:border-purple hover:text-purple',
                ].join(' ')}>
                {t === 'youtube' ? 'YouTube' : 'IPTV'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs text-muted font-mono uppercase tracking-wider">
            {sourceType === 'youtube' ? 'URL do YouTube' : 'URL do stream'}
          </label>
          <input className="input-field"
            placeholder={sourceType === 'youtube' ? 'https://youtube.com/watch?v=...' : 'http://stream.exemplo.com/live'}
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && url.trim()) handleStart(); }}
            spellCheck={false} />
        </div>

        <button className="btn-purple" onClick={handleStart} disabled={!url.trim() || loading}>
          {loading ? 'Iniciando…' : 'Iniciar Transmissão'}
        </button>

        <p className="text-[11px] text-[#C4BAD8] font-mono">Saída: tcp://0.0.0.0:1234</p>
      </div>
    </div>
  );
}
