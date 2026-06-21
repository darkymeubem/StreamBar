import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import type { Source } from '../types/index.js'

// ---------------------------------------------------------------------------
// Mock node:child_process BEFORE importing the module under test
// ---------------------------------------------------------------------------

// We need a way for each test to control what the mock process does.
// A shared list of "fake processes" lets individual tests inspect/trigger events.

type FakeProcess = EventEmitter & {
  stdin: { pipe: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn> } | null
  stdout: EventEmitter & { on: ReturnType<typeof vi.fn> }
  stderr: EventEmitter & { on: ReturnType<typeof vi.fn> }
  kill: ReturnType<typeof vi.fn>
  exitCode: number | null
  killed: boolean
  // Helper to simulate a crash (non-zero exit, no signal)
  simulateCrash: (code: number) => void
  // Helper to simulate clean exit
  simulateExit: (code: number) => void
  // Helper to simulate being killed by signal
  simulateSignal: (signal: string) => void
}

const spawnedProcesses: FakeProcess[] = []

function makeFakeProcess(): FakeProcess {
  const stdout = new EventEmitter() as FakeProcess['stdout']
  stdout.on = vi.fn(stdout.on.bind(stdout))

  const stderr = new EventEmitter() as FakeProcess['stderr']
  stderr.on = vi.fn(stderr.on.bind(stderr))

  const proc = new EventEmitter() as FakeProcess
  proc.stdin = {
    pipe: vi.fn(),
    on: vi.fn(),
  }
  proc.stdout = stdout
  proc.stderr = stderr
  proc.exitCode = null
  proc.killed = false
  proc.kill = vi.fn((sig?: string) => {
    proc.killed = true
    // Simulate the OS killing the process after SIGTERM/SIGKILL
    // The caller's close handler needs to fire asynchronously
    setImmediate(() => {
      proc.exitCode = null
      proc.emit('close', null, sig ?? 'SIGTERM')
    })
  })

  proc.simulateCrash = (code: number) => {
    proc.exitCode = code
    proc.emit('close', code, null)
  }

  proc.simulateExit = (code: number) => {
    proc.exitCode = code
    proc.emit('close', code, null)
  }

  proc.simulateSignal = (signal: string) => {
    proc.emit('close', null, signal)
  }

  return proc
}

// Mock sources module so we don't actually invoke yt-dlp or check file system
vi.mock('./sources.js', () => ({
  resolveSource: vi.fn(async (_source: Source) => ({
    args: ['-f', 'mpegts', 'pipe:1'],
    stdinStream: undefined,
    cleanup: undefined,
  })),
}))

// Mock child_process spawn
vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => {
    const proc = makeFakeProcess()
    spawnedProcesses.push(proc)
    return proc
  }),
}))

// ---------------------------------------------------------------------------
// Now import the module under test (after mocks are installed)
// ---------------------------------------------------------------------------

// We import FFmpegManager (not the singleton) so we get a fresh instance per test
const { FFmpegManager } = await import('./manager.js')

const IPTV_SOURCE: Source = { type: 'iptv', url: 'http://example.com/stream.ts' }

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Wait for a status-change event to emit a specific value */
function waitForStatus(
  mgr: InstanceType<typeof FFmpegManager>,
  targetStatus: string,
): Promise<void> {
  return new Promise((resolve) => {
    const handler = (s: string): void => {
      if (s === targetStatus) {
        mgr.off('status-change', handler)
        resolve()
      }
    }
    mgr.on('status-change', handler)
  })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('FFmpegManager', () => {
  let mgr: InstanceType<typeof FFmpegManager>

  beforeEach(() => {
    mgr = new FFmpegManager()
    spawnedProcesses.length = 0
  })

  afterEach(async () => {
    // Ensure any running process is stopped and won't bleed into other tests
    await mgr.stop()
    vi.clearAllMocks()
  })

  // -------------------------------------------------------------------------
  // Test 1: calling start() twice kills the first process before the second
  // -------------------------------------------------------------------------
  it('calling start() twice kills the first process before spawning the second', async () => {
    // Start first stream — don't await the full start so we can overlap
    const first = mgr.start(IPTV_SOURCE)
    // Yield to let the first spawn happen
    await new Promise<void>((r) => setImmediate(r))

    const firstProc = spawnedProcesses[0]
    expect(firstProc).toBeDefined()

    // Start second stream — this should kill the first
    const second = mgr.start(IPTV_SOURCE)

    // Wait for both to settle
    await Promise.all([first, second])

    // The first process must have been killed
    expect(firstProc.kill).toHaveBeenCalled()

    // Two processes spawned in total
    expect(spawnedProcesses.length).toBe(2)

    // Manager's proc is the second one
    const secondProc = spawnedProcesses[1]
    expect(secondProc).toBeDefined()
  })

  // -------------------------------------------------------------------------
  // Test 2: stop() resolves only after the process actually exits
  // -------------------------------------------------------------------------
  it('stop() resolves only after the process has exited', async () => {
    await mgr.start(IPTV_SOURCE)

    const proc = spawnedProcesses[spawnedProcesses.length - 1]
    expect(proc).toBeDefined()

    let stopResolved = false

    // We'll intercept kill so we can control timing
    const originalKill = proc.kill
    proc.kill = vi.fn((sig?: string) => {
      // Delay the close event so we can verify stop() is still pending
      setTimeout(() => {
        proc.killed = true
        proc.emit('close', null, sig ?? 'SIGTERM')
      }, 50)
    })

    const stopPromise = mgr.stop().then(() => {
      stopResolved = true
    })

    // Immediately after calling stop(), it should NOT have resolved yet
    await new Promise<void>((r) => setImmediate(r))
    expect(stopResolved).toBe(false)

    // Now wait for stop to fully resolve
    await stopPromise
    expect(stopResolved).toBe(true)

    // Restore for cleanup
    proc.kill = originalKill
  })

  // -------------------------------------------------------------------------
  // Test 3: After MAX_RESTARTS crashes, status becomes 'error'
  // -------------------------------------------------------------------------
  it('transitions to error status after MAX_RESTARTS consecutive crashes', async () => {
    // Use a reduced backoff so the test runs fast without needing fake timers
    // We access the private field through type assertion to override for this test
    const mgrAny = mgr as unknown as Record<string, unknown>
    mgrAny['RESTART_BACKOFF_MS'] = 10

    await mgr.start(IPTV_SOURCE)

    const errorPromise = waitForStatus(mgr, 'error')

    // With MAX_RESTARTS = 3, the manager restarts up to 3 times (restartCount goes 0→1→2→3).
    // On the 4th crash (restartCount already at 3, not < 3), it gives up and sets 'error'.
    // So we need 4 crashes total: initial + 3 restarts.
    const TOTAL_CRASHES = 4
    for (let i = 0; i < TOTAL_CRASHES; i++) {
      const proc = spawnedProcesses[spawnedProcesses.length - 1]
      expect(proc).toBeDefined()

      // Crash it with non-zero exit and no signal
      proc.simulateCrash(1)

      if (i < TOTAL_CRASHES - 1) {
        // Wait longer than the backoff so the new process is spawned
        await new Promise<void>((r) => setTimeout(r, 100))
      }
    }

    // After the 4th crash, watchdog gives up — wait for the error event
    await errorPromise

    expect(mgr.status()).toBe('error')
  }, 10_000)
})
