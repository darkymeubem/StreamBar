import type { TVState } from '../types';
import { TVCard } from './TVCard';

interface Props {
  tvs: TVState[];
}

export function TVGrid({ tvs }: Props) {
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <div className="flex items-baseline gap-3">
        <h2 className="font-display text-xs font-bold uppercase tracking-[0.2em] text-[#64748B]">
          Monitores
        </h2>
        <span className="font-mono text-xs text-[#3A4556]">
          {tvs.filter(t => t.status === 'online').length}/{tvs.length} online
        </span>
      </div>

      {tvs.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-16">
          <div className="w-12 h-12 rounded-full border border-border flex items-center justify-center">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3A4556" strokeWidth="1.5">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
          </div>
          <div>
            <p className="text-xs font-mono text-[#3A4556] uppercase tracking-wider">
              Nenhuma TV conectada
            </p>
            <p className="text-[11px] text-[#2A3344] mt-1">
              Aguardando agente MQTT...
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {tvs.map(tv => (
            <TVCard key={tv.id} tv={tv} />
          ))}
        </div>
      )}
    </div>
  );
}
