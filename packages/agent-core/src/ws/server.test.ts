import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { createServer } from './server.js'
import type { AgentCoreServer } from './server.js'
import { ffmpegManager } from '../ffmpeg/manager.js'
import { hlsDir } from '../hls/output.js'
import { tvStore } from '../tv/store.js'

// Mock ffmpegManager so tests don't spawn real ffmpeg processes.
// Real EventEmitter base so server.ts's .on('status-change', ...)/.off(...) wiring works.
vi.mock('../ffmpeg/manager.js', () => {
  const manager = Object.assign(new EventEmitter(), {
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    status: vi.fn().mockReturnValue('idle'),
    getSource: vi.fn().mockReturnValue(null),
  })
  return { ffmpegManager: manager, FFmpegManager: vi.fn() }
})

// Mock tvStore so tests don't touch the real singleton or disk
vi.mock('../tv/store.js', () => {
  const store = {
    register: vi.fn(),
    heartbeat: vi.fn(),
    list: vi.fn().mockReturnValue([]),
    setLive: vi.fn().mockReturnValue(true),
    sweep: vi.fn(),
  }
  return { tvStore: store, TvStore: vi.fn() }
})

let server: AgentCoreServer | undefined

afterEach(async () => {
  if (server) {
    await server.close()
    server = undefined
  }
})

function httpGet(
  url: string,
): Promise<{ statusCode: number; body: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf-8'),
          headers: res.headers,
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

function httpPost(
  url: string,
  body: string,
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url)
    const options: http.RequestOptions = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    }
    const req = http.request(options, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf-8'),
        })
      })
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

function waitListening(srv: AgentCoreServer): Promise<void> {
  return new Promise<void>((resolve) => {
    if (srv.httpServer.listening) {
      resolve()
    } else {
      srv.httpServer.once('listening', resolve)
    }
  })
}

