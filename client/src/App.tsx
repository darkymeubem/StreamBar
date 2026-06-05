import { useState } from 'react';
import { useSocket } from './hooks/useSocket';
import { useStreamStatus } from './hooks/useStreamStatus';
import { useAnalytics } from './hooks/useAnalytics';
import { Home } from './pages/Home';
import { Broadcast } from './pages/Broadcast';
import { Monitors } from './pages/Monitors';
import { Analytics } from './pages/Analytics';

type Tab = 'home' | 'broadcast' | 'monitors' | 'analytics';

const TABS: { id: Tab; label: string }[] = [
  { id: 'home',      label: 'Início'      },
  { id: 'broadcast', label: 'Transmissão' },
  { id: 'monitors',  label: 'Monitores'   },
  { id: 'analytics', label: 'Análise'     },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const { tvs, connected }     = useSocket();
  const { status, refresh }    = useStreamStatus();
  const { metrics, events, loading } = useAnalytics();
  const isLive = status?.isStreaming ?? false;

  return (
    <div className="min-h-full flex flex-col bg-bg">
      {/* Header */}
      <header className="border-b border-[#1A1A1A] px-5 h-14 flex items-center justify-between shrink-0 sticky top-0 z-10 bg-bg">
        <div className="flex items-center gap-6">
          {/* Logo */}
          <span className="font-sans font-extrabold text-lg tracking-tight shrink-0">
            Stream<span style={{ color: '#E52222' }}>Bar</span>
          </span>

          {/* Tabs — desktop */}
          <nav className="hidden sm:flex items-center gap-1">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={[
                  'px-4 py-1.5 rounded-lg text-sm font-medium transition-all duration-150',
                  tab === t.id
                    ? 'bg-[#1A1A1A] text-white'
                    : 'text-[#555] hover:text-[#888] hover:bg-[#141414]',
                ].join(' ')}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-3">
          {isLive && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[#E52222] text-xs font-semibold uppercase tracking-widest animate-live_ring">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E52222] animate-dot_pulse" />
              Ao Vivo
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <span className={['w-1.5 h-1.5 rounded-full', connected ? 'bg-[#4ADE80] animate-dot_pulse' : 'bg-[#3A3A3A]'].join(' ')} />
            <span className={`text-xs font-mono hidden sm:inline ${connected ? 'text-[#4ADE80]' : 'text-[#555]'}`}>
              {connected ? 'Conectado' : 'Offline'}
            </span>
          </div>
        </div>
      </header>

      {/* Mobile tabs */}
      <nav className="sm:hidden flex border-b border-[#1A1A1A] overflow-x-auto shrink-0">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={[
              'flex-1 min-w-max px-4 py-3 text-xs font-semibold transition-all',
              tab === t.id
                ? 'text-white border-b-2 border-[#E52222]'
                : 'text-[#555]',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Content */}
      <main className="flex-1 p-4 sm:p-6 min-h-0 overflow-y-auto">
        {tab === 'home'      && <Home tvs={tvs} status={status} events={events} onGoToBroadcast={() => setTab('broadcast')} />}
        {tab === 'broadcast' && <Broadcast status={status} onRefresh={refresh} />}
        {tab === 'monitors'  && <Monitors tvs={tvs} />}
        {tab === 'analytics' && <Analytics metrics={metrics} events={events} loading={loading} />}
      </main>
    </div>
  );
}
