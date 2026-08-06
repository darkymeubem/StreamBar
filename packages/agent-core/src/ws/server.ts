import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { WebSocketServer, WebSocket } from 'ws'
import type { ClientMessage, ServerMessage, SignageEvent, Source, StreamState } from '../types/index.js'
import { broadcaster } from '../ffmpeg/broadcaster.js'
import { ffmpegManager } from '../ffmpeg/manager.js'
import { hlsDir } from '../hls/output.js'
import { tvStore } from '../tv/store.js'
import { getMaxrate, setMaxrate, type Maxrate } from '../config.js'

const TV_ID_RE = /^[a-zA-Z0-9-]{1,64}$/
const SWEEP_INTERVAL_MS = 5_000
const VALID_MAXRATES: readonly Maxrate[] = ['8M', '5M', '3M']

/** Primeiro IPv4 de rede local não-interna — o que aparece no QR de instalação. */
function getLanIp(): string {
  const interfaces = os.networkInterfaces()
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] ?? []) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address
    }
  }
  return '127.0.0.1'
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
}

function serveStaticFile(
  res: http.ServerResponse,
  filePath: string,
): void {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { ...CORS_HEADERS, 'Content-Type': 'text/plain' })
      res.end('Not Found')
      return
    }
    const ext = path.extname(filePath).toLowerCase()
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
    res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': contentType })
    res.end(data)
  })
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    req.on('error', reject)
  })
}

export interface AgentCoreServer {
  httpServer: http.Server
  streamClients: Set<WebSocket>
  controlClients: Set<WebSocket>
  broadcastControl(event: SignageEvent): void
  close(): Promise<void>
}

