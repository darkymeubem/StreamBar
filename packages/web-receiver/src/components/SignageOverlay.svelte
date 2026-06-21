<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { createWsClient } from '../lib/ws-client.js'

  // SignageEvent types (inline — no shared type package yet)
  type ShowPromoEvent = {
    action: 'show_promo'
    title: string
    description: string
    price?: string
  }
  type ClearEvent = { action: 'clear' }
  type PingEvent = { action: 'ping' }
  type SignageEvent = ShowPromoEvent | ClearEvent | PingEvent

  let promo: ShowPromoEvent | null = null
  let client: ReturnType<typeof createWsClient>

  onMount(() => {
    const host = window.location.hostname
    const wsUrl = `ws://${host}:8080/control`
    client = createWsClient(wsUrl, (data) => {
      // data is string (JSON text from /control WS)
      try {
        const event = JSON.parse(data as string) as SignageEvent
        if (event.action === 'show_promo') {
          promo = event
        } else if (event.action === 'clear') {
          promo = null
        }
        // ping: ignore
      } catch {
        // ignore malformed messages
      }
    })
    client.connect()
  })

  onDestroy(() => {
    client?.destroy()
  })
</script>

{#if promo}
  <div class="fixed inset-0 z-10 pointer-events-none flex items-end justify-start p-8">
    <div class="bg-black/75 backdrop-blur-sm text-white rounded-2xl p-6 max-w-sm shadow-2xl border border-white/10">
      <p class="text-xs font-semibold uppercase tracking-widest text-yellow-400 mb-1">Promoção</p>
      <h2 class="text-2xl font-bold mb-1">{promo.title}</h2>
      <p class="text-white/80 text-sm mb-3">{promo.description}</p>
      {#if promo.price}
        <p class="text-3xl font-black text-yellow-400">{promo.price}</p>
      {/if}
    </div>
  </div>
{/if}
