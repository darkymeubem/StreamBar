import { useState } from 'react';
import type { StreamStatus, SourceType } from '../types';

interface Props {
  status: StreamStatus | null;
  onRefresh: () => void;
}

function formatUptime(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function truncateUrl(url: string, max = 32): string {
  if (url.length <= max) return url;
  return url.slice(0, max) + '…';
}

export function StreamControl({ status, onRefresh }: Props) {
  const [sourceType, setSourceType] = useState<SourceType>('youtube');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);

  const isStreaming = status?.isStreaming ?? false;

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
      setTimeout(onRefresh, 500);
    } finally {
      setLoading(false);
    }
  }

  async function handleStop() {
    setLoading(true);
    try {
      await fetch('/api/stop', { method: 'POST' });
      setTimeout(onRefresh, 500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside className="card p-5 flex flex-col gap-5 w-full lg:w-64 xl:w-72 shrink-0">
      {/* Title */}
      <div>
        <h2 className="font-display text-xs font-bold uppercase tracking-[0.2em] text-[#64748B]">
          Controle de Stream
        </h2>
      </div>

      {/* Current status */}
      <div className="flex flex-col gap-2 pb-4 border-b border-border">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block w-2 h-2 rounded-full shrink-0 ${
              isStreaming ? 'bg-green animate-pulse_dot' : 'bg-[#3A4556]'
            }`}
          />
          <span className={`text-xs font-mono ${isStreaming ? 'text-green' : 'text-[#64748B]'}`}>
            {isStreaming ? 'Transmitindo' : 'Inativo'}
          </span>
        </div>

        {isStreaming && status?.uptimeSeconds !== undefined && (
          <div className="flex justify-between items-center">
            <span className="text-[10px] text-[#64748B] uppercase tracking-wider">Uptime</span>
            <span className="text-[11px] font-mono text-[#94A3B8]">
              {formatUptime(status.uptimeSeconds)}
            </span>
          </div>
        )}

        {isStreaming && status?.currentType && (
          <div className="flex justify-between items-center gap-2">
            <span className="text-[10px] text-[#64748B] uppercase tracking-wider shrink-0">Fonte</span>
            <span className="text-[10px] font-mono text-[#94A3B8] truncate text-right">
              {status.currentType === 'youtube' ? 'YouTube' : 'IPTV'}
            </span>
          </div>
        )}

        {isStreaming && status?.currentUrl && (
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-[#64748B] uppercase tracking-wider">URL</span>
            <span className="text-[10px] font-mono text-[#3A4556] break-all leading-relaxed">
              {truncateUrl(status.currentUrl)}
            </span>
          </div>
        )}
      </div>

      {/* Source type selector */}
      <div className="flex flex-col gap-2">
        <label className="text-[10px] font-mono text-[#64748B] uppercase tracking-wider">
          Tipo de fonte
        </label>
        <div className="flex gap-1">
          <button
            className={`type-btn ${sourceType === 'youtube' ? 'type-btn-active' : 'type-btn-inactive'}`}
            onClick={() => setSourceType('youtube')}
          >
            YouTube
          </button>
          <button
            className={`type-btn ${sourceType === 'iptv' ? 'type-btn-active' : 'type-btn-inactive'}`}
            onClick={() => setSourceType('iptv')}
          >
            IPTV
          </button>
        </div>
      </div>

      {/* URL Input */}
      <div className="flex flex-col gap-2">
        <label className="text-[10px] font-mono text-[#64748B] uppercase tracking-wider">
          {sourceType === 'youtube' ? 'URL do YouTube' : 'URL do stream'}
        </label>
        <input
          className="input-field"
          placeholder={sourceType === 'youtube' ? 'youtube.com/watch?v=...' : 'http://...'}
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && url.trim()) handleStart(); }}
          spellCheck={false}
        />
      </div>

      {/* Buttons */}
      <div className="flex flex-col gap-2">
        <button
          className="btn-primary"
          onClick={handleStart}
          disabled={!url.trim() || loading}
        >
          {loading && !isStreaming ? 'Iniciando...' : 'Iniciar Stream'}
        </button>
        <button
          className="btn-danger"
          onClick={handleStop}
          disabled={!isStreaming || loading}
        >
          {loading && isStreaming ? 'Parando...' : 'Parar Stream'}
        </button>
      </div>

      {/* TCP info */}
      <div className="flex flex-col gap-1 pt-2 border-t border-border">
        <span className="text-[10px] text-[#64748B] uppercase tracking-wider">Saída TCP</span>
        <span className="text-[10px] font-mono text-[#3A4556]">tcp://0.0.0.0:1234</span>
      </div>
    </aside>
  );
}
