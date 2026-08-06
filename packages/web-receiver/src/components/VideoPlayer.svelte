<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { attachHls, type HlsHandle } from '../lib/hls-player.js'

  // Controlado pelo App.svelte (screen === 'live'). O elemento <video> e o
  // hls.js continuam montados/anexados o tempo todo — só pausa/retoma —
  // recriar o hls.js a cada toggle rebufferizaria do zero.
  export let live = true

  let videoEl: HTMLVideoElement
  let handle: HlsHandle | undefined

  onMount(() => {
    if (!videoEl) return
    // Em dev, o Vite serve em :5173 mas o HLS vem do agent-core em :8080.
    const base = import.meta.env.DEV ? 'http://localhost:8080' : ''
    handle = attachHls(videoEl, `${base}/hls/live.m3u8`)
  })

  onDestroy(() => {
    handle?.destroy()
  })

  $: if (videoEl) {
    if (live) void videoEl.play()
    else videoEl.pause()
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
