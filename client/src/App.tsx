import { useSocket } from './hooks/useSocket';
import { useStreamStatus } from './hooks/useStreamStatus';
import { StreamControl } from './components/StreamControl';
import { TVGrid } from './components/TVGrid';

export default function App() {
  const { tvs, connected } = useSocket();
  const { status, refresh } = useStreamStatus();

  return (
    <div className="min-h-full flex flex-col bg-bg">
      {/* Header */}
      <header className="border-b border-border px-5 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-display text-base font-extrabold text-[#E2E8F0] tracking-tight">
            Stream<span className="text-green">Bar</span>
          </span>
          <span className="hidden sm:inline-block text-[10px] font-mono text-[#3A4556] uppercase tracking-widest border border-border rounded px-1.5 py-0.5">
            AV over IP
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${
              connected ? 'bg-green animate-pulse_dot' : 'bg-red'
            }`}
          />
          <span className={`text-[10px] font-mono uppercase tracking-wider ${
            connected ? 'text-green' : 'text-red'
          }`}>
            {connected ? 'Conectado' : 'Desconectado'}
          </span>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 flex flex-col lg:flex-row gap-4 p-4 min-h-0">
        <StreamControl status={status} onRefresh={refresh} />
        <div className="flex-1 min-w-0">
          <TVGrid tvs={tvs} />
        </div>
      </main>
    </div>
  );
}
