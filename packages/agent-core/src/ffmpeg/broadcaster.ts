import type { Readable } from 'node:stream'
import { WebSocket } from 'ws'

export class Broadcaster {
  private clients = new Set<WebSocket>()

  pipe(stdout: Readable): void {
    stdout.on('data', (chunk: Buffer) => {
      this.broadcast(chunk)
    })
    // 'end' and 'error' are intentionally not handled here —
    // FFmpegManager owns process lifecycle and handles restarts.
  }

  addClient(ws: WebSocket): void {
    this.clients.add(ws)
    ws.on('close', () => this.removeClient(ws))
    ws.on('error', () => this.removeClient(ws))
  }

  removeClient(ws: WebSocket): void {
    this.clients.delete(ws)
  }

  get clientCount(): number {
    return this.clients.size
  }

  write(chunk: Buffer): void {
    this.broadcast(chunk)
  }

  private broadcast(chunk: Buffer): void {
    const MAX_BUFFERED = 5 * 1024 * 1024 // 5 MB — terminate stalled clients
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        if (client.bufferedAmount > MAX_BUFFERED) {
          client.terminate() // drop stalled / slow client
        } else {
          client.send(chunk)
        }
      }
    }
  }
}

export const broadcaster = new Broadcaster()
