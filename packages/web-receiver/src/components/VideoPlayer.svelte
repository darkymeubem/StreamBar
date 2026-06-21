<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { createMsePlayer } from '../lib/mse-player.js'

  let videoEl: HTMLVideoElement
  let player: ReturnType<typeof createMsePlayer>

  onMount(() => {
    if (!videoEl) return
    const host = window.location.hostname
    const wsUrl = `ws://${host}:8080/stream`
    player = createMsePlayer(videoEl, wsUrl)
    player.connect()
  })

  onDestroy(() => {
    player?.destroy()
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
