import { Server } from 'socket.io';
import { Server as HttpServer } from 'http';
import { telemetryBus } from './bus';
import { getAll } from './tv-store';

function ts(): string { return new Date().toISOString(); }

export function initSocket(httpServer: HttpServer): void {
  const io = new Server(httpServer, {
    cors: { origin: '*' },
  });

  telemetryBus.on('tv:update', (state) => {
    io.emit('tv:update', state);
  });

  telemetryBus.on('tv:offline', (payload) => {
    io.emit('tv:offline', payload);
  });

  telemetryBus.on('stream:error', (payload) => {
    io.emit('stream:error', payload);
  });

  io.on('connection', (socket) => {
    console.log(`[${ts()}] [SocketService] cliente conectado: ${socket.id}`);
    socket.emit('tv:snapshot', getAll());
    socket.on('disconnect', () => {
      console.log(`[${ts()}] [SocketService] cliente desconectou: ${socket.id}`);
    });
  });

  console.log(`[${ts()}] [SocketService] inicializado`);
}