describe('createServer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset mocks to defaults
    vi.mocked(ffmpegManager.status).mockReturnValue('idle')
    vi.mocked(ffmpegManager.getSource).mockReturnValue(null)
    vi.mocked(ffmpegManager.start).mockResolvedValue(undefined)
    vi.mocked(ffmpegManager.stop).mockResolvedValue(undefined)
    vi.mocked(tvStore.list).mockReturnValue([])
    vi.mocked(tvStore.setLive).mockReturnValue(true)
  })

  it('GET /api/status returns JSON with a status field', async () => {
    // Port 0 lets the OS pick a free port
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/api/status`)

    expect(statusCode).toBe(200)

    const parsed: unknown = JSON.parse(body)
    expect(parsed).toMatchObject({ status: expect.any(String) })
  })

  it('GET /api/status connectedTVs defaults to 0', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { body } = await httpGet(`http://127.0.0.1:${port}/api/status`)

    const parsed = JSON.parse(body) as { connectedTVs: number }
    expect(parsed.connectedTVs).toBe(0)
  })

  it('GET /api/status returns full ServerStatus shape', async () => {
    vi.mocked(ffmpegManager.status).mockReturnValue('streaming')
    vi.mocked(ffmpegManager.getSource).mockReturnValue({ type: 'iptv', url: 'udp://239.0.0.1:1234' })
    // connectedTVs conta só as online — Task 10 trocou a fonte (o fan-out WS legado
    // do multicast v1, removido) pro tvStore
    vi.mocked(tvStore.list).mockReturnValue([
      { id: 'tv-1', name: 'A', online: true, live: true, lastSeen: 1 },
      { id: 'tv-2', name: 'B', online: true, live: true, lastSeen: 1 },
      { id: 'tv-3', name: 'C', online: true, live: true, lastSeen: 1 },
      { id: 'tv-4', name: 'D (offline)', online: false, live: false, lastSeen: 1 },
    ])

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/api/status`)

    expect(statusCode).toBe(200)
    const parsed = JSON.parse(body) as Record<string, unknown>
    expect(parsed).toMatchObject({
      status: 'streaming',
      connectedTVs: 3,
      source: { type: 'iptv', url: 'udp://239.0.0.1:1234' },
    })
  })

  it('GET /api/status omits source when idle', async () => {
    vi.mocked(ffmpegManager.getSource).mockReturnValue(null)

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { body } = await httpGet(`http://127.0.0.1:${port}/api/status`)

    const parsed = JSON.parse(body) as Record<string, unknown>
    expect(parsed).not.toHaveProperty('source')
  })

  it('GET / serves the manager control panel HTML (painel na raiz — Task 9)', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/`)

    expect(statusCode).toBe(200)
    expect(body).toContain('Painel do Gerente')
  })

  it('GET /tv returns 200 with HTML fallback when public/ does not exist', async () => {
    const existsSpy = vi.spyOn(fs, 'existsSync').mockReturnValue(false)

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/tv`)

    expect(statusCode).toBe(200)
    expect(body).toContain('Web Receiver not built yet')

    existsSpy.mockRestore()
  })

  it('GET /rota-desconhecida retorna 404 (nem painel nem /tv)', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpGet(`http://127.0.0.1:${port}/rota-desconhecida`)

    expect(statusCode).toBe(404)
  })

  // --- /hls/* ---

  it('serve playlist HLS com no-store', async () => {
    fs.mkdirSync(hlsDir(), { recursive: true })
    fs.writeFileSync(path.join(hlsDir(), 'live.m3u8'), '#EXTM3U\n')

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body, headers } = await httpGet(`http://127.0.0.1:${port}/hls/live.m3u8`)

    expect(statusCode).toBe(200)
    expect(body).toBe('#EXTM3U\n')
    expect(headers['cache-control']).toBe('no-store')
    expect(headers['content-type']).toBe('application/vnd.apple.mpegurl')
  })

  it('serve segmento .ts com no-cache', async () => {
    fs.mkdirSync(hlsDir(), { recursive: true })
    fs.writeFileSync(path.join(hlsDir(), 'seg0.ts'), 'fake-ts-data')

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, headers } = await httpGet(`http://127.0.0.1:${port}/hls/seg0.ts`)

    expect(statusCode).toBe(200)
    expect(headers['cache-control']).toBe('no-cache')
    expect(headers['content-type']).toBe('video/mp2t')
  })

  it('404 quando o arquivo HLS não existe', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpGet(`http://127.0.0.1:${port}/hls/nao-existe.m3u8`)

    expect(statusCode).toBe(404)
  })

  it('bloqueia path traversal em /hls', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpGet(`http://127.0.0.1:${port}/hls/..%2f..%2fetc%2fpasswd`)

    expect(statusCode).toBe(403)
  })

  // --- POST /api/source ---

  it('POST /api/source with valid IPTV source returns 200 { ok: true } and calls ffmpegManager.start', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      JSON.stringify({ type: 'iptv', url: 'udp://239.0.0.1:1234' }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
    expect(ffmpegManager.start).toHaveBeenCalledWith({ type: 'iptv', url: 'udp://239.0.0.1:1234' })
  })

  it('POST /api/source with valid YouTube source returns 200 { ok: true }', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      JSON.stringify({ type: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
    expect(ffmpegManager.start).toHaveBeenCalledOnce()
  })

  it('POST /api/source with invalid JSON body returns 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      'not-json',
    )

    expect(statusCode).toBe(400)
    expect(JSON.parse(body)).toMatchObject({ error: 'Invalid JSON' })
    expect(ffmpegManager.start).not.toHaveBeenCalled()
  })

  it('POST /api/source with invalid type returns 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      JSON.stringify({ type: 'hls', url: 'http://example.com/stream.m3u8' }),
    )

    expect(statusCode).toBe(400)
    const parsed = JSON.parse(body) as Record<string, unknown>
    expect(parsed).toHaveProperty('error')
    expect(ffmpegManager.start).not.toHaveBeenCalled()
  })

  it('POST /api/source with empty url returns 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      JSON.stringify({ type: 'iptv', url: '' }),
    )

    expect(statusCode).toBe(400)
    expect(ffmpegManager.start).not.toHaveBeenCalled()
  })

  it('POST /api/source with type screen and empty url returns 200 (Tela do PC não exige URL)', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      JSON.stringify({ type: 'screen', url: '' }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
    expect(ffmpegManager.start).toHaveBeenCalledWith({ type: 'screen', url: '' })
  })

  it('POST /api/source with type screen and missing url still returns 400 (campo obrigatório, mesmo vazio)', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/source`,
      JSON.stringify({ type: 'screen' }),
    )

    expect(statusCode).toBe(400)
    expect(ffmpegManager.start).not.toHaveBeenCalled()
  })

  // --- POST /api/stop ---

  it('POST /api/stop returns 200 { ok: true } and calls ffmpegManager.stop', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(`http://127.0.0.1:${port}/api/stop`, '')

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
    expect(ffmpegManager.stop).toHaveBeenCalledOnce()
  })

  // --- POST /api/signage ---

  it('POST /api/signage with show_promo calls broadcastControl', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    // Connect a WS control client to capture the broadcast
    const received: string[] = []
    const { WebSocket: WS } = await import('ws')
    const wsClient = new WS(`ws://127.0.0.1:${port}/control`)
    await new Promise<void>((resolve) => wsClient.on('open', resolve))
    wsClient.on('message', (data) => received.push(data.toString()))

    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/signage`,
      JSON.stringify({ action: 'show_promo', title: 'Happy Hour', description: 'Beer R$5' }),
    )

    // Give the message a tick to arrive
    await new Promise<void>((resolve) => setTimeout(resolve, 50))

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
    expect(received).toHaveLength(1)
    expect(JSON.parse(received[0]!)).toMatchObject({
      kind: 'signage',
      event: { action: 'show_promo', title: 'Happy Hour', description: 'Beer R$5' },
    })

    wsClient.close()
  })

  it('POST /api/signage with invalid action returns 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/signage`,
      JSON.stringify({ action: 'unknown' }),
    )

    expect(statusCode).toBe(400)
    expect(JSON.parse(body)).toMatchObject({ error: expect.any(String) })
  })

  it('POST /api/signage with show_promo missing title returns 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/signage`,
      JSON.stringify({ action: 'show_promo', description: 'No title here' }),
    )

    expect(statusCode).toBe(400)
  })

  it('POST /api/signage with clear returns 200', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/signage`,
      JSON.stringify({ action: 'clear' }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
  })

  it('POST /api/signage with ping returns 200', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/signage`,
      JSON.stringify({ action: 'ping' }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
  })

  // --- TV registry (Task 5) ---

  it('GET /api/tvs retorna a lista do tvStore', async () => {
    vi.mocked(tvStore.list).mockReturnValue([
      { id: 'tv-1', name: 'Balcão', online: true, live: true, lastSeen: 123 },
    ])

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/api/tvs`)

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual([
      { id: 'tv-1', name: 'Balcão', online: true, live: true, lastSeen: 123 },
    ])
  })

  it('POST /api/tv/:id/live com id válido chama tvStore.setLive e retorna 200', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/tv/tv-1/live`,
      JSON.stringify({ live: false }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true })
    expect(tvStore.setLive).toHaveBeenCalledWith('tv-1', false)
  })

  it('POST /api/tv/:id/live com id inválido (fora de [a-zA-Z0-9-]) retorna 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    // '!' não é permitido por TV_ID_RE — continua um único segmento de path,
    // então testa a validação do regex e não a normalização de path do URL.
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/tv/tv!1/live`,
      JSON.stringify({ live: true }),
    )

    expect(statusCode).toBe(400)
  })

  it('POST /api/tv/:id/live com TV offline retorna 404', async () => {
    vi.mocked(tvStore.setLive).mockReturnValue(false)

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/tv/tv-desconhecida/live`,
      JSON.stringify({ live: true }),
    )

    expect(statusCode).toBe(404)
  })

  it('POST /api/tv/:id/live com corpo inválido retorna 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/tv/tv-1/live`,
      JSON.stringify({ live: 'not-a-boolean' }),
    )

    expect(statusCode).toBe(400)
  })

  // --- /control ClientMessage handling (Task 5) ---

  it('WS /control: register chama tvStore.register', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { WebSocket: WS } = await import('ws')
    const wsClient = new WS(`ws://127.0.0.1:${port}/control`)
    await new Promise<void>((resolve) => wsClient.on('open', resolve))

    wsClient.send(JSON.stringify({ kind: 'register', id: 'tv-1', name: 'Balcão' }))
    await new Promise<void>((resolve) => setTimeout(resolve, 50))

    expect(tvStore.register).toHaveBeenCalledWith('tv-1', 'Balcão', expect.anything())
    wsClient.close()
  })

  it('WS /control: heartbeat chama tvStore.heartbeat', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { WebSocket: WS } = await import('ws')
    const wsClient = new WS(`ws://127.0.0.1:${port}/control`)
    await new Promise<void>((resolve) => wsClient.on('open', resolve))

    wsClient.send(JSON.stringify({ kind: 'heartbeat', id: 'tv-1' }))
    await new Promise<void>((resolve) => setTimeout(resolve, 50))

    expect(tvStore.heartbeat).toHaveBeenCalledWith('tv-1')
    wsClient.close()
  })

  it('WS /control: clock:ping responde clock:pong com o mesmo t0', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { WebSocket: WS } = await import('ws')
    const wsClient = new WS(`ws://127.0.0.1:${port}/control`)
    await new Promise<void>((resolve) => wsClient.on('open', resolve))

    const received: string[] = []
    wsClient.on('message', (data) => received.push(data.toString()))
    wsClient.send(JSON.stringify({ kind: 'clock:ping', t0: 42 }))
    await new Promise<void>((resolve) => setTimeout(resolve, 50))

    expect(received).toHaveLength(1)
    const pong = JSON.parse(received[0]!) as { kind: string; t0: number; server: number }
    expect(pong).toMatchObject({ kind: 'clock:pong', t0: 42 })
    expect(pong.server).toBeGreaterThan(0)
    wsClient.close()
  })

  it('WS /control: panel:subscribe recebe state imediatamente', async () => {
    vi.mocked(tvStore.list).mockReturnValue([
      { id: 'tv-1', name: 'Balcão', online: true, live: true, lastSeen: 1 },
    ])
    vi.mocked(ffmpegManager.status).mockReturnValue('streaming')

    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { WebSocket: WS } = await import('ws')
    const wsClient = new WS(`ws://127.0.0.1:${port}/control`)
    await new Promise<void>((resolve) => wsClient.on('open', resolve))

    const received: string[] = []
    wsClient.on('message', (data) => received.push(data.toString()))
    wsClient.send(JSON.stringify({ kind: 'panel:subscribe' }))
    await new Promise<void>((resolve) => setTimeout(resolve, 50))

    expect(received).toHaveLength(1)
    const state = JSON.parse(received[0]!) as {
      kind: string
      tvs: unknown[]
      stream: { status: string }
    }
    expect(state.kind).toBe('state')
    expect(state.tvs).toEqual([{ id: 'tv-1', name: 'Balcão', online: true, live: true, lastSeen: 1 }])
    expect(state.stream.status).toBe('streaming')
    wsClient.close()
  })

  // --- Task 9: painel na raiz, /api/setup, /api/config, /tv ---

  it('GET /api/setup retorna tvUrl com IP LAN e qrDataUrl em data:image/png', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpGet(`http://127.0.0.1:${port}/api/setup`)

    expect(statusCode).toBe(200)
    const parsed = JSON.parse(body) as { tvUrl: string; qrDataUrl: string }
    expect(parsed.tvUrl).toMatch(new RegExp(`^http://[\\d.]+:${port}/tv$`))
    expect(parsed.qrDataUrl.startsWith('data:image/png')).toBe(true)
  })

  it('POST /api/config com maxrate válido retorna 200 e aplica', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode, body } = await httpPost(
      `http://127.0.0.1:${port}/api/config`,
      JSON.stringify({ maxrate: '5M' }),
    )

    expect(statusCode).toBe(200)
    expect(JSON.parse(body)).toEqual({ ok: true, maxrate: '5M' })
  })

  it('POST /api/config com maxrate inválido retorna 400', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpPost(
      `http://127.0.0.1:${port}/api/config`,
      JSON.stringify({ maxrate: '99M' }),
    )

    expect(statusCode).toBe(400)
  })

  it('GET /tv/ (com barra) também serve o index.html do receiver', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpGet(`http://127.0.0.1:${port}/tv/`)

    expect(statusCode).toBe(200)
  })

  it('GET /tv/algum-asset-inexistente cai no SPA fallback (200, index.html)', async () => {
    server = createServer(0)
    await waitListening(server)

    const port = getPort(server)
    const { statusCode } = await httpGet(`http://127.0.0.1:${port}/tv/algum-asset-inexistente.js`)

    expect(statusCode).toBe(200)
  })
})
