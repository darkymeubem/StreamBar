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

  const player: MpegtsPlayer = mpegts.createPlayer(
    {
      type: 'mpegts',
      url: wsUrl,
      isLive: true,
    },
    {
      enableWorker: true,
      liveBufferLatencyChasing: true,
      liveBufferLatencyMaxLatency: 1.5,
      liveBufferLatencyMinRemain: 0.5,
    }
  )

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
