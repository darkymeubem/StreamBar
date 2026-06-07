import { useState, useEffect, useCallback } from 'react';
import type { Channel, SearchResult, SourceType } from '../types';
import { apiFetch } from '../lib/api';

function ytThumb(url: string): string | null {
  try {
    const u = new URL(url);
    const id = u.hostname.includes('youtube.com')
      ? u.searchParams.get('v')
      : u.hostname === 'youtu.be' ? u.pathname.slice(1) : null;
    return id ? `https://img.youtube.com/vi/${id}/mqdefault.jpg` : null;
  } catch { return null; }
}

interface Props {
  onPlay: (url: string, type: SourceType) => void;
}

export function Channels({ onPlay }: Props) {
  const [channels, setChannels]   = useState<Channel[]>([]);
  const [query, setQuery]         = useState('');
  const [results, setResults]     = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const [saveName, setSaveName]   = useState('');
  const [saveUrl, setSaveUrl]     = useState('');
  const [saveType, setSaveType]   = useState<SourceType>('youtube');
  const [saving, setSaving]       = useState(false);
  const [saveErr, setSaveErr]     = useState('');

  const loadChannels = useCallback(async () => {
    try {
      const res = await fetch('/api/channels');
      if (res.ok) setChannels(await res.json());
    } catch {}
  }, []);

  useEffect(() => { loadChannels(); }, [loadChannels]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchErr('');
    setResults([]);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=8`);
      if (res.ok) setResults(await res.json());
      else setSearchErr('Erro na busca. Verifique o yt-dlp.');
    } catch { setSearchErr('Sem resposta do servidor.'); }
    finally { setSearching(false); }
  }

  async function saveChannel() {
    if (!saveName.trim() || !saveUrl.trim()) return;
    setSaving(true);
    setSaveErr('');
    try {
      const res = await apiFetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: saveName.trim(), type: saveType, url: saveUrl.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        setSaveErr(body.error ?? `Erro ${res.status}`);
        return;
      }
      setSaveName(''); setSaveUrl('');
      await loadChannels();
    } catch {
      setSaveErr('Sem resposta do servidor');
    } finally { setSaving(false); }
  }

  async function deleteChannel(id: number) {
    await apiFetch(`/api/channels/${id}`, { method: 'DELETE' });
    setChannels(prev => prev.filter(c => c.id !== id));
  }

  async function saveFromSearch(r: SearchResult) {
    await apiFetch('/api/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: r.title, type: 'youtube', url: r.url }),
    });
    await loadChannels();
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl">

      {/* Busca YouTube */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Buscar no YouTube</h3>
        <form onSubmit={handleSearch} className="flex gap-2">
          <input className="input-field flex-1"
            placeholder="Ex: lofi hip hop, esportes ao vivo…"
            value={query}
            onChange={e => setQuery(e.target.value)} />
          <button type="submit" className="btn-purple shrink-0"
            style={{ width: 'auto', padding: '0.6rem 1.2rem', fontSize: '0.82rem' }}
            disabled={searching || !query.trim()}>
            {searching ? 'Buscando…' : 'Buscar'}
          </button>
        </form>

        {searchErr && <p className="text-sm text-danger font-mono">{searchErr}</p>}

        {results.length > 0 && (
          <div className="flex flex-col divide-y divide-border">
            {results.map((r, i) => {
              const thumb = ytThumb(r.url);
              return (
                <div key={i} className="flex items-center gap-3 py-3">
                  {/* Thumbnail */}
                  {thumb && (
                    <div className="shrink-0 rounded-lg overflow-hidden bg-surface-2" style={{ width: 112, height: 63 }}>
                      <img src={thumb} alt="" className="w-full h-full object-cover" />
                    </div>
                  )}

                  {/* Info */}
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <p className="text-sm font-semibold text-text leading-snug line-clamp-2">{r.title}</p>
                    <p className="text-[11px] text-muted font-mono">{r.uploader} · {r.duration}</p>
                  </div>

                  {/* Ações */}
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button onClick={() => onPlay(r.url, 'youtube')}
                      className="text-xs font-semibold text-purple border border-purple-dim bg-purple-dim
                                 hover:bg-purple hover:text-white px-3 py-1.5 rounded-lg transition-all">
                      ▶ Transmitir
                    </button>
                    <button onClick={() => saveFromSearch(r)}
                      title="Salvar nos favoritos"
                      className="text-xs font-semibold text-muted border border-border
                                 hover:border-purple hover:text-purple px-3 py-1.5 rounded-lg transition-all text-center">
                      ★ Salvar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Adicionar canal manualmente */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted">Adicionar Canal</h3>
        <div className="flex gap-2">
          {(['youtube', 'iptv'] as SourceType[]).map(t => (
            <button key={t} onClick={() => setSaveType(t)}
              className={['flex-1 py-2 rounded-lg text-sm font-semibold border transition-all',
                saveType === t
                  ? 'bg-purple-dim border-[rgba(124,58,237,0.4)] text-purple'
                  : 'bg-transparent border-border text-muted hover:border-purple hover:text-purple',
              ].join(' ')}>
              {t === 'youtube' ? 'YouTube' : 'IPTV'}
            </button>
          ))}
        </div>
        <input className="input-field" placeholder="Nome do canal (ex: SporTV)"
          value={saveName} onChange={e => setSaveName(e.target.value)} />
        <input className="input-field" placeholder="URL"
          value={saveUrl} onChange={e => setSaveUrl(e.target.value)} />
        <button className="btn-purple" onClick={saveChannel}
          disabled={!saveName.trim() || !saveUrl.trim() || saving}>
          {saving ? 'Salvando…' : 'Salvar Canal'}
        </button>
        {saveErr && <p className="text-sm text-[#DC2626] font-mono">{saveErr}</p>}
      </div>

      {/* Lista de favoritos */}
      <div className="card p-5 flex flex-col gap-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted">
          Favoritos ({channels.length})
        </h3>
        {channels.length === 0 ? (
          <p className="text-sm text-muted">Nenhum canal salvo ainda.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {channels.map(c => {
              const thumb = c.type === 'youtube' ? ytThumb(c.url) : null;
              return (
              <div key={c.id} className="flex items-center gap-3 py-3">
                {/* Thumbnail ou badge tipo */}
                {thumb ? (
                  <div className="shrink-0 rounded-lg overflow-hidden bg-surface-2" style={{ width: 80, height: 45 }}>
                    <img src={thumb} alt="" className="w-full h-full object-cover" />
                  </div>
                ) : (
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded shrink-0
                                   bg-[rgba(219,39,119,0.08)] text-pink border border-[rgba(219,39,119,0.2)]">
                    IPTV
                  </span>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-text">{c.name}</p>
                  <p className="text-[11px] text-muted font-mono truncate">{c.url}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => onPlay(c.url, c.type)}
                    className="text-xs font-semibold text-purple border border-purple-dim bg-purple-dim
                               hover:bg-purple hover:text-white px-3 py-1 rounded-lg transition-all">
                    ▶ Transmitir
                  </button>
                  <button onClick={() => deleteChannel(c.id)}
                    className="text-xs text-muted hover:text-danger transition-colors px-2">
                    ✕
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
