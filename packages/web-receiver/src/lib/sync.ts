export interface ClockSample {
  t0: number // Date.now() da TV no envio do clock:ping
  server: number // Date.now() do servidor na resposta clock:pong
  t1: number // Date.now() da TV no recebimento do clock:pong
}

/**
 * Offset relógio-servidor − relógio-local, mediana das amostras (robusta a
 * outliers de rede/RTT assimétrico). Cada amostra assume que o servidor
 * respondeu no meio do round-trip: offset_i = server − (t0 + (t1 − t0) / 2).
 *
 * Hoje é só telemetria/validação de defasagem entre TVs — o alvo primário de
 * sincronia vem do hls.js (mesma playlist + mesmo liveSyncDuration já
 * convergem as TVs sem precisar de correção baseada em relógio de servidor).
 */
export function estimateOffset(samples: ClockSample[]): number {
  const offsets = samples
    .map(({ t0, server, t1 }) => server - (t0 + (t1 - t0) / 2))
    .sort((a, b) => a - b)
  const mid = Math.floor(offsets.length / 2)
  if (offsets.length % 2 === 1) return offsets[mid]!
  return (offsets[mid - 1]! + offsets[mid]!) / 2
}

export type Adjustment = { type: 'none' } | { type: 'rate'; rate: number } | { type: 'seek'; to: number }

const RATE_THRESHOLD_SEC = 0.15
const SEEK_THRESHOLD_SEC = 3
const RATE_SLOW = 0.95 // adiantado em relação ao alvo — desacelera pra deixar o alvo alcançar
const RATE_FAST = 1.05 // atrasado em relação ao alvo — acelera pra alcançar

/** errorSec = posição atual − posição alvo (positivo = adiantado). */
export function decideAdjustment(errorSec: number): Adjustment {
  const abs = Math.abs(errorSec)
  if (abs <= RATE_THRESHOLD_SEC) return { type: 'none' }
  if (abs <= SEEK_THRESHOLD_SEC) return { type: 'rate', rate: errorSec > 0 ? RATE_SLOW : RATE_FAST }
  // 'to' fica por conta de quem chama (só quem tem o alvo real em mãos, aqui é só um placeholder)
  return { type: 'seek', to: 0 }
}
