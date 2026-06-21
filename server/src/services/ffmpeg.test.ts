import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'events';

// ── Mocks (hoisted by Vitest before imports) ─────────────────────────────────

vi.mock('child_process', () => ({ spawn: vi.fn() }));
vi.mock('os', () => ({ default: { tmpdir: () => '/tmp' } }));
vi.mock('./bus', () => ({ telemetryBus: { emit: vi.fn() } }));
vi.mock('fs', () => ({
  default: {
    statSync: vi.fn(),
    unlink: vi.fn((_p: string, cb?: () => void) => cb && cb()),
    open: vi.fn((_p: string, _flags: string, cb: (err: null, fd: number) => void) => cb(null, 42)),
    // por padrão sinaliza EOF (0 bytes) — testes que exercitam o follow-reader controlam o estado
    read: vi.fn((_fd: number, _b: Buffer, _o: number, _l: number, _pos: number, cb: (err: null, n: number) => void) => cb(null, 0)),
    close: vi.fn((_fd: number, cb?: () => void) => cb && cb()),
  },
}));

import { spawn } from 'child_process';
import fs from 'fs';
import { telemetryBus } from './bus';

const HEAD_START_POLL_MS = 250;

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeProc(autoKill = true) {
  const proc = new EventEmitter() as any;
  proc.stdout = new EventEmitter();
  proc.stdin  = { on: vi.fn(), once: vi.fn(), write: vi.fn(() => true), end: vi.fn(), pipe: vi.fn() };
  proc.kill   = vi.fn((sig: string) => {
    if (autoKill) setTimeout(() => proc.emit('close', null, sig), 0);
  });
  return proc;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('FFmpegService — watchdog', () => {
  let ffmpegService: Awaited<typeof import('./ffmpeg')>['ffmpegService'];

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules(); // fresh singleton each test
    vi.mocked(spawn).mockReset();
    vi.mocked(telemetryBus.emit).mockReset();

    // Re-import to get fresh singleton
    const mod = await import('./ffmpeg');
    ffmpegService = mod.ffmpegService as any;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reinicia IPTV após crash inesperado (code=1, signal=null)', async () => {
    const procs: any[] = [];
    vi.mocked(spawn).mockImplementation(() => {
      const p = makeProc(false);
      procs.push(p);
      return p;
    });

    ffmpegService.startIPTV('http://stream.test/live');
    expect(spawn).toHaveBeenCalledTimes(1);

    // Simula crash
    procs[0].emit('close', 1, null);
    await Promise.resolve();

    vi.advanceTimersByTime(3000);
    await Promise.resolve();

    expect(spawn).toHaveBeenCalledTimes(2); // reiniciou
  });

  it('NÃO reinicia após stopStream() manual (SIGTERM)', async () => {
    vi.mocked(spawn).mockImplementation(() => makeProc(true));

    ffmpegService.startIPTV('http://stream.test/live');
    ffmpegService.stopStream();

    await Promise.resolve();
    vi.advanceTimersByTime(3000);
    await Promise.resolve();

    expect(spawn).toHaveBeenCalledTimes(1); // sem restart
  });

  it('para de reiniciar após MAX_CRASHES (3) consecutivos', async () => {
    const procs: any[] = [];
    vi.mocked(spawn).mockImplementation(() => {
      const p = makeProc(false);
      procs.push(p);
      return p;
    });

    ffmpegService.startIPTV('http://stream.test/live');

    for (let i = 0; i < 4; i++) {
      if (!procs[i]) break;
      procs[i].emit('close', 1, null);
      await Promise.resolve();
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    }

    // 1 inicial + 3 restarts = 4 spawns; crash do 4º não gera mais restart
    expect(spawn).toHaveBeenCalledTimes(4);
    expect(telemetryBus.emit).toHaveBeenCalledWith('stream:error', { reason: 'ffmpeg_crash_limit' });
  });

  it('getStatus() retorna isStreaming=false após crash definitivo', async () => {
    const procs: any[] = [];
    vi.mocked(spawn).mockImplementation(() => {
      const p = makeProc(false);
      procs.push(p);
      return p;
    });

    ffmpegService.startIPTV('http://stream.test/live');

    for (let i = 0; i < 4; i++) {
      if (!procs[i]) break;
      procs[i].emit('close', 1, null);
      await Promise.resolve();
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    }

    expect(ffmpegService.getStatus().isStreaming).toBe(false);
  });

  it('não reinicia quando code=0 (vídeo terminou naturalmente)', async () => {
    vi.mocked(spawn).mockImplementation(() => makeProc(false));

    ffmpegService.startIPTV('http://stream.test/live');
    const proc = vi.mocked(spawn).mock.results[0].value as any;

    proc.emit('close', 0, null); // fim natural
    await Promise.resolve();
    vi.advanceTimersByTime(3000);
    await Promise.resolve();

    expect(spawn).toHaveBeenCalledTimes(1); // sem restart
  });

  it('YouTube: baixa para arquivo e só transmite após o head-start', async () => {
    // metadata via fetch não deve bater na rede real
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no-net'))));

    vi.mocked(spawn).mockImplementation(() => makeProc(false));

    // arquivo ainda vazio
    vi.mocked(fs.statSync).mockReturnValue({ size: 0 } as any);

    ffmpegService.startYouTube('https://youtu.be/abc');

    // só o yt-dlp (download) foi spawnado; ffmpeg ainda não
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(spawn).mock.calls[0][0]).toBe('yt-dlp');

    // buffer insuficiente após um poll → segue só com yt-dlp
    vi.advanceTimersByTime(HEAD_START_POLL_MS);
    await Promise.resolve();
    expect(spawn).toHaveBeenCalledTimes(1);

    // buffer atinge o threshold → ffmpeg sobe lendo o MESMO arquivo, com -re
    vi.mocked(fs.statSync).mockReturnValue({ size: 16 * 1024 * 1024 } as any);
    vi.advanceTimersByTime(HEAD_START_POLL_MS);
    await Promise.resolve();

    expect(spawn).toHaveBeenCalledTimes(2);
    const [ffBin, ffArgs] = vi.mocked(spawn).mock.calls[1] as [string, string[]];
    expect(ffBin).toBe('ffmpeg');
    expect(ffArgs).toContain('-re');
    // lê de um pipe (follow-reader), não direto do arquivo — evita premature-EOF
    expect(ffArgs[ffArgs.indexOf('-i') + 1]).toBe('pipe:0');
  });

  it('YouTube: follow-reader NÃO encerra o ffmpeg no EOF enquanto o yt-dlp baixa; encerra só quando o download conclui', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no-net'))));
    vi.mocked(spawn).mockImplementation(() => makeProc(false));

    // read sempre retorna 0 (EOF do que já foi baixado) — focamos no gate, não no fluxo de bytes
    vi.mocked(fs.read).mockImplementation(
      ((_fd: number, _b: Buffer, _o: number, _l: number, _pos: number, cb: (e: null, n: number) => void) =>
        cb(null, 0)) as any
    );

    // head-start já atingido: ffmpeg sobe e o follow-reader começa a ler
    vi.mocked(fs.statSync).mockReturnValue({ size: 16 * 1024 * 1024 } as any);
    ffmpegService.startYouTube('https://youtu.be/abc');
    vi.advanceTimersByTime(HEAD_START_POLL_MS);
    await Promise.resolve();

    expect(spawn).toHaveBeenCalledTimes(2);
    const ytdlp  = vi.mocked(spawn).mock.results[0].value as any;
    const ffmpeg = vi.mocked(spawn).mock.results[1].value as any;

    // yt-dlp ainda baixando → reader bate no EOF mas NÃO fecha o pipe (não trunca)
    expect(ffmpeg.stdin.end).not.toHaveBeenCalled();
    expect(fs.close).not.toHaveBeenCalled();

    // download terminou (code 0) → no próximo poll do reader, EOF vira EOF real
    ytdlp.emit('close', 0);
    await Promise.resolve();
    vi.advanceTimersByTime(HEAD_START_POLL_MS);
    await Promise.resolve();

    expect(ffmpeg.stdin.end).toHaveBeenCalledTimes(1); // agora sim, EOF real
    expect(fs.close).toHaveBeenCalled();
  });
});
