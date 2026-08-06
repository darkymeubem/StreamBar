import { describe, it, expect } from 'vitest'
import { reduce } from './receiver-state.js'

describe('receiver state', () => {
  it('sem nome fica em pairing mesmo com ws aberto', () => {
    expect(reduce('pairing', { t: 'ws:open' })).toBe('pairing')
  })
  it('após nomear e conectar, começa em idle (descanso)', () => {
    expect(reduce(reduce('pairing', { t: 'named' }), { t: 'ws:open' })).toBe('idle')
  })
  it('tv:live liga e desliga a tela ao vivo', () => {
    expect(reduce('idle', { t: 'live', on: true })).toBe('live')
    expect(reduce('live', { t: 'live', on: false })).toBe('idle')
  })
  it('queda de ws leva a reconnecting, exceto durante pairing', () => {
    expect(reduce('live', { t: 'ws:down' })).toBe('reconnecting')
    expect(reduce('pairing', { t: 'ws:down' })).toBe('pairing')
  })
  it('reconectar volta para idle e espera tv:live', () => {
    expect(reduce('reconnecting', { t: 'ws:open' })).toBe('idle')
  })

  // Casos extras para o estado interno 'named-waiting' (nomeou mas o ws ainda
  // não confirmou open) — não estão no pseudocódigo do plano mas fecham a
  // máquina de estados sem transições "impossíveis".
  it('named-waiting sobrevive a uma queda de ws antes do primeiro open', () => {
    const namedWaiting = reduce('pairing', { t: 'named' })
    expect(reduce(namedWaiting, { t: 'ws:down' })).toBe(namedWaiting)
  })
  it('named é ignorado fora de pairing (idempotente)', () => {
    expect(reduce('idle', { t: 'named' })).toBe('idle')
    expect(reduce('live', { t: 'named' })).toBe('live')
  })
})
