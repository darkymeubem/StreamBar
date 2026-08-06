<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { attachHls, type HlsHandle } from '../lib/hls-player.js'
  import { decideAdjustment } from '../lib/sync.js'

  // Controlado pelo App.svelte (screen === 'live'). O elemento <video> e o
  // hls.js continuam montados/anexados o tempo todo — só pausa/retoma —
  // recriar o hls.js a cada toggle rebufferizaria do zero.
  export let live = true

  const SYNC_LOOP_MS = 1000
  const STALL_THRESHOLD_MS = 10_000
  // Ruído de ponto flutuante do próprio hls.js — não conta como "avançou".
  const ADVANCE_EPSILON_SEC = 0.05

  let videoEl: HTMLVideoElement
  let handle: HlsHandle | undefined
  let syncTimer: ReturnType<typeof setInterval> | null = null
  let stalled = false
  let lastSyncPosition: number | null = null
  let lastAdvanceAt = 0

  onMount(() => {
    if (!videoEl) return
    // Em dev, o Vite serve em :5173 mas o HLS vem do agent-core em :8080.
    const base = import.meta.env.DEV ? 'http://localhost:8080' : ''
    handle = attachHls(videoEl, `${base}/hls/live.m3u8`)
  })

  onDestroy(() => {
    stopSyncLoop()
    handle?.destroy()
  })

  // Loop de sincronia (RF4): a cada 1s compara currentTime com o alvo do
  // próprio hls.js (liveSyncPosition — mesma playlist + mesmo
  // liveSyncDuration em todas as TVs já é o principal mecanismo de
  // convergência; isto só corrige o desvio residual de cada box).
  function tick(): void {
    if (!handle?.hls || !videoEl) return
    const target = handle.hls.liveSyncPosition
    if (target === null) return

    const now = Date.now()
    if (lastSyncPosition === null || target > lastSyncPosition + ADVANCE_EPSILON_SEC) {
      lastSyncPosition = target
      lastAdvanceAt = now
      stalled = false
    } else if (now - lastAdvanceAt > STALL_THRESHOLD_MS) {
      // Playlist estagnada (RF7) — sinal congelado, não é queda de WS.
      stalled = true
    }

    const errorSec = videoEl.currentTime - target
    const adj = decideAdjustment(errorSec)
    if (adj.type === 'none') {
      videoEl.playbackRate = 1
    } else if (adj.type === 'rate') {
      videoEl.playbackRate = adj.rate
    } else {
      videoEl.playbackRate = 1
      videoEl.currentTime = target
    }
  }

  function stopSyncLoop(): void {
    if (syncTimer !== null) {
      clearInterval(syncTimer)
      syncTimer = null
    }
  }

  function startSyncLoop(): void {
    stopSyncLoop()
    syncTimer = setInterval(tick, SYNC_LOOP_MS)
  }

  $: if (videoEl) {
    if (live) {
      void videoEl.play()
      startSyncLoop()
    } else {
      videoEl.pause()
      stopSyncLoop()
      stalled = false
    }
  }
</script>

<video
  bind:this={videoEl}
  autoplay
  muted
  playsinline
  class="w-full h-full object-cover"
  style="z-index: 0"
></video>

{#if live && stalled}
  <div
    class="absolute bottom-4 right-4 z-10 text-white/50 text-sm uppercase tracking-widest bg-black/40 px-3 py-1 rounded"
  >
    Sinal instável
  </div>
{/if}
