import { spawn } from 'node:child_process'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { Source } from '../types/index.js'
import { buildHlsOutputArgs, prepareHlsDir } from '../hls/output.js'
import { createFollowReader } from './follow-reader.js'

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
// YouTube resolver — yt-dlp download-to-file + follow-reader (D5)
//
// Nunca usa `--get-url`/CDN direto: o link expira e o YouTube pode estrangular
// (SABR throttling) uma conexão de player, truncando vídeos longos. Baixar
// pra arquivo com yt-dlp roda em velocidade real (sem estrangulamento) e o
// follow-reader ("tail -f" nativo) garante que o ffmpeg nunca veja EOF
// prematuro enquanto o download ainda está em andamento — só corte real de
// verdade quando o download termina.
// ---------------------------------------------------------------------------

/**
 * Espera o arquivo ter pelo menos HEAD_START_BYTES (ou o download terminar
 * com algum dado) antes de liberar o ffmpeg pra começar — evita começar a
 * transmitir com buffer insuficiente e imediatamente ficar sem dado.
 */
function waitForHeadStart(file: string, isDownloading: () => boolean): Promise<void> {
  const startedAt = Date.now()
  return new Promise((resolve, reject) => {
    const poll = (): void => {
      let size = 0
      try {
        size = fs.statSync(file).size
      } catch {
        size = 0
      }
      const downloadDone = !isDownloading()

      if (size >= HEAD_START_BYTES || (downloadDone && size > 0)) {
        resolve()
        return
      }
      if (downloadDone && size === 0) {
        reject(new Error('yt-dlp produced no data'))
        return
      }
      if (Date.now() - startedAt > HEAD_START_TIMEOUT_MS) {
        reject(new Error(`head-start timeout (${HEAD_START_TIMEOUT_MS}ms) — insufficient buffer`))
        return
      }
      setTimeout(poll, HEAD_START_POLL_MS)
    }
    poll()
  })
}

async function resolveYouTube(source: Source): Promise<FfmpegSpawnConfig> {
  const tmpFile = path.join(os.tmpdir(), `streambar-yt-${Date.now()}.mp4`)

  const ytdlp = spawn(
    'yt-dlp',
    [
      // YouTube passou a exigir PO Token (proof-of-origin) pra liberar o
      // download real de mídia em quase todo client — sem isso o client
      // default (android_vr) dá 403 mesmo com yt-dlp atualizado (achado
      // real, 2026-08). 'mweb' é o único client que: (a) o provider de PO
      // Token local (bgutil-ytdlp-pot-provider, ver SETUP.md) sabe gerar
      // token pra ele, e (b) não cai no muro do SABR-only que o client
      // 'web' tomou. Exige o provider rodando em :4416 — sem ele, mweb
      // falha por PO Token ausente igual os outros.
      '--extractor-args', 'youtube:player_client=mweb',
      // Assinatura/"n challenge" do player da mweb exige resolver JS —
      // usa o node do PATH (mesmo runtime do agent-core, sem binário extra).
      '--js-runtimes', 'node',
      '-f', 'best[ext=mp4][vcodec^=avc1]/18/best[ext=mp4]/best',
      '--no-part',
      '-o', tmpFile,
      source.url,
    ],
    { cwd: os.tmpdir() },
  )

  // yt-dlp é barulhento em stderr (warnings de formato, progresso) mesmo em
  // execuções bem-sucedidas — por isso não logamos linha a linha. Mas guardamos
  // as últimas linhas pra despejar no close handler quando falhar de verdade;
  // sem isso, um exit code != 0 não dizia *por que* (ex.: extractor quebrado,
  // vídeo indisponível, geo-bloqueio).
  const STDERR_TAIL_LINES = 20
  const stderrTail: string[] = []
  let stderrBuf = ''

  let ytdlpAlive = true
  ytdlp.on('close', (code) => {
    ytdlpAlive = false
    if (code !== 0 && code !== null) {
      const tail = stderrTail.join('\n')
      console.error(`[sources] yt-dlp exited with code=${code} — run yt-dlp -U if this persists`)
      if (tail) console.error(`[sources] yt-dlp stderr (últimas ${stderrTail.length} linhas):\n${tail}`)
    }
  })
  ytdlp.on('error', (err: Error) => {
    ytdlpAlive = false
    console.error(`[sources] yt-dlp spawn error: ${err.message}`)
  })
  ytdlp.stderr.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString()
    const lines = stderrBuf.split('\n')
    stderrBuf = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      stderrTail.push(line)
      if (stderrTail.length > STDERR_TAIL_LINES) stderrTail.shift()
    }
  })

  const killYtdlpAndUnlink = async (): Promise<void> => {
    if (ytdlpAlive) ytdlp.kill('SIGTERM')
    await fs.promises.unlink(tmpFile).catch(() => { /* best-effort — file may not exist yet */ })
  }

  try {
    await waitForHeadStart(tmpFile, () => ytdlpAlive)
  } catch (err) {
    // Sem isso o yt-dlp e o arquivo parcial ficariam órfãos — ninguém mais vai
    // chamar cleanup() porque resolveSource nunca chegou a devolver um config.
    await killYtdlpAndUnlink()
    throw err
  }

  return {
    // -re não é mais necessário aqui: quem dá o ritmo agora é a própria saída
    // HLS (-hls_time), não mais o multicast/pipe:1 direto da V1.
    args: ['-i', 'pipe:0', ...buildHlsOutputArgs('copy')],
    stdinStream: createFollowReader(tmpFile, () => ytdlpAlive),
    cleanup: killYtdlpAndUnlink,
  }
}

