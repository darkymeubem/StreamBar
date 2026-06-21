import { spawn, ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import type { Source } from '../types/index.js'
import { resolveSource } from './sources.js'

type FfmpegStatus = 'idle' | 'starting' | 'streaming' | 'error'

// How long (ms) to wait for SIGTERM before sending SIGKILL
const SIGTERM_TIMEOUT_MS = 3_000

class FFmpegManager extends EventEmitter {
  private proc: ChildProcess | null = null
  private _status: FfmpegStatus = 'idle'
  private restartCount = 0
  private readonly MAX_RESTARTS = 3
  private RESTART_BACKOFF_MS = 3_000

  // The source that is currently playing (used by watchdog to restart with same args)
  private currentSource: Source | null = null

  // Set to true when we initiated the kill ourselves so the close handler won't restart
  private intentionalStop = false

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------

  status(): FfmpegStatus {
    return this._status
  }

  getSource(): Source | null {
    return this.currentSource
  }

  async start(source: Source): Promise<void> {
    // Kill any running process first
    await this.stop()

    this._setStatus('starting')
    this.intentionalStop = false
    this.currentSource = source
    this.restartCount = 0

    await this._spawn(source)
  }

  async stop(): Promise<void> {
    if (!this.proc) {
      this._setStatus('idle')
      return
    }

    this.intentionalStop = true
    const proc = this.proc

    await new Promise<void>((resolve) => {
      // Already exited
      if (proc.exitCode !== null || proc.killed) {
        this.proc = null
        resolve()
        return
      }

      const timer = setTimeout(() => {
        proc.kill('SIGKILL')
      }, SIGTERM_TIMEOUT_MS)

      proc.once('close', () => {
        clearTimeout(timer)
        resolve()
      })

      proc.kill('SIGTERM')
    })

    this.currentSource = null
    this._setStatus('idle')
  }

  // ------------------------------------------------------------------
  // Internal helpers
  // ------------------------------------------------------------------

  private _setStatus(s: FfmpegStatus): void {
    if (this._status !== s) {
      this._status = s
      this.emit('status-change', s)
    }
  }

  private async _spawn(source: Source): Promise<void> {
    let config
    try {
      config = await resolveSource(source)
    } catch (err) {
      console.error(`[FFmpegManager] resolveSource failed: ${(err as Error).message}`)
      this._setStatus('error')
      return
    }

    const ffmpeg = spawn('ffmpeg', config.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    this.proc = ffmpeg

    // Pipe stdinStream if provided (YouTube follow-reader)
    if (config.stdinStream) {
      config.stdinStream.pipe(ffmpeg.stdin!)
      ffmpeg.stdin!.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code !== 'EPIPE') {
          console.error(`[FFmpegManager] ffmpeg stdin error: ${err.message}`)
        }
      })
    }

    // Emit stdout chunks so Broadcaster can fan-out
    ffmpeg.stdout!.on('data', (chunk: Buffer) => {
      this.emit('stdout', chunk)
    })

    ffmpeg.stderr!.on('data', (chunk: Buffer) => {
      // Log stderr at trace level — useful for debugging but noisy in production
      process.stderr.write(`[ffmpeg] ${chunk.toString()}`)
    })

    ffmpeg.on('error', (err) => {
      console.error(`[FFmpegManager] spawn error: ${err.message}`)
    })

    const thisProc = ffmpeg

    ffmpeg.on('close', (code, signal) => {
      // Stale handler — a newer process was already spawned
      if (this.proc !== thisProc) return

      this.proc = null

      // Run cleanup (unlink temp file, kill yt-dlp, etc.)
      if (config.cleanup) {
        config.cleanup().catch((err: Error) => {
          console.error(`[FFmpegManager] cleanup error: ${err.message}`)
        })
      }

      console.log(
        `[FFmpegManager] ffmpeg closed — code=${code} signal=${signal} intentional=${this.intentionalStop}`,
      )

      // Intentional stop or natural end — no restart
      if (this.intentionalStop || code === 0) {
        this._setStatus('idle')
        return
      }

      // Unexpected crash — attempt watchdog restart
      if (signal !== null) {
        // Killed by external signal, treat like intentional
        this._setStatus('idle')
        return
      }

      if (this.restartCount < this.MAX_RESTARTS && this.currentSource !== null) {
        this.restartCount++
        const src = this.currentSource
        console.warn(
          `[FFmpegManager] crash detected — restart ${this.restartCount}/${this.MAX_RESTARTS} in ${this.RESTART_BACKOFF_MS}ms`,
        )
        setTimeout(() => {
          // Only restart if still pointing at the same source (not stopped/replaced)
          if (this.currentSource === src && !this.intentionalStop) {
            this._setStatus('starting')
            this._spawn(src).catch((err: Error) => {
              console.error(`[FFmpegManager] watchdog restart failed: ${err.message}`)
            })
          }
        }, this.RESTART_BACKOFF_MS)
      } else {
        console.error('[FFmpegManager] max restarts reached — giving up')
        this.currentSource = null
        this._setStatus('error')
      }
    })

    this._setStatus('streaming')
  }
}

export { FFmpegManager }
export type { FfmpegStatus }

/** Singleton instance used by the rest of the application */
export const ffmpegManager = new FFmpegManager()
