import type { ClientMessage, ServerMessage, SignageEvent } from '@streambar/shared'
import { estimateOffset, type ClockSample } from './sync.js'

const BACKOFF_INITIAL_MS = 1000
const BACKOFF_MAX_MS = 10000
const HEARTBEAT_INTERVAL_MS = 5000
const ID_KEY = 'streambar-tv-id'
const NAME_KEY = 'streambar-tv-name'

// Clock pings: telemetria de defasagem entre TVs (não é o que dirige a
// correção de sincronia — isso vem do hls.js, ver sync.ts). 5 amostras
// rápidas no boot pra convergir cedo, depois 1 a cada 30s pra acompanhar
// drift; janela das últimas 8 amostras.
const CLOCK_BOOT_PINGS = 5
const CLOCK_BOOT_INTERVAL_MS = 300
const CLOCK_STEADY_INTERVAL_MS = 30_000
const CLOCK_SAMPLE_WINDOW = 8

export interface ControlHandlers {
  onOpen?: () => void
  onClose?: () => void
  onLive?: (live: boolean) => void
  onSignage?: (event: SignageEvent) => void
  onClockPong?: (t0: number, server: number) => void
}

export interface ControlHandle {
  /** Mesmo id usado internamente pro register/heartbeat — exposto para o
   * chamador poder registrar manualmente assim que o nome for definido
   * (App.svelte, na tela de pairing). */
  readonly id: string
  send(msg: ClientMessage): void
  close(): void
}

/**
 * `crypto.randomUUID()` só existe em secure context (HTTPS ou localhost).
 * As TVs abrem `/tv` via IP na LAN sobre HTTP puro — contexto inseguro —
 * então `randomUUID` é `undefined` ali e precisa desse fallback manual.
 * `crypto.getRandomValues`, ao contrário de `randomUUID`, não é restrito
 * a secure context.
 */
function generateUuidV4(): string {
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40 // versão 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // variante RFC 4122
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function getOrCreateId(): string {
  let id = localStorage.getItem(ID_KEY)
  if (!id) {
    id = generateUuidV4()
    localStorage.setItem(ID_KEY, id)
  }
  return id
}

/**
 * Conecta em `ws://.../control` com reconexão exponencial (1s→2s→4s…, teto
 * 10s) e heartbeat a cada 5s enquanto registrada. Chama connect() sozinho —
 * não precisa de um `.connect()` explícito do chamador.
 */
export function connectControl(url: string, handlers: ControlHandlers): ControlHandle {
  const id = getOrCreateId()
  let ws: WebSocket | null = null
  let backoff = BACKOFF_INITIAL_MS
  let destroyed = false
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null
  let clockBootTimer: ReturnType<typeof setInterval> | null = null
  let clockSteadyTimer: ReturnType<typeof setInterval> | null = null
  let bootPingsSent = 0
  const clockSamples: ClockSample[] = []

  function send(msg: ClientMessage): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg))
      // Qualquer register bem-sucedido (automático no open, ou manual via
      // handle.send quando o operador nomeia com a conexão já aberta —
      // App.svelte) inicia heartbeat/clock pings a partir daqui, não só do
      // onopen, senão o registro manual nunca ligaria os dois.
      if (msg.kind === 'register') {
        startHeartbeat()
        startClockPings()
      }
    }
  }

  function stopHeartbeat(): void {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer)
      heartbeatTimer = null
    }
  }

  function startHeartbeat(): void {
    stopHeartbeat()
    heartbeatTimer = setInterval(() => send({ kind: 'heartbeat', id }), HEARTBEAT_INTERVAL_MS)
  }

  function sendClockPing(): void {
    send({ kind: 'clock:ping', t0: Date.now() })
  }

  function stopClockPings(): void {
    if (clockBootTimer !== null) {
      clearInterval(clockBootTimer)
      clockBootTimer = null
    }
    if (clockSteadyTimer !== null) {
      clearInterval(clockSteadyTimer)
      clockSteadyTimer = null
    }
  }

  function startClockPings(): void {
    stopClockPings()
    bootPingsSent = 1
    sendClockPing()
    clockBootTimer = setInterval(() => {
      sendClockPing()
      bootPingsSent++
      if (bootPingsSent >= CLOCK_BOOT_PINGS) {
        if (clockBootTimer !== null) {
          clearInterval(clockBootTimer)
          clockBootTimer = null
        }
        clockSteadyTimer = setInterval(sendClockPing, CLOCK_STEADY_INTERVAL_MS)
      }
    }, CLOCK_BOOT_INTERVAL_MS)
  }

  function connect(): void {
    if (destroyed) return
    ws = new WebSocket(url)

    ws.onopen = () => {
      backoff = BACKOFF_INITIAL_MS
      // Reconexão de uma TV já nomeada em sessão anterior — registra sozinha.
      // Se ainda não tem nome (primeira vez, tela de pairing), quem registra
      // é o chamador (handle.send) assim que o operador digitar o nome.
      const name = localStorage.getItem(NAME_KEY)
      if (name) {
        send({ kind: 'register', id, name }) // dispara heartbeat/clock pings via send()
      }
      handlers.onOpen?.()
    }

    ws.onmessage = (event: MessageEvent) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(event.data as string) as ServerMessage
      } catch {
        return
      }
      if (msg.kind === 'tv:live') {
        handlers.onLive?.(msg.live)
      } else if (msg.kind === 'signage') {
        handlers.onSignage?.(msg.event)
      } else if (msg.kind === 'clock:pong') {
        clockSamples.push({ t0: msg.t0, server: msg.server, t1: Date.now() })
        while (clockSamples.length > CLOCK_SAMPLE_WINDOW) clockSamples.shift()
        // Só telemetria — não dirige a correção (ver comentário no topo do arquivo).
        console.debug(`[ws-client] offset estimado do relógio: ${estimateOffset(clockSamples).toFixed(0)}ms`)
        handlers.onClockPong?.(msg.t0, msg.server)
      }
      // 'state' é o payload do painel — TVs nunca mandam panel:subscribe,
      // então não deveria chegar aqui; ignorado com segurança se chegar.
    }

    ws.onclose = () => {
      ws = null
      stopHeartbeat()
      stopClockPings()
      if (!destroyed) {
        handlers.onClose?.()
        scheduleReconnect()
      }
    }

    ws.onerror = () => {
      // onerror é sempre seguido de onclose — deixa o onclose cuidar da reconexão
      ws?.close()
    }
  }

  function scheduleReconnect(): void {
    if (destroyed) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, backoff)
    backoff = Math.min(backoff * 2, BACKOFF_MAX_MS)
  }

  function close(): void {
    destroyed = true
    stopHeartbeat()
    stopClockPings()
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (ws !== null) {
      ws.onclose = null
      ws.onerror = null
      ws.onmessage = null
      ws.onopen = null
      ws.close()
      ws = null
    }
  }

  connect()

  return { id, send, close }
}