export function createServer(port: number): AgentCoreServer {
  const streamClients = new Set<WebSocket>()
  const controlClients = new Set<WebSocket>()
  const panelClients = new Set<WebSocket>()

  // Resolve public dir relative to this file's location at runtime
  // In dist/ the structure is: dist/ws/server.js → public/ is at dist/../public
  // In src/ during dev: src/ws/server.ts → public/ is at packages/agent-core/public/
  const __filename = fileURLToPath(import.meta.url)
  const publicDir = path.resolve(
    path.dirname(__filename),
    '../../public',
  )
  // Manager control panel — shipped as a static file (not wiped by web-receiver build)
  const panelFile = path.resolve(
    path.dirname(__filename),
    '../../static/panel.html',
  )

  const httpServer = http.createServer(
    (req: http.IncomingMessage, res: http.ServerResponse) => {
      const url = req.url ?? '/'
      const method = req.method ?? 'GET'

      // Handle CORS preflight
      if (method === 'OPTIONS') {
        res.writeHead(204, CORS_HEADERS)
        res.end()
        return
      }

      // --- Manager control panel (raiz — o receiver das TVs mora em /tv) ---
      if ((url === '/' || url === '/index.html') && method === 'GET') {
        serveStaticFile(res, panelFile)
        return
      }

      // --- REST API routes ---
      if (url === '/api/status' && method === 'GET') {
        const src = ffmpegManager.getSource()
        const statusBody: import('../types/index.js').ServerStatus = {
          status: ffmpegManager.status(),
          connectedTVs: broadcaster.clientCount,
          ...(src !== null ? { source: src } : {}),
        }
        res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
        res.end(JSON.stringify(statusBody))
        return
      }

      if (url === '/api/source' && method === 'POST') {
        readBody(req)
          .then((raw) => {
            let parsed: unknown
            try {
              parsed = JSON.parse(raw)
            } catch {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Invalid JSON' }))
              return
            }
            if (
              typeof parsed !== 'object' ||
              parsed === null ||
              !('type' in parsed) ||
              !('url' in parsed)
            ) {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Missing required fields: type, url' }))
              return
            }
            const { type, url: sourceUrl } = parsed as Record<string, unknown>
            if (type !== 'iptv' && type !== 'youtube' && type !== 'file') {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'type must be iptv, youtube or file' }))
              return
            }
            if (typeof sourceUrl !== 'string' || sourceUrl.trim() === '') {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'url must be a non-empty string' }))
              return
            }
            const source: Source = { type, url: sourceUrl }
            // Fire-and-forget — do not await
            ffmpegManager.start(source).catch((err: Error) => {
              console.error(`[server] ffmpegManager.start error: ${err.message}`)
            })
            res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: true }))
          })
          .catch(() => {
            res.writeHead(500, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'Internal server error' }))
          })
        return
      }

      if (url === '/api/stop' && method === 'POST') {
        // Fire-and-forget — do not await
        ffmpegManager.stop().catch((err: Error) => {
          console.error(`[server] ffmpegManager.stop error: ${err.message}`)
        })
        res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
        return
      }

      if (url === '/api/signage' && method === 'POST') {
        readBody(req)
          .then((raw) => {
            let parsed: unknown
            try {
              parsed = JSON.parse(raw)
            } catch {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Invalid JSON' }))
              return
            }
            if (typeof parsed !== 'object' || parsed === null || !('action' in parsed)) {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Missing required field: action' }))
              return
            }
            const body = parsed as Record<string, unknown>
            const action = body['action']
            if (action !== 'show_promo' && action !== 'clear' && action !== 'ping') {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'action must be show_promo, clear, or ping' }))
              return
            }
            let event: SignageEvent
            if (action === 'show_promo') {
              const title = body['title']
              const description = body['description']
              if (typeof title !== 'string' || title.trim() === '') {
                res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'title must be a non-empty string' }))
                return
              }
              if (typeof description !== 'string' || description.trim() === '') {
                res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'description must be a non-empty string' }))
                return
              }
              const price = body['price']
              event = {
                action: 'show_promo',
                title,
                description,
                ...(typeof price === 'string' ? { price } : {}),
              }
            } else if (action === 'clear') {
              event = { action: 'clear' }
            } else {
              event = { action: 'ping' }
            }
            broadcastControl(event)
            res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: true }))
          })
          .catch(() => {
            res.writeHead(500, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'Internal server error' }))
          })
        return
      }

      // --- TV registry ---
      if (url === '/api/tvs' && method === 'GET') {
        res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
        res.end(JSON.stringify(tvStore.list()))
        return
      }

      const tvLiveMatch = /^\/api\/tv\/([^/]+)\/live$/.exec(url.split('?')[0] ?? '')
      if (tvLiveMatch && method === 'POST') {
        const tvId = tvLiveMatch[1] ?? ''
        if (!TV_ID_RE.test(tvId)) {
          res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'invalid TV id' }))
          return
        }
        readBody(req)
          .then((raw) => {
            let parsed: unknown
            try {
              parsed = JSON.parse(raw)
            } catch {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Invalid JSON' }))
              return
            }
            if (
              typeof parsed !== 'object' ||
              parsed === null ||
              typeof (parsed as Record<string, unknown>)['live'] !== 'boolean'
            ) {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'live must be a boolean' }))
              return
            }
            const { live } = parsed as { live: boolean }
            const ok = tvStore.setLive(tvId, live)
            if (!ok) {
              res.writeHead(404, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'TV not found or offline' }))
              return
            }
            broadcastState()
            res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: true }))
          })
          .catch(() => {
            res.writeHead(500, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'Internal server error' }))
          })
        return
      }

      // --- Setup (URL + QR de instalação) ---
      if (url === '/api/setup' && method === 'GET') {
        // Porta real do socket, não o argumento de createServer() — os dois
        // divergem quando port=0 (porta efêmera, ex. nos testes).
        const addr = httpServer.address()
        const actualPort = addr && typeof addr !== 'string' ? addr.port : port
        const tvUrl = `http://${getLanIp()}:${actualPort}/tv`
        QRCode.toDataURL(tvUrl)
          .then((qrDataUrl) => {
            res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ tvUrl, qrDataUrl }))
          })
          .catch(() => {
            res.writeHead(500, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'failed to generate QR code' }))
          })
        return
      }

      // --- Config (teto de bitrate) ---
      if (url === '/api/config' && method === 'POST') {
        readBody(req)
          .then((raw) => {
            let parsed: unknown
            try {
              parsed = JSON.parse(raw)
            } catch {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Invalid JSON' }))
              return
            }
            const maxrate = typeof parsed === 'object' && parsed !== null
              ? (parsed as Record<string, unknown>)['maxrate']
              : undefined
            if (typeof maxrate !== 'string' || !VALID_MAXRATES.includes(maxrate as Maxrate)) {
              res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'maxrate must be 8M, 5M or 3M' }))
              return
            }
            setMaxrate(maxrate as Maxrate)
            res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: true, maxrate: getMaxrate() }))
          })
          .catch(() => {
            res.writeHead(500, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'Internal server error' }))
          })
        return
      }

      // --- HLS segments/playlist ---
      if (url.startsWith('/hls/') && method === 'GET') {
        const name = decodeURIComponent(url.slice('/hls/'.length).split('?')[0] ?? '')
        const dir = path.resolve(hlsDir())
        const file = path.resolve(dir, name)
        if (!file.startsWith(dir + path.sep)) {
          res.writeHead(403, CORS_HEADERS)
          res.end()
          return
        }
        fs.readFile(file, (err, data) => {
          if (err) {
            res.writeHead(404, CORS_HEADERS)
            res.end()
            return
          }
          const isPlaylist = file.endsWith('.m3u8')
          res.writeHead(200, {
            ...CORS_HEADERS,
            'Content-Type': isPlaylist ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
            'Cache-Control': isPlaylist ? 'no-store' : 'no-cache',
          })
          res.end(data)
        })
        return
      }

      // --- Static file serving — receiver das TVs, só sob /tv ---
      if (method !== 'GET') {
        res.writeHead(405, CORS_HEADERS)
        res.end()
        return
      }

      if (!(url === '/tv' || url.startsWith('/tv/'))) {
        res.writeHead(404, { ...CORS_HEADERS, 'Content-Type': 'text/plain' })
        res.end('Not Found')
        return
      }

      const publicExists = fs.existsSync(publicDir)

      if (!publicExists) {
        // Minimal fallback page
        res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'text/html' })
        res.end(
          '<!DOCTYPE html><html><body><h1>Web Receiver not built yet</h1></body></html>',
        )
        return
      }

      // Resolve requested path under publicDir, com o prefixo /tv removido
      // (url é '/tv' ou começa com '/tv/', garantido pelo guard acima)
      const reqPath = url.split('?')[0] ?? '/tv'
      const withinTv = reqPath === '/tv' ? '' : reqPath.slice('/tv/'.length)
      let filePath = path.resolve(publicDir, withinTv === '' ? 'index.html' : withinTv)

      // Prevent path traversal
      if (!filePath.startsWith(path.resolve(publicDir))) {
        res.writeHead(403, CORS_HEADERS)
        res.end()
        return
      }

      // If directory, serve index.html
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html')
      }

      // SPA fallback: if file not found, serve index.html
      if (!fs.existsSync(filePath)) {
        filePath = path.join(publicDir, 'index.html')
      }

      serveStaticFile(res, filePath)
    },
  )

  // WebSocket server — noServer mode so we can route upgrades manually
  const wss = new WebSocketServer({ noServer: true })

  httpServer.on(
    'upgrade',
    (req: http.IncomingMessage, socket, head: Buffer) => {
      const url = req.url ?? '/'

      if (url === '/stream') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          // Broadcaster owns the client set and handles close/error cleanup
          broadcaster.addClient(ws)
          // Keep streamClients in sync for /api/status connectedTVs count
          streamClients.add(ws)
          ws.on('close', () => streamClients.delete(ws))
          ws.on('error', () => {
            ws.terminate()
            streamClients.delete(ws)
          })
        })
        return
      }

      if (url === '/control') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          controlClients.add(ws)
          ws.on('close', () => {
            controlClients.delete(ws)
            panelClients.delete(ws)
          })
          ws.on('error', () => {
            ws.terminate()
            controlClients.delete(ws)
            panelClients.delete(ws)
          })
          ws.on('message', (raw: Buffer) => {
            let msg: ClientMessage
            try {
              msg = JSON.parse(raw.toString()) as ClientMessage
            } catch {
              return
            }
            if (msg.kind === 'register') {
              tvStore.register(msg.id, msg.name, ws)
              broadcastState()
            } else if (msg.kind === 'heartbeat') {
              tvStore.heartbeat(msg.id)
            } else if (msg.kind === 'clock:ping') {
              const pong: ServerMessage = { kind: 'clock:pong', t0: msg.t0, server: Date.now() }
              ws.send(JSON.stringify(pong))
            } else if (msg.kind === 'panel:subscribe') {
              panelClients.add(ws)
              sendState(ws)
            }
          })
        })
        return
      }

      // Unknown WS path — destroy socket
      socket.destroy()
    },
  )

  function streamState(): StreamState {
    const src = ffmpegManager.getSource()
    return {
      status: ffmpegManager.status(),
      ...(src !== null ? { source: src } : {}),
    }
  }

  function sendState(ws: WebSocket): void {
    if (ws.readyState !== WebSocket.OPEN) return
    const msg: ServerMessage = { kind: 'state', tvs: tvStore.list(), stream: streamState() }
    ws.send(JSON.stringify(msg))
  }

  function broadcastState(): void {
    for (const client of panelClients) sendState(client)
  }

  function broadcastControl(event: SignageEvent): void {
    const msg: ServerMessage = { kind: 'signage', event }
    const payload = JSON.stringify(msg)
    for (const client of controlClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload)
      }
    }
  }

  const onFfmpegStatusChange = (): void => broadcastState()
  ffmpegManager.on('status-change', onFfmpegStatusChange)

  const sweepInterval = setInterval(() => tvStore.sweep(Date.now()), SWEEP_INTERVAL_MS)

  function close(): Promise<void> {
    return new Promise((resolve, reject) => {
      clearInterval(sweepInterval)
      ffmpegManager.off('status-change', onFfmpegStatusChange)

      // Close all WS clients
      for (const client of streamClients) client.terminate()
      for (const client of controlClients) client.terminate()
      streamClients.clear()
      controlClients.clear()
      panelClients.clear()

      wss.close((err) => {
        if (err) {
          reject(err)
          return
        }
        httpServer.close((err2) => {
          if (err2) reject(err2)
          else resolve()
        })
      })
    })
  }

  httpServer.listen(port)

  return { httpServer, streamClients, controlClients, broadcastControl, close }
}
