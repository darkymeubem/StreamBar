import { spawn } from 'node:child_process'
import path from 'node:path'
import { createServer } from './ws/server.js'
import { ffmpegManager } from './ffmpeg/manager.js'
import { startPotServer } from './ffmpeg/pot-server.js'
import { openBrowser } from './launcher.js'
import { getLanIp } from './net.js'

// Empacotado com pkg (StreamBar.exe): ffmpeg.exe/yt-dlp.exe vivem do lado do
// exe, não em node_modules — prepend a pasta do exe ao PATH pra os spawns
// ('ffmpeg', 'yt-dlp') resolverem sem caminho absoluto.
if ((process as NodeJS.Process & { pkg?: unknown }).pkg) {
  const exeDir = path.dirname(process.execPath)
  process.env['PATH'] = `${exeDir}${path.delimiter}${process.env['PATH'] ?? ''}`
}

// yt-dlp quebra com frequência quando o YouTube muda sua API — lição da V1
// (ver CLAUDE.md). Fire-and-forget: não atrasa o boot do servidor.
const ytdlpUpdate = spawn('yt-dlp', ['-U'])
ytdlpUpdate.stderr.on('data', (chunk: Buffer) => {
  console.error(`[yt-dlp -U] ${chunk.toString().trim()}`)
})
ytdlpUpdate.on('error', (err: Error) => {
  console.error(`[yt-dlp -U] falhou ao executar: ${err.message} — yt-dlp está instalado e no PATH?`)
})

// PO Token provider pro client 'mweb' do yt-dlp (ver ffmpeg/sources.ts e
// ffmpeg/pot-server.ts) — sem ele, fontes YouTube falham. Best-effort: se não
// estiver instalado, loga aviso e o resto do app sobe normal.
const potServer = startPotServer()

// Sem top-level await: o build empacotado (esbuild --format=cjs, pro pkg)
// não aceita — CJS não suporta await de nível superior.
async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? 8080)
  const server = createServer(port)

  await new Promise<void>((resolve) => {
    server.httpServer.once('listening', resolve)
  })

  const panelUrl = `http://localhost:${port}`
  const tvUrl = `http://${getLanIp()}:${port}/tv`
  console.log(`agent-core listening on :${port}`)
  console.log(`  Painel: ${panelUrl}`)
  console.log(`  TVs:    ${tvUrl}`)

  if (process.env.NODE_ENV === 'development') {
    console.log(
      '[dev] web-receiver HMR disponível em http://localhost:5173 — TVs podem apontar para lá durante o desenvolvimento',
    )
  } else {
    // Janela de console (não bandeja — ver design.md): título deixa claro como parar.
    process.title = 'StreamBar — feche esta janela para parar'
    openBrowser(panelUrl)
  }

  const shutdown = async (): Promise<void> => {
    await ffmpegManager.stop()
    potServer?.kill('SIGTERM')
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((err: Error) => {
  console.error(`[agent-core] falha fatal no boot: ${err.message}`)
  process.exit(1)
})
