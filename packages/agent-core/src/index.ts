import { createServer } from './ws/server.js'

const port = Number(process.env.PORT ?? 8080)
const server = createServer(port)

await new Promise<void>((resolve) => {
  server.httpServer.once('listening', resolve)
})

console.log(`agent-core listening on :${port}`)
