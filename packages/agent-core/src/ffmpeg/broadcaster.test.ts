import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Readable } from 'node:stream'
import { WebSocket } from 'ws'

// ---------------------------------------------------------------------------
// We import the class (not singleton) so each test gets a fresh instance
// ---------------------------------------------------------------------------
const { Broadcaster } = await import('./broadcaster.js')

// ---------------------------------------------------------------------------
// Mock WebSocket client factory
// ---------------------------------------------------------------------------
function makeMockClient(bufferedAmount = 0): {
  readyState: number
  bufferedAmount: number
  send: ReturnType<typeof vi.fn>
  terminate: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
} {
  return {
    readyState: WebSocket.OPEN,
    bufferedAmount,
    send: vi.fn(),
    terminate: vi.fn(),
    on: vi.fn(),
  }
}

// Helper: create a Readable that emits the given chunks then ends
function makeReadable(chunks: Buffer[]): Readable {
  let i = 0
  return new Readable({
    read() {
      if (i < chunks.length) {
        this.push(chunks[i++])
      } else {
        this.push(null)
      }
    },
  })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Broadcaster', () => {
  let broadcaster: InstanceType<typeof Broadcaster>

  beforeEach(() => {
    broadcaster = new Broadcaster()
  })

  it('distributes each chunk to all connected clients', async () => {
    const chunk1 = Buffer.from('chunk-one')
    const chunk2 = Buffer.from('chunk-two')
    const chunk3 = Buffer.from('chunk-three')

    const clientA = makeMockClient()
    const clientB = makeMockClient()

    // Add both clients — cast to WebSocket so addClient is satisfied
    broadcaster.addClient(clientA as unknown as WebSocket)
    broadcaster.addClient(clientB as unknown as WebSocket)

    expect(broadcaster.clientCount).toBe(2)

    // Pipe a readable that emits 3 chunks
    const readable = makeReadable([chunk1, chunk2, chunk3])
    broadcaster.pipe(readable)

    // Wait for the readable to finish emitting
    await new Promise<void>((resolve) => readable.on('end', resolve))

    // Both clients must have received all 3 chunks
    expect(clientA.send).toHaveBeenCalledTimes(3)
    expect(clientB.send).toHaveBeenCalledTimes(3)

    expect(clientA.send).toHaveBeenNthCalledWith(1, chunk1)
    expect(clientA.send).toHaveBeenNthCalledWith(2, chunk2)
    expect(clientA.send).toHaveBeenNthCalledWith(3, chunk3)

    expect(clientB.send).toHaveBeenNthCalledWith(1, chunk1)
    expect(clientB.send).toHaveBeenNthCalledWith(2, chunk2)
    expect(clientB.send).toHaveBeenNthCalledWith(3, chunk3)
  })

  it('does not send to clients whose readyState is not OPEN', async () => {
    const chunk = Buffer.from('hello')

    const openClient = makeMockClient()
    const closedClient = { ...makeMockClient(), readyState: WebSocket.CLOSED }

    broadcaster.addClient(openClient as unknown as WebSocket)
    broadcaster.addClient(closedClient as unknown as WebSocket)

    const readable = makeReadable([chunk])
    broadcaster.pipe(readable)

    await new Promise<void>((resolve) => readable.on('end', resolve))

    expect(openClient.send).toHaveBeenCalledTimes(1)
    expect(closedClient.send).not.toHaveBeenCalled()
  })

  it('removes client on close event', () => {
    const client = makeMockClient()
    broadcaster.addClient(client as unknown as WebSocket)

    expect(broadcaster.clientCount).toBe(1)

    // Simulate the 'close' event being fired
    // on() was called by addClient; find the close handler and invoke it
    const closeCall = (client.on as ReturnType<typeof vi.fn>).mock.calls.find(
      (c: unknown[]) => c[0] === 'close',
    )
    expect(closeCall).toBeDefined()
    const closeHandler = closeCall![1] as () => void
    closeHandler()

    expect(broadcaster.clientCount).toBe(0)
  })

  it('write() method fans out a chunk to all clients (production event-driven path)', () => {
    // This test exercises the path used in index.ts:
    //   ffmpegManager.on('stdout', chunk => broadcaster.write(chunk))
    const chunk = Buffer.from('direct-write')
    const clientA = makeMockClient()
    const clientB = makeMockClient()
    broadcaster.addClient(clientA as unknown as WebSocket)
    broadcaster.addClient(clientB as unknown as WebSocket)

    broadcaster.write(chunk)

    expect(clientA.send).toHaveBeenCalledWith(chunk)
    expect(clientB.send).toHaveBeenCalledWith(chunk)
  })

  it('terminates stalled clients whose bufferedAmount exceeds 5 MB', () => {
    const chunk = Buffer.from('backpressure-test')
    const MAX_BUFFERED = 5 * 1024 * 1024

    const healthyClient = makeMockClient(0)
    const stalledClient = makeMockClient(MAX_BUFFERED + 1)

    broadcaster.addClient(healthyClient as unknown as WebSocket)
    broadcaster.addClient(stalledClient as unknown as WebSocket)

    broadcaster.write(chunk)

    // Healthy client receives the chunk normally
    expect(healthyClient.send).toHaveBeenCalledWith(chunk)
    expect(healthyClient.terminate).not.toHaveBeenCalled()

    // Stalled client is terminated and does NOT receive the chunk
    expect(stalledClient.terminate).toHaveBeenCalled()
    expect(stalledClient.send).not.toHaveBeenCalled()
  })
})
