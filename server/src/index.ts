import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { spawn } from 'child_process';
import sourceRouter from './routes/source';
import analyticsRouter from './routes/analytics';
import channelsRouter from './routes/channels';
import searchRouter from './routes/search';
import tvRouter from './routes/tv';
import { requireAuth } from './middleware/auth';
import { initSocket } from './services/socket';
import { mqttService } from './services/mqtt';
import { getAll } from './services/tv-store';

function updateYtDlp(): void {
  const ts = () => new Date().toISOString();
  console.log(`[${ts()}] [Server] atualizando yt-dlp...`);
  const proc = spawn('yt-dlp', ['-U'], { stdio: 'pipe' });
  proc.stdout?.on('data', (d: Buffer) => process.stdout.write(d));
  proc.on('close', (code) => {
    if (code === 0) console.log(`[${ts()}] [Server] yt-dlp já está na versão mais recente`);
    else if (code === 100) console.log(`[${ts()}] [Server] yt-dlp atualizado com sucesso`);
    else console.warn(`[${ts()}] [Server] yt-dlp -U encerrou com código ${code}`);
  });
  proc.on('error', () => {
    console.warn(`[${ts()}] [Server] yt-dlp não encontrado — instale com: pip install yt-dlp`);
  });
}

updateYtDlp();

const app = express();
app.use(cors());
app.use(express.json());

// Protege todos os métodos mutáveis (POST, DELETE, PUT, PATCH) em /api
// GET é livre — o frontend precisa de /api/status, /api/tvs, etc. sem credencial
app.use('/api', (req: Request, res: Response, next: NextFunction): void => {
  if (req.method === 'GET') { next(); return; }
  requireAuth(req, res, next);
});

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
