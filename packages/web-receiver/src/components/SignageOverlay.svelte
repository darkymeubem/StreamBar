<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { fly } from 'svelte/transition'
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

  // Split a leading emoji off the title so it can be shown in the icon badge.
  const EMOJI_RE = /^(\p{Extended_Pictographic}(?:️)?)\s*/u
  $: iconMatch = promo ? promo.title.match(EMOJI_RE) : null
  $: icon = iconMatch ? iconMatch[1] : '⚡'
  $: headline = promo ? promo.title.replace(EMOJI_RE, '').trim() : ''
  $: tickerText = promo ? promo.description : ''

  // Mensagem embrulhada do protocolo /control (packages/shared ServerMessage) —
  // a reescrita completa do cliente WS vem na Task 6; por ora só desembrulha.
  type ServerSignageMessage = { kind: 'signage'; event: SignageEvent }

  onMount(() => {
    const host = window.location.hostname
    const wsUrl = `ws://${host}:8080/control`
    client = createWsClient(wsUrl, (data) => {
      try {
        const msg = JSON.parse(data as string) as Partial<ServerSignageMessage>
        if (msg.kind !== 'signage' || !msg.event) return
        const event = msg.event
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
  <div
    class="fixed bottom-0 left-0 right-0 z-10 pointer-events-none"
    transition:fly={{ y: 240, duration: 500, opacity: 1 }}
  >
    <!-- gold accent line -->
    <div class="accent-line"></div>

    <div class="promo-body">
      <!-- main row -->
      <div class="flex items-center gap-4 px-6 py-3">
        <!-- icon badge -->
        <div class="icon-badge">{icon}</div>

        <!-- text -->
        <div class="flex-1 min-w-0">
          <div class="kicker">🔥 Promoção Relâmpago</div>
          <div class="flex items-baseline gap-3 min-w-0">
            <span class="headline">{headline}</span>
            {#if promo.price}
              <span class="price">{promo.price}</span>
            {/if}
          </div>
        </div>

        <!-- CTA badge -->
        <div class="cta">
          <div class="cta-top">Peça ao</div>
          <div class="cta-bottom">Garçom</div>
        </div>
      </div>

      <!-- ticker -->
      {#if tickerText}
        <div class="ticker-bar">
          <div class="ticker-track">
            <span class="ticker-seg">{tickerText} &nbsp;◆&nbsp; Oferta por tempo limitado! &nbsp;◆&nbsp; Aproveite! &nbsp;◆&nbsp;</span>
            <span class="ticker-seg">{tickerText} &nbsp;◆&nbsp; Oferta por tempo limitado! &nbsp;◆&nbsp; Aproveite! &nbsp;◆&nbsp;</span>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .accent-line {
    height: 4px;
    background: linear-gradient(to right, #f5c518 0%, #ff8c00 40%, #ff5e1a 70%, #f5c518 100%);
  }
  .promo-body {
    background: linear-gradient(to top, rgba(0, 0, 0, 0.97) 0%, rgba(8, 8, 8, 0.92) 100%);
  }
  .icon-badge {
    flex-shrink: 0;
    width: 64px;
    height: 64px;
    background: linear-gradient(135deg, #f5c518, #ff7a00);
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 34px;
    line-height: 1;
    box-shadow: 0 6px 20px rgba(245, 197, 24, 0.35);
  }
  .kicker {
    font-size: 12px;
    font-weight: 700;
    color: #f5c518;
    letter-spacing: 3px;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .headline {
    font-size: 38px;
    font-weight: 900;
    color: #fff;
    line-height: 1;
    letter-spacing: 0.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .price {
    flex-shrink: 0;
    font-size: 34px;
    font-weight: 900;
    color: #f5c518;
    line-height: 1;
  }
  .cta {
    flex-shrink: 0;
    text-align: center;
    border: 2px solid rgba(245, 197, 24, 0.45);
    border-radius: 12px;
    padding: 9px 16px;
  }
  .cta-top {
    font-size: 12px;
    font-weight: 700;
    color: #f5c518;
    letter-spacing: 1px;
    line-height: 1;
    text-transform: uppercase;
  }
  .cta-bottom {
    font-size: 22px;
    font-weight: 900;
    color: #fff;
    line-height: 1.2;
    text-transform: uppercase;
  }
  .ticker-bar {
    height: 30px;
    background: #f5c518;
    overflow: hidden;
    position: relative;
  }
  .ticker-track {
    position: absolute;
    top: 0;
    bottom: 0;
    white-space: nowrap;
    display: flex;
    align-items: center;
    animation: ticker 18s linear infinite;
    will-change: transform;
  }
  .ticker-seg {
    font-size: 15px;
    font-weight: 800;
    color: #0a0a0a;
    letter-spacing: 2px;
    padding: 0 18px;
    text-transform: uppercase;
  }
  @keyframes ticker {
    from {
      transform: translateX(0);
    }
    to {
      transform: translateX(-50%);
    }
  }
</style>
