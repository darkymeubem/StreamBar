import { spawn } from 'node:child_process'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { Source } from '../types/index.js'
import { buildHlsOutputArgs, prepareHlsDir } from '../hls/output.js'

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
      '-i', source.url,
      ...buildHlsOutputArgs('transcode'),
    ],
  }
}

// ---------------------------------------------------------------------------
// Local file resolver
// ---------------------------------------------------------------------------

function resolveFile(source: Source): FfmpegSpawnConfig {
  // -re: lê o arquivo em tempo real — sem isso o ffmpeg gera o HLS inteiro de uma vez
  return { args: ['-re', '-i', source.url, ...buildHlsOutputArgs('transcode')] }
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
  // Resolve direct CDN URL via yt-dlp (fast — just an API call, no download)
  const directUrl = await new Promise<string>((resolve, reject) => {
    const ytdlp = spawn('yt-dlp', [
      '-f', 'best[ext=mp4][vcodec^=avc1]/18/best[ext=mp4]/best',
      '--get-url',
      source.url,
    ])

    let stdout = ''
    ytdlp.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
    ytdlp.stderr.on('data', () => { /* suppress warnings */ })
    ytdlp.on('close', (code) => {
      // --get-url may return multiple lines (video + audio); take the first
      const url = stdout.trim().split('\n')[0]?.trim() ?? ''
      if (url.startsWith('http')) {
        resolve(url)
      } else {
        reject(new Error(`yt-dlp exited with code=${code} — check URL validity or run yt-dlp -U`))
      }
    })
    ytdlp.on('error', reject)
  })

  // FFmpeg downloads and remuxes directly from the CDN URL — no temp file
  return {
    args: [
      '-re',
      '-i', directUrl,
      ...buildHlsOutputArgs('copy'),
    ],
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export async function resolveSource(source: Source): Promise<FfmpegSpawnConfig> {
  prepareHlsDir()
  if (source.type === 'youtube') {
    return resolveYouTube(source)
  }
  if (source.type === 'file') {
    return resolveFile(source)
  }
  return resolveIPTV(source)
}
