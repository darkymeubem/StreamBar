import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import fs from 'node:fs'
import type { Source } from '../types/index.js'

// ---------------------------------------------------------------------------
// Mocks — hermético: nenhum teste toca yt-dlp de verdade, disco real ou o
// tailing assíncrono do follow-reader (testado/exercitado manualmente à
// parte; aqui só garantimos que resolveYouTube o invoca corretamente).
// ---------------------------------------------------------------------------

type FakeProcess = EventEmitter & {
  stderr: EventEmitter & { on: ReturnType<typeof vi.fn> }
  kill: ReturnType<typeof vi.fn>
}

let spawnedProcesses: FakeProcess[] = []

function makeFakeProcess(): FakeProcess {
  const stderr = new EventEmitter() as FakeProcess['stderr']
  stderr.on = vi.fn(stderr.on.bind(stderr))
  const proc = new EventEmitter() as FakeProcess
  proc.stderr = stderr
  proc.kill = vi.fn()
  return proc
}

const spawnMock = vi.fn((..._args: unknown[]) => {
  const proc = makeFakeProcess()
  spawnedProcesses.push(proc)
  return proc
})

vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => spawnMock(...args),
}))

vi.mock('./follow-reader.js', () => ({
  createFollowReader: vi.fn(() => Readable.from(['fake-mp4-bytes'])),
}))

const statSyncMock = vi.fn<(path: fs.PathLike) => fs.Stats>()
const unlinkMock = vi.fn<(path: fs.PathLike) => Promise<void>>()

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const overridden = {
    ...actual,
    statSync: (p: fs.PathLike) => statSyncMock(p),
    promises: { ...actual.promises, unlink: (p: fs.PathLike) => unlinkMock(p) },
  }
  // 'node:fs' é CJS — `import fs from 'node:fs'` (default import) e
  // `import { statSync } from 'node:fs'` (named) precisam bater os dois.
  return { ...overridden, default: overridden }
})

const { resolveSource } = await import('./sources.js')

const YOUTUBE_SOURCE: Source = { type: 'youtube', url: 'https://youtu.be/x' }
const HEAD_START_BYTES = 8 * 1024 * 1024

