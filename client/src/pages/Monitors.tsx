import type { TVState } from '../types';
import { TVCard } from '../components/TVCard';

export function Monitors({ tvs }: { tvs: TVState[] }) {
  const online  = tvs.filter(t => t.status === 'online').length;
  const offline = tvs.length - online;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <h2 className="text-xs font-bold uppercase tracking-widest text-muted">Monitores</h2>
        <div className="flex items-center gap-3 text-xs font-mono font-medium">
          <span className="text-green">{online} online</span>
          <span className="text-[#D0C8E8]">/</span>
          <span className="text-muted">{offline} offline</span>
        </div>
      </div>

      {tvs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4">
          <div className="w-14 h-14 rounded-2xl border border-border flex items-center justify-center bg-surface">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#C4BAD8" strokeWidth="1.5">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
          </div>
          <p className="text-sm font-medium text-muted">Nenhuma TV conectada</p>
          <p className="text-xs text-[#C4BAD8] font-mono">Aguardando agente MQTT…</p>
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {tvs.map(tv => <TVCard key={tv.id} tv={tv} />)}
        </div>
      )}
    </div>
  );
}
