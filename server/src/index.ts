import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { createServer } from 'http';
import sourceRouter from './routes/source';
import analyticsRouter from './routes/analytics';
import channelsRouter from './routes/channels';
import searchRouter from './routes/search';
import tvRouter from './routes/tv';
import { initSocket } from './services/socket';
import { mqttService } from './services/mqtt';
import { getAll } from './services/tv-store';

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', sourceRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/channels', channelsRouter);
app.use('/api/search', searchRouter);
app.use('/api/tv', tvRouter);

app.get('/api/tvs', (_req: Request, res: Response): void => {
  res.json(getAll());
});

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;

if (isNaN(PORT) || PORT <= 0 || PORT > 65535) {
  console.error(
    `[${new Date().toISOString()}] [Server] PORT inválida: "${process.env.PORT}" — encerrando`
  );
  process.exit(1);
}

const httpServer = createServer(app);
initSocket(httpServer);
mqttService.connect();

httpServer.listen(PORT, () => {
  console.log(`[${new Date().toISOString()}] [Server] rodando na porta ${PORT}`);
});
