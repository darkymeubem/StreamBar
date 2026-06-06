import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../services/tv-store', () => ({
  getAll: vi.fn(() => [
    { id: 'tv-01',      status: 'online',  isStreaming: false },
    { id: 'tv-offline', status: 'offline', isStreaming: false },
  ]),
}));

vi.mock('../services/mqtt', () => ({
  mqttService: { publish: vi.fn() },
}));

const { default: tvRouter } = await import('./tv');

const app = express();
app.use(express.json());
app.use('/api/tv', tvRouter);

describe('POST /api/tv/:id/stop — validação e rotas', () => {
  it('400 para ID com caracteres proibidos', async () => {
    const res = await request(app).post('/api/tv/tv@01/stop');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/ID inválido/);
  });

  it('400 para ID vazio (string normalizada)', async () => {
    const res = await request(app).post('/api/tv/%00/stop');
    expect(res.status).toBe(400);
  });

  it('400 para ID com mais de 32 caracteres', async () => {
    const longId = 'a'.repeat(33);
    const res = await request(app).post(`/api/tv/${longId}/stop`);
    expect(res.status).toBe(400);
  });

  it('404 para TV não cadastrada', async () => {
    const res = await request(app).post('/api/tv/nao-existe/stop');
    expect(res.status).toBe(404);
  });

  it('409 para TV offline', async () => {
    const res = await request(app).post('/api/tv/tv-offline/stop');
    expect(res.status).toBe(409);
  });

  it('200 para TV online com ID válido', async () => {
    const res = await request(app).post('/api/tv/tv-01/stop');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('200 para start com ID válido', async () => {
    const res = await request(app).post('/api/tv/tv-01/start');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('aceita IDs com underscores e hífens', async () => {
    const res = await request(app).post('/api/tv/tv_sala-01/stop');
    // tv_sala-01 não existe no mock → 404, mas passou na validação de formato
    expect(res.status).toBe(404);
  });
});
