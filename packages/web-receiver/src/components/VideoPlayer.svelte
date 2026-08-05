<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { attachHls, type HlsHandle } from '../lib/hls-player.js'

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
</script>

<video
  bind:this={videoEl}
  autoplay
  muted
  playsinline
  class="w-full h-full object-cover"
  style="z-index: 0"
></video>
