import { describe, it, expect, vi } from 'vitest'
import { TvStore } from './store.js'

function fakeWs() { return { send: vi.fn(), readyState: 1 } as never }

describe('TvStore', () => {
  it('registra e lista TVs', () => {
    const s = new TvStore('/dev/null')
    s.register('tv-1', 'Balcão', fakeWs())
    expect(s.list()).toMatchObject([{ id: 'tv-1', name: 'Balcão', online: true, live: true }])
  })

  it('sweep marca offline após 15s sem heartbeat', () => {
    const s = new TvStore('/dev/null')
    s.register('tv-1', 'Balcão', fakeWs())
    s.sweep(Date.now() + 16_000)
    expect(s.list()[0]?.online).toBe(false)
  })

  it('setLive envia tv:live pelo socket da TV', () => {
    const s = new TvStore('/dev/null')
    const ws = fakeWs()
    s.register('tv-1', 'Balcão', ws)
    expect(s.setLive('tv-1', false)).toBe(true)
    expect((ws as { send: ReturnType<typeof vi.fn> }).send)
      .toHaveBeenCalledWith(JSON.stringify({ kind: 'tv:live', live: false }))
  })
})