// ---------------------------------------------------------------------------
// Screen capture resolver — gdigrab (vídeo) + dshow (áudio via driver virtual)
//
// Sem processo auxiliar próprio (diferente de resolveYouTube): gdigrab/dshow já
// são inputs nativos do ffmpeg, então os args entram direto no processo
// principal — mesmo padrão de resolveIPTV/resolveFile (D1, design.md).
//
// Áudio é obrigatório (decisão de produto — RF8 do spec): exige o dispositivo
// dshow virtual-audio-capturer (driver "screen-capture-recorder", ver
// README.md). O preflight abaixo confirma que ele existe ANTES de devolver o
// config — se não existir, lança aqui, antes de qualquer spawn('ffmpeg', ...)
// do processo principal, então nunca entra no watchdog de restart de
// manager.ts (D2/D3, design.md) — evita mascarar um problema de instalação
// atrás de um crash-loop.
// ---------------------------------------------------------------------------

const SCREEN_AUDIO_DEVICE = 'virtual-audio-capturer'

/**
 * `-list_devices true -f dshow -i dummy` sempre sai com código != 0 — é
 * comportamento normal do ffmpeg pra esse flag, não indica falha. Por isso
 * lemos o stderr acumulado no 'close' em vez do exit code.
 */
function listDshowDevices(): Promise<string> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'])
    let stderr = ''
    proc.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    proc.on('close', () => resolve(stderr))
    proc.on('error', () => resolve(''))
  })
}

async function resolveScreen(): Promise<FfmpegSpawnConfig> {
  const devices = await listDshowDevices()
  if (!devices.includes(SCREEN_AUDIO_DEVICE)) {
    throw new Error(
      `Dispositivo de áudio virtual "${SCREEN_AUDIO_DEVICE}" não encontrado. ` +
      'Instale o driver screen-capture-recorder (ver README.md, seção "Tela do PC ' +
      'como fonte") e tente novamente.',
    )
  }
  return {
    args: [
      '-f', 'gdigrab',
      '-framerate', '30',
      '-use_wallclock_as_timestamps', '1', // gdigrab e dshow são relógios independentes — sem isso, áudio deriva do vídeo (D5)
      '-i', 'desktop',
      '-f', 'dshow',
      '-use_wallclock_as_timestamps', '1',
      '-i', `audio=${SCREEN_AUDIO_DEVICE}`,
      '-map', '0:v:0',
      '-map', '1:a:0',
      // gdigrab e dshow abrem em instantes diferentes (achado real: dshow leva
      // ~0.6s a mais pra inicializar que gdigrab) e dshow entrega áudio em
      // lotes, não amostra a amostra — mesmo com -use_wallclock_as_timestamps
      // nos dois, o encoder AAC via DTS não-monotônico o tempo todo ("Queue
      // input is backward in time"). aresample=async absorve esse offset/jitter
      // antes do encoder; first_pts=0 realinha o início dos dois streams.
      '-af', 'aresample=async=1:min_hard_comp=0.100000:first_pts=0',
      // -level 5.1: desktop composto (múltiplos monitores) pode sair mais largo
      // que 1080p e estourar o teto de macroblocos do 4.2 padrão — achado real
      // (ffmpeg): "frame MB size (206x68) > level limit (8704)" numa captura de
      // 3286x1080. IPTV/arquivo continuam em 4.2 (buildHlsOutputArgs default).
      ...buildHlsOutputArgs('transcode', '5.1'),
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
  if (source.type === 'screen') {
    return resolveScreen()
  }
  return resolveIPTV(source)
}
