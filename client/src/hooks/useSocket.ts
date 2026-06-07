import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { TVState } from '../types';

let socket: Socket | null = null;

export function useSocket() {
  const [tvs, setTvs] = useState<Map<string, TVState>>(new Map());
  const [connected, setConnected] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    socket = io({ transports: ['websocket'] });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('tv:snapshot', (data: TVState[]) => {
      setTvs(new Map(data.map(tv => [tv.id, tv])));
    });

    socket.on('tv:update', (state: TVState) => {
      setTvs(prev => new Map(prev).set(state.id, state));
    });

    socket.on('tv:offline', ({ id }: { id: string }) => {
      setTvs(prev => {
        const next = new Map(prev);
        const tv = next.get(id);
        if (tv) next.set(id, { ...tv, status: 'offline', cpu: null, temperature: null });
        return next;
      });
    });

    socket.on('stream:error', ({ reason }: { reason: string }) => {
      setStreamError(reason);
    });

    return () => {
      socket?.disconnect();
      socket = null;
    };
  }, []);

  return { tvs: Array.from(tvs.values()), connected, streamError, clearStreamError: () => setStreamError(null) };
}