beforeEach(() => {
  spawnedProcesses = []
  spawnMock.mockClear()
  statSyncMock.mockReset()
  unlinkMock.mockReset()
  unlinkMock.mockResolvedValue(undefined)
  // Default: file already has enough bytes — head-start resolves on the
  // very first poll, no real timers needed for the happy-path tests.
  statSyncMock.mockReturnValue({ size: HEAD_START_BYTES } as fs.Stats)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('resolveYouTube (Task 8 — download acompanhado)', () => {
  it('usa download-para-arquivo + pipe:0, nunca --get-url', async () => {
    const cfg = await resolveSource(YOUTUBE_SOURCE)

    expect(spawnMock).toHaveBeenCalledWith('yt-dlp', expect.arrayContaining(['-o']), expect.anything())
    expect(spawnMock.mock.calls.flat(2)).not.toContain('--get-url')
    expect(cfg.args).toContain('pipe:0')
    expect(cfg.args).not.toContain('-re') // pacing agora é o HLS, não mais o -re na leitura
    expect(cfg.stdinStream).toBeDefined()
    expect(cfg.cleanup).toBeDefined()
  })

  it('espera pelo menos HEAD_START_BYTES antes de liberar o ffmpeg', async () => {
    let calls = 0
    statSyncMock.mockImplementation(() => {
      calls++
      // Primeira checagem: buffer insuficiente. Segunda: já chegou no head-start.
      return { size: calls === 1 ? 1024 : HEAD_START_BYTES } as fs.Stats
    })

    const cfg = await resolveSource(YOUTUBE_SOURCE)

    expect(calls).toBeGreaterThanOrEqual(2)
    expect(cfg.stdinStream).toBeDefined()
  })

  it('timeout no head-start rejeita e mata o yt-dlp', async () => {
    vi.useFakeTimers()
    statSyncMock.mockReturnValue({ size: 0 } as fs.Stats) // nunca atinge o head-start, download nunca termina

    const promise = resolveSource(YOUTUBE_SOURCE)
    // Falha silenciosa de promise rejeitada não tratada antes do catch abaixo
    promise.catch(() => { /* handled below */ })

    await vi.advanceTimersByTimeAsync(31_000)

    await expect(promise).rejects.toThrow(/head-start timeout/)
    expect(spawnedProcesses[0]?.kill).toHaveBeenCalledWith('SIGTERM')
    expect(unlinkMock).toHaveBeenCalled()
  })

  it('download sem produzir dados rejeita com "no data" e mata o yt-dlp', async () => {
    statSyncMock.mockReturnValue({ size: 0 } as fs.Stats)

    const promise = resolveSource(YOUTUBE_SOURCE)
    promise.catch(() => { /* handled below */ })

    // yt-dlp encerra sem ter baixado nada
    spawnedProcesses[0]!.emit('close', 0)

    await expect(promise).rejects.toThrow(/no data/)
    expect(unlinkMock).toHaveBeenCalled()
  })

  it('cleanup mata o yt-dlp se ainda vivo e apaga o arquivo temporário', async () => {
    const cfg = await resolveSource(YOUTUBE_SOURCE)
    await cfg.cleanup!()

    expect(spawnedProcesses[0]?.kill).toHaveBeenCalledWith('SIGTERM')
    expect(unlinkMock).toHaveBeenCalled()
  })

  it('cleanup não mata o yt-dlp se ele já encerrou sozinho', async () => {
    const cfg = await resolveSource(YOUTUBE_SOURCE)
    spawnedProcesses[0]!.emit('close', 0) // download terminou naturalmente antes do cleanup
    await cfg.cleanup!()

    expect(spawnedProcesses[0]?.kill).not.toHaveBeenCalled()
    expect(unlinkMock).toHaveBeenCalled()
  })
})

const SCREEN_SOURCE: Source = { type: 'screen', url: '' }

describe('resolveScreen (Task 2 — captura de tela + áudio virtual)', () => {
  it('com o dispositivo de áudio presente, devolve args gdigrab+dshow com -map e sem stdinStream/cleanup', async () => {
    spawnMock.mockImplementationOnce((..._args: unknown[]) => {
      const proc = makeFakeProcess()
      spawnedProcesses.push(proc)
      queueMicrotask(() => {
        proc.stderr.emit('data', Buffer.from('"virtual-audio-capturer"\n'))
        proc.emit('close', 1) // -list_devices sempre sai com código != 0 — não é falha
      })
      return proc
    })

    const cfg = await resolveSource(SCREEN_SOURCE)

    expect(cfg.args).toEqual(expect.arrayContaining([
      '-f', 'gdigrab', '-framerate', '30', '-use_wallclock_as_timestamps', '1', '-i', 'desktop',
      '-f', 'dshow', '-use_wallclock_as_timestamps', '1', '-i', 'audio=virtual-audio-capturer',
      '-map', '0:v:0', '-map', '1:a:0',
      // gdigrab e dshow abrem em instantes diferentes (dshow demora mais) e
      // dshow entrega áudio em lotes — sem aresample=async, o encoder AAC vê
      // DTS não-monotônico (achado real: "Non-monotonic DTS"/"Queue input is
      // backward in time" em toda transmissão de tela).
      '-af', 'aresample=async=1:min_hard_comp=0.100000:first_pts=0',
    ]))
    expect(cfg.args.join(' ')).not.toContain('"') // spawn() sem shell — nunca aspas literais nos args
    // Nível 5.1 (não o 4.2 padrão do IPTV/arquivo) — desktop composto multi-monitor
    // pode estourar o teto de macroblocos do 4.2 (achado real, ver hls/output.ts).
    expect(cfg.args[cfg.args.indexOf('-level') + 1]).toBe('5.1')
    expect(cfg.stdinStream).toBeUndefined()
    expect(cfg.cleanup).toBeUndefined()
  })

  it('sem o dispositivo de áudio, rejeita com mensagem citando virtual-audio-capturer e não chega a spawnar o ffmpeg principal', async () => {
    spawnMock.mockImplementationOnce((..._args: unknown[]) => {
      const proc = makeFakeProcess()
      spawnedProcesses.push(proc)
      queueMicrotask(() => {
        proc.stderr.emit('data', Buffer.from('"Microphone (Realtek Audio)"\n'))
        proc.emit('close', 1)
      })
      return proc
    })

    await expect(resolveSource(SCREEN_SOURCE)).rejects.toThrow(/virtual-audio-capturer/)
    // Só o preflight foi spawnado — o ffmpeg principal (com os args de HLS) nunca rodou.
    expect(spawnMock).toHaveBeenCalledTimes(1)
  })
})
