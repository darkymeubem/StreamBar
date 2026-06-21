// @ts-expect-error — mpegts.js types are incomplete
import mpegts from 'mpegts.js'

type MpegtsPlayer = {
  attachMediaElement(el: HTMLVideoElement): void
  load(): void
  play(): void
  unload(): void
  detachMediaElement(): void
  destroy(): void
}

export function createMsePlayer(
  videoEl: HTMLVideoElement,
  wsUrl: string
): { connect(): void; destroy(): void } {
  if (!mpegts.isSupported()) {
    console.warn('[mse-player] mpegts.js is not supported in this browser — MSE unavailable')
    return {
      connect() {},
      destroy() {},
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
  const Events = mpegts.Events as Record<string, string>

  const player: MpegtsPlayer = mpegts.createPlayer(
    {
      type: 'mpegts',
      url: wsUrl,
      isLive: true,
    },
    {
      enableWorker: false,
      liveBufferLatencyChasing: false,
      autoCleanupSourceBuffer: true,
      autoCleanupMinBackwardDuration: 10,
      autoCleanupMaxBackwardDuration: 20,
    }
  )

  // @ts-expect-error — mpegts event API
  player.on(Events['ERROR'], (type: unknown, detail: unknown) => {
    console.error('[mse-player] ERROR', type, detail)
  })
  // @ts-expect-error — mpegts event API
  player.on(Events['MEDIA_INFO'], (info: unknown) => {
    console.log('[mse-player] MEDIA_INFO', info)
  })
  // @ts-expect-error — mpegts event API
  player.on(Events['METADATA_ARRIVED'], (meta: unknown) => {
    console.log('[mse-player] METADATA_ARRIVED', meta)
  })

  function connect(): void {
    player.attachMediaElement(videoEl)
    player.load()
    void player.play()
  }

  function destroy(): void {
    player.unload()
    player.detachMediaElement()
    player.destroy()
  }

  return { connect, destroy }
}
