import { spawn } from 'node:child_process'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { Source } from '../types/index.js'

// How many bytes to download before starting the FFmpeg stream.
// Prevents premature-EOF when yt-dlp is still writing and FFmpeg reads past it.
const HEAD_START_BYTES = Number(process.env.YT_HEAD_START_BYTES ?? 8 * 1024 * 1024)
const HEAD_START_TIMEOUT_MS = 30_000
const HEAD_START_POLL_MS = 250

export interface FfmpegSpawnConfig {
  /** ffmpeg CLI arguments */
  args: string[]
  /** If set, pipe this stream to ffmpeg stdin */
  stdinStream?: Readable
  /** Called after the ffmpeg process exits to clean up temp files etc. */
  cleanup?: () => Promise<void>
}

// ---------------------------------------------------------------------------
// IPTV resolver
// ---------------------------------------------------------------------------

function resolveIPTV(source: Source): FfmpegSpawnConfig {
  return {
    args: [
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '5',
      '-re',
      '-i', source.url,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-profile:v', 'baseline',
      '-level', '3.1',
      '-c:a', 'aac',
      '-ar', '44100',
      '-b:a', '128k',
      '-f', 'mpegts',
      'pipe:1',
    ],
  }
}

// ---------------------------------------------------------------------------
// YouTube resolver — yt-dlp download-to-file + follow-reader
// ---------------------------------------------------------------------------

/**
 * Creates a "follow-reader" Readable that tails a file as it is being written.
 * Emits chunks as they arrive, then ends when the download process finishes.
 *
 * @param file         Path to the file being written by yt-dlp
 * @param isDownloading A function that returns true while yt-dlp is still running
 */
function createFollowReader(file: string, isDownloading: () => boolean): Readable {
  const BUF_SIZE = 256 * 1024
  const buf = Buffer.allocUnsafe(BUF_SIZE)
  let position = 0
  let pushed = false

  const readable = new Readable({
    read() {
      // The actual reading is driven by the async loop below; this is a no-op.
    },
  })

  fs.open(file, 'r', (openErr, fd) => {
    if (openErr) {
      readable.destroy(openErr)
      return
    }

    const done = (): void => {
      fs.close(fd, () => {
        // noop
      })
    }

    const readNext = (): void => {
      if (readable.destroyed) {
        done()
        return
      }

      fs.read(fd, buf, 0, BUF_SIZE, position, (readErr, bytesRead) => {
        if (readable.destroyed) {
          done()
          return
        }

        if (readErr) {
          done()
          readable.destroy(readErr)
          return
        }

        if (bytesRead > 0) {
          position += bytesRead
          pushed = true
          // Copy so the next iteration can reuse buf before the consumer flushes this chunk
          const ok = readable.push(Buffer.from(buf.subarray(0, bytesRead)))
          if (ok) {
            setImmediate(readNext)
          } else {
            // Backpressure — wait for 'read' event (piped consumer drained)
            readable.once('read', readNext)
          }
          return
        }

        // bytesRead === 0 → we have caught up to the current end of the file
        if (!isDownloading()) {
          if (!pushed) {
            // Download produced nothing
            done()
            readable.destroy(new Error('yt-dlp produced no data'))
            return
          }
          // Download complete — signal EOF
          done()
          readable.push(null)
          return
        }

        // Download still in progress — wait and retry
        setTimeout(readNext, HEAD_START_POLL_MS)
      })
    }

    readNext()
  })

  return readable
}

async function resolveYouTube(source: Source): Promise<FfmpegSpawnConfig> {
  const tmpFile = path.join(os.tmpdir(), `streambar-yt-${Date.now()}.ts`)

  // yt-dlp spawned at full speed to temp file. FFmpeg will read it via follow-reader.
  const ytdlp = spawn(
    'yt-dlp',
    [
      '--no-part',
      '-f', 'best[ext=ts]/best',
      '-o', tmpFile,
      source.url,
    ],
    { cwd: os.tmpdir() },
  )

  let ytdlpRunning = true

  ytdlp.on('close', (code) => {
    ytdlpRunning = false
    if (code !== 0 && code !== null) {
      console.error(
        `[FFmpegSources] yt-dlp exited with code=${code} — check URL validity or run yt-dlp -U`,
      )
    }
  })

  ytdlp.on('error', (err) => {
    ytdlpRunning = false
    console.error(`[FFmpegSources] yt-dlp spawn error: ${err.message}`)
  })

  // Wait for head-start: enough bytes are downloaded before we hand the reader to FFmpeg
  await new Promise<void>((resolve, reject) => {
    const startedAt = Date.now()

    const poll = (): void => {
      let size = 0
      try {
        size = fs.statSync(tmpFile).size
      } catch {
        size = 0
      }

      const downloadDone = !ytdlpRunning

      if (size >= HEAD_START_BYTES || (downloadDone && size > 0)) {
        resolve()
        return
      }

      if (downloadDone && size === 0) {
        reject(new Error('yt-dlp download produced no data'))
        return
      }

      if (Date.now() - startedAt > HEAD_START_TIMEOUT_MS) {
        reject(new Error(`yt-dlp head-start timeout after ${HEAD_START_TIMEOUT_MS}ms`))
        return
      }

      setTimeout(poll, HEAD_START_POLL_MS)
    }

    poll()
  })

  const stdinStream = createFollowReader(tmpFile, () => ytdlpRunning)

  const cleanup = async (): Promise<void> => {
    if (ytdlpRunning) {
      ytdlp.kill('SIGTERM')
    }
    await new Promise<void>((resolve) => {
      fs.unlink(tmpFile, () => resolve())
    })
  }

  return {
    args: [
      '-re',
      '-i', 'pipe:0',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-profile:v', 'baseline',
      '-level', '3.1',
      '-c:a', 'aac',
      '-ar', '44100',
      '-b:a', '128k',
      '-f', 'mpegts',
      'pipe:1',
    ],
    stdinStream,
    cleanup,
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export async function resolveSource(source: Source): Promise<FfmpegSpawnConfig> {
  if (source.type === 'youtube') {
    return resolveYouTube(source)
  }
  return resolveIPTV(source)
}
