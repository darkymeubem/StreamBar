import { describe, it, expect } from 'vitest'
import { estimateOffset, decideAdjustment } from './sync.js'

describe('sync', () => {
  it('offset = mediana de (server − meio do RTT)', () => {
    const mk = (t0: number, server: number, t1: number) => ({ t0, server, t1 })
    // offset real +1000ms, RTTs variados, um outlier
    const samples = [mk(0, 1010, 20), mk(100, 1105, 110), mk(200, 1201, 202), mk(300, 9999, 310)]
    const off = estimateOffset(samples)
    expect(off).toBeGreaterThan(900)
    expect(off).toBeLessThan(1100)
  })
  it('dentro de 0,15s não mexe', () => {
    expect(decideAdjustment(0.1)).toEqual({ type: 'none' })
    expect(decideAdjustment(-0.14)).toEqual({ type: 'none' })
  })
  it('adiantado desacelera, atrasado acelera', () => {
    expect(decideAdjustment(1.0)).toEqual({ type: 'rate', rate: 0.95 })
    expect(decideAdjustment(-1.0)).toEqual({ type: 'rate', rate: 1.05 })
  })
  it('acima de 3s pede seek', () => {
    expect(decideAdjustment(5).type).toBe('seek')
    expect(decideAdjustment(-5).type).toBe('seek')
  })

  // Casos extras: fronteiras exatas dos thresholds (0.15 e 3.0), e amostra única.
  it('exatamente no limiar 0,15 ainda conta como none (comparação é > não >=)', () => {
    expect(decideAdjustment(0.15)).toEqual({ type: 'none' })
    expect(decideAdjustment(-0.15)).toEqual({ type: 'none' })
  })
  it('exatamente no limiar 3,0 ainda é rate, não seek', () => {
    expect(decideAdjustment(3.0)).toEqual({ type: 'rate', rate: 0.95 })
  })
  it('estimateOffset com uma única amostra retorna o offset dela', () => {
    expect(estimateOffset([{ t0: 0, server: 1005, t1: 10 }])).toBe(1000)
  })
})
