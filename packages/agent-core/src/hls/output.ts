import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { getMaxrate, getBufsize } from '../config.js'

export function hlsDir(): string {
  return path.join(os.tmpdir(), 'streambar-hls')
}

/** Recria o diretório vazio antes de cada transmissão (segmentos velhos fora). */
export function prepareHlsDir(): void {
  fs.rmSync(hlsDir(), { recursive: true, force: true })
  fs.mkdirSync(hlsDir(), { recursive: true })
}

/**
 * Args de SAÍDA do ffmpeg para HLS.
 * 'copy'      → fonte já é H.264 dentro do teto (YouTube avc1): sem transcodificar.
 * 'transcode' → IPTV/desconhecido: libx264 high@4.2 aguenta 1080p60 (RNF5).
 */
export function buildHlsOutputArgs(video: 'copy' | 'transcode'): string[] {
  const videoArgs =
    video === 'copy'
      ? ['-c:v', 'copy']
      : [
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-profile:v', 'high',
          '-level', '4.2',
          '-maxrate', getMaxrate(),
          '-bufsize', getBufsize(),
        ]
  return [
    ...videoArgs,
    '-c:a', 'aac', '-ar', '44100', '-b:a', '128k',
    '-f', 'hls',
    '-hls_time', '2',
    '-hls_list_size', '6',
    '-hls_flags', 'delete_segments+independent_segments',
    path.join(hlsDir(), 'live.m3u8'),
  ]
}
