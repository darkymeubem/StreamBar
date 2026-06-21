import { createServer } from './ws/server.js'
import { ffmpegManager } from './ffmpeg/manager.js'
import { broadcaster } from './ffmpeg/broadcaster.js'

const port = Number(process.env.PORT ?? 8080)
const server = createServer(port)

// Wire FFmpeg stdout chunks into the broadcaster fan-out
ffmpegManager.on('stdout', (chunk: Buffer) => {
  broadcaster.write(chunk)
})

await new Promise<void>((resolve) => {
  server.httpServer.once('listening', resolve)
})

console.log(`agent-core listening on :${port}`)

if (process.env.NODE_ENV === 'development') {
  console.log(
    '[dev] web-receiver HMR disponível em http://localhost:5173 — TVs podem apontar para lá durante o desenvolvimento',
  )
}

const shutdown = async (): Promise<void> => {
  await ffmpegManager.stop()
  await server.close()
  process.exit(0)
}
process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
