import Hls from 'hls.js'

export interface HlsHandle { hls: Hls | null; destroy(): void }

export function attachHls(video: HTMLVideoElement, url: string): HlsHandle {
  if (!Hls.isSupported()) {
    // WebView antigo com HLS nativo (raro em box Android, comum em iOS)
    video.src = url
    void video.play()
    return { hls: null, destroy: () => { video.src = '' } }
  }
  const hls = new Hls({
    liveSyncDuration: 6, // alvo: 6s atrás do live edge (base da sincronia, Task 7)
    liveMaxLatencyDuration: 10,
    maxBufferLength: 12,
  })
  const handle: HlsHandle = { hls, destroy: () => hls.destroy() }
  hls.on(Hls.Events.ERROR, (_evt, data) => {
    if (!data.fatal) return
    // Retry infinito: transmissão pode estar parada ou servidor reiniciando (RF7)
    setTimeout(() => {
      hls.destroy()
      const next = attachHls(video, url)
      handle.hls = next.hls
      handle.destroy = next.destroy
    }, 2000)
  })
  hls.loadSource(url)
  hls.attachMedia(video)
  return handle
}
