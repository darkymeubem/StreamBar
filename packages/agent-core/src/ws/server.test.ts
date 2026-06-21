import { describe, it, expect, afterEach } from 'vitest'
import http from 'node:http'
import { createServer } from './server.js'
import type { AgentCoreServer } from './server.js'

let server: AgentCoreServer | undefined

afterEach(async () => {
  if (server) {
    await server.close()
    server = undefined
  }
})

function httpGet(url: string): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf-8'),
        })
      })
    }).on('error', reject)
  })
}

function getPort(srv: AgentCoreServer): number {
  const addr = srv.httpServer.address()
  if (!addr || typeof addr === 'string') throw new Error('Unexpected address type')
  return addr.port
}

describe('createServer', () => {
  it('GET /api/status returns JSON with a status field', async () => {
    // Port 0 lets the OS pick a free port
    server = createServer(0)

    // Wait for the server to start listening
    await new Promise<void>((resolve) => {
      if (server!.httpServer.listening) {
        resolve()
      } else {
        server!.httpServer.once('listening', resolve)
      }
    })

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/api/status`)

    expect(statusCode).toBe(200)

    const parsed: unknown = JSON.parse(body)
    expect(parsed).toMatchObject({ status: expect.any(String) })
  })

  it('GET /api/status connectedTVs defaults to 0', async () => {
    server = createServer(0)

    await new Promise<void>((resolve) => {
      server!.httpServer.once('listening', resolve)
    })

    const port = getPort(server)
    const { body } = await httpGet(`http://127.0.0.1:${port}/api/status`)

    const parsed = JSON.parse(body) as { connectedTVs: number }
    expect(parsed.connectedTVs).toBe(0)
  })

  it('GET / returns 200 with HTML fallback when public/ does not exist', async () => {
    server = createServer(0)

    await new Promise<void>((resolve) => {
      server!.httpServer.once('listening', resolve)
    })

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/`)

    expect(statusCode).toBe(200)
    expect(body).toContain('Web Receiver not built yet')
  })
})
