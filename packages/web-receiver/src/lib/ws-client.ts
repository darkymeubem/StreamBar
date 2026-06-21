const BACKOFF_INITIAL = 1000
const BACKOFF_MAX = 16000

export function createWsClient(
  url: string,
  onMessage: (data: MessageEvent['data']) => void,
  onOpen?: () => void,
  onClose?: () => void
): { connect(): void; destroy(): void } {
  let ws: WebSocket | null = null
  let backoff = BACKOFF_INITIAL
  let destroyed = false
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  function connect(): void {
    if (destroyed) return

    ws = new WebSocket(url)

    ws.onopen = () => {
      backoff = BACKOFF_INITIAL
      onOpen?.()
    }

    ws.onmessage = (event: MessageEvent) => {
      onMessage(event.data)
    }

    ws.onclose = () => {
      ws = null
      if (!destroyed) {
        scheduleReconnect()
      }
    }

    ws.onerror = () => {
      // onerror is always followed by onclose — let onclose handle reconnect
      ws?.close()
    }
  }

  function scheduleReconnect(): void {
    if (destroyed) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, backoff)
    backoff = Math.min(backoff * 2, BACKOFF_MAX)
  }

  function destroy(): void {
    destroyed = true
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
    onClose?.()
  }

  return { connect, destroy }
}
