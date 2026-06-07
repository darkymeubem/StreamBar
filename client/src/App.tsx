import { useState } from 'react';
import { useSocket } from './hooks/useSocket';
import { useStreamStatus } from './hooks/useStreamStatus';
import { useAnalytics } from './hooks/useAnalytics';
import { Home } from './pages/Home';
import { Broadcast } from './pages/Broadcast';
import { Monitors } from './pages/Monitors';
import { Analytics } from './pages/Analytics';
import { Channels } from './pages/Channels';
import type { SourceType } from './types';

type Tab = 'home' | 'broadcast' | 'monitors' | 'analytics' | 'channels';

const TABS: { id: Tab; label: string }[] = [
  { id: 'home',      label: 'Início'      },
  { id: 'broadcast', label: 'Transmissão' },
  { id: 'channels',  label: 'Canais'      },
  { id: 'monitors',  label: 'Monitores'   },
  { id: 'analytics', label: 'Análise'     },
];

export default function App() {
  const [tab, setTab]                     = useState<Tab>('home');
  const [pendingUrl, setPendingUrl]       = useState<string | null>(null);
  const [pendingType, setPendingType]     = useState<SourceType>('youtube');
  const { tvs, connected, streamError, clearStreamError } = useSocket();
  const { status, refresh }              = useStreamStatus();
  const { metrics, events, loading }     = useAnalytics();
  const isLive = status?.isStreaming ?? false;

  function goToPlay(url: string, type: SourceType) {
    setPendingUrl(url);
    setPendingType(type);
    setTab('broadcast');
  }

  return (
    <div className="min-h-full flex flex-col bg-bg">
      {/* Header */}
      <header className="bg-surface border-b border-border px-5 h-14 flex items-center justify-between shrink-0 sticky top-0 z-10"
              style={{ boxShadow: '0 1px 0 #E0D9F5' }}>
        <div className="flex items-center gap-6">
          <span className="font-sans font-extrabold text-lg tracking-tight text-text shrink-0">
            Stream<span className="text-purple">Bar</span>
          </span>
          <nav className="hidden sm:flex items-center gap-0.5">
            {TABS.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={['px-4 py-1.5 rounded-lg text-sm font-semibold transition-all duration-150',
                  tab === t.id ? 'bg-purple-dim text-purple' : 'text-muted hover:text-text hover:bg-surface-2',
                ].join(' ')}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {isLive && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-pink text-xs font-semibold uppercase tracking-widest animate-live_ring">
              <span className="w-1.5 h-1.5 rounded-full bg-pink animate-dot_pulse" />
              Ao Vivo
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <span className={['w-1.5 h-1.5 rounded-full', connected ? 'bg-green animate-dot_pulse' : 'bg-[#D0C8E8]'].join(' ')} />
            <span className={`text-xs font-mono hidden sm:inline ${connected ? 'text-green' : 'text-muted'}`}>
              {connected ? 'Conectado' : 'Offline'}
            </span>
          </div>
        </div>
      </header>

      {/* Mobile tabs */}
      <nav className="sm:hidden flex bg-surface border-b border-border overflow-x-auto shrink-0">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={['flex-1 min-w-max px-3 py-3 text-xs font-semibold transition-all',
              tab === t.id ? 'text-purple border-b-2 border-purple' : 'text-muted',
            ].join(' ')}>
            {t.label}
          </button>
        ))}
      </nav>

      {/* Banner de erro de stream */}
      {streamError && (
        <div className="bg-[rgba(220,38,38,0.08)] border-b border-[rgba(220,38,38,0.25)] px-5 py-2.5 flex items-center justify-between gap-4 shrink-0">
          <p className="text-sm font-semibold text-[#DC2626]">
            Falha no stream — FFmpeg encerrou após 3 tentativas de restart. Inicie um novo stream manualmente.
          </p>
          <button onClick={clearStreamError}
            className="text-[#DC2626] hover:text-[#b91c1c] text-lg leading-none shrink-0 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Content */}
      <main className="flex-1 p-4 sm:p-6 min-h-0 overflow-y-auto">
        {tab === 'home'      && <Home tvs={tvs} status={status} events={events} onGoToBroadcast={() => setTab('broadcast')} onRefresh={refresh} />}
        {tab === 'broadcast' && <Broadcast status={status} onRefresh={refresh} pendingUrl={pendingUrl} pendingType={pendingType} onPendingConsumed={() => setPendingUrl(null)} />}
        {tab === 'channels'  && <Channels onPlay={goToPlay} />}
        {tab === 'monitors'  && <Monitors tvs={tvs} />}
        {tab === 'analytics' && <Analytics metrics={metrics} events={events} loading={loading} />}
      </main>
    </div>
  );
}
