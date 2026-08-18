import { spawn, ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// YouTube passou a exigir PO Token (proof-of-origin) pra liberar download real
// de mídia em quase todo client (achado real, 2026-08 — ver sources.ts). O
// client 'mweb' que usamos só funciona com esse servidor local rodando: ele
// resolve o desafio BotGuard e serve tokens pro plugin do yt-dlp em :4416.
// Instalação é manual/externa (ver SETUP.md — mesmo padrão de ffmpeg/yt-dlp),
// não vendorizada no repo: tem dependência nativa (canvas) pesada demais pra
// versionar. Sem o servidor rodando, fontes YouTube falham com PO Token
// ausente; IPTV e arquivo local seguem funcionando normalmente.
const DEFAULT_DIR = path.join(os.homedir(), 'bgutil-ytdlp-pot-provider', 'server')
const POT_SERVER_DIR = process.env['POT_SERVER_DIR'] ?? DEFAULT_DIR
const ENTRY_POINT = path.join(POT_SERVER_DIR, 'build', 'main.js')

/**
 * Sobe o bgutil-ytdlp-pot-provider como child process, best-effort — se não
 * estiver instalado, loga um aviso claro e segue o boot sem ele (não é fatal;
 * só fontes YouTube ficam indisponíveis). Ver SETUP.md pra instalar.
 */
export function startPotServer(): ChildProcess | null {
  if (!fs.existsSync(ENTRY_POINT)) {
    console.warn(
      `[pot-server] não encontrado em ${ENTRY_POINT} — fontes YouTube vão falhar por PO Token ausente. ` +
        'Instale seguindo a seção "yt-dlp" do SETUP.md (bgutil-ytdlp-pot-provider).',
    )
    return null
  }

  const proc = spawn('node', [ENTRY_POINT], { cwd: POT_SERVER_DIR })

  proc.stdout.on('data', (chunk: Buffer) => {
    console.log(`[pot-server] ${chunk.toString().trim()}`)
  })
  proc.stderr.on('data', (chunk: Buffer) => {
    console.error(`[pot-server] ${chunk.toString().trim()}`)
  })
  proc.on('error', (err: Error) => {
    console.error(`[pot-server] falhou ao executar: ${err.message}`)
  })
  proc.on('close', (code, signal) => {
    if (code !== 0 && code !== null) {
      console.error(`[pot-server] encerrou inesperadamente — code=${code} signal=${signal}`)
    }
  })

  return proc
}
