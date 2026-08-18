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
 *
 * `level` (default '4.2') é customizável pro caso de captura de tela: monitores
 * múltiplos fazem o gdigrab devolver um frame mais largo que 1080p (desktop
 * composto), e 4.2 tem um teto de macroblocos por frame que esse frame estoura
 * — achado real (ffmpeg): "frame MB size (206x68) > level limit (8704)" numa
 * captura de 3286x1080. IPTV/arquivo continuam em 4.2 (não mudam de largura).
 */
export function buildHlsOutputArgs(video: 'copy' | 'transcode', level = '4.2'): string[] {
  const videoArgs =
    video === 'copy'
      ? ['-c:v', 'copy']
      : [
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          // -pix_fmt yuv420p: força 4:2:0 — algumas fontes IPTV chegam em 4:2:2/4:4:4,
          // que o profile "high" rejeita (validado com ffmpeg real: "high profile doesn't support 4:4:4").
          '-pix_fmt', 'yuv420p',
          '-profile:v', 'high',
          '-level', level,
          '-maxrate', getMaxrate(),
          '-bufsize', getBufsize(),
          // Keyframe forçado a cada 2s (independente do fps/GOP da fonte) — sem isso
          // -hls_time 2 só corta em keyframes existentes e os segmentos saem do tamanho
          // do GOP default do libx264 (~8s), quebrando a sincronia alvo da Task 7.
          // Validado com ffmpeg real: sem isso, segmentos de 8.33s em vez de 2s.
          '-force_key_frames', 'expr:gte(t,n_forced*2)',
          '-sc_threshold', '0',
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
