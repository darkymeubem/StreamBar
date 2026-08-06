/**
 * As 4 telas visíveis (App.svelte renderiza por Screen). 'named-waiting' é um
 * 5º estado interno — a TV já tem nome salvo mas ainda não recebeu o primeiro
 * ws:open desta sessão; App.svelte trata como a mesma tela de pairing (troca
 * o formulário por "Conectando…") em vez de exigir o nome de novo.
 */
export type Screen = 'pairing' | 'named-waiting' | 'idle' | 'live' | 'reconnecting'

export type ReceiverEvent =
  | { t: 'named' }
  | { t: 'ws:open' }
  | { t: 'ws:down' }
  | { t: 'live'; on: boolean }

export function reduce(current: Screen, ev: ReceiverEvent): Screen {
  switch (ev.t) {
    case 'named':
      // Só faz sentido nomear a partir da tela de pairing; fora dela é no-op.
      return current === 'pairing' ? 'named-waiting' : current

    case 'ws:open':
      if (current === 'pairing') return 'pairing' // ainda sem nome — continua pedindo
      if (current === 'named-waiting' || current === 'reconnecting') return 'idle'
      return current // já em idle/live — no-op

    case 'ws:down':
      // Antes do primeiro open não há nada "ao vivo" pra perder — fica esperando.
      if (current === 'pairing' || current === 'named-waiting') return current
      return 'reconnecting'

    case 'live':
      return ev.on ? 'live' : 'idle'
  }
}
