import type { TVState } from '../types';
import { TVCard } from '../components/TVCard';

export function Monitors({ tvs }: { tvs: TVState[] }) {
  const online  = tvs.filter(t => t.status === 'online').length;
  const offline = tvs.length - online;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-[#555]">Monitores</h2>
        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="text-[#4ADE80]">{online} online</span>
          <span className="text-[#555]">/</span>
          <span className="text-[#555]">{offline} offline</span>
        </div>
      </div>

      {tvs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4 text-center">
          <div className="w-14 h-14 rounded-2xl border border-[#1F1F1F] flex items-center justify-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#333" strokeWidth="1.5">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
          </div>
          <p className="text-sm text-[#444]">Nenhuma TV conectada</p>
          <p className="text-xs text-[#2A2A2A] font-mono">Aguardando agente MQTT…</p>
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {tvs.map(tv => <TVCard key={tv.id} tv={tv} />)}
        </div>
      )}
    </div>
  );
}
