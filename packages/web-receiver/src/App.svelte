<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import type { SignageEvent } from '@streambar/shared'
  import VideoPlayer from './components/VideoPlayer.svelte'
  import SignageOverlay from './components/SignageOverlay.svelte'
  import { connectControl, type ControlHandle } from './lib/ws-client.js'
  import { reduce, type Screen } from './lib/receiver-state.js'

  const NAME_KEY = 'streambar-tv-name'

  let screen: Screen = 'pairing'
  let nameInput = ''
  let tvName = ''
  let wsOpen = false
  let signageEvent: SignageEvent | null = null
  let handle: ControlHandle | undefined

  onMount(() => {
    const savedName = localStorage.getItem(NAME_KEY)
    if (savedName) {
      tvName = savedName
      screen = reduce(screen, { t: 'named' })
    }

    const host = window.location.hostname
    const url = `ws://${host}:8080/control`
    handle = connectControl(url, {
      onOpen: () => {
        wsOpen = true
        screen = reduce(screen, { t: 'ws:open' })
      },
      onClose: () => {
        wsOpen = false
        screen = reduce(screen, { t: 'ws:down' })
      },
      onLive: (live) => {
        screen = reduce(screen, { t: 'live', on: live })
      },
      onSignage: (event) => {
        signageEvent = event
      },
    })
  })

  onDestroy(() => {
    handle?.close()
  })

  function submitName(): void {
    const trimmed = nameInput.trim()
    if (!trimmed || !handle) return
    tvName = trimmed
    localStorage.setItem(NAME_KEY, trimmed)
    screen = reduce(screen, { t: 'named' })
    if (wsOpen) {
      // Já conectada antes de nomear — registra na hora em vez de esperar
      // uma próxima ws:open que pode nunca vir (a conexão já está de pé).
      handle.send({ kind: 'register', id: handle.id, name: trimmed })
      screen = reduce(screen, { t: 'ws:open' })
    }
  }
</script>

<div class="relative w-screen h-screen bg-black overflow-hidden">
  {#if screen === 'pairing' || screen === 'named-waiting'}
    <div class="flex items-center justify-center w-full h-full">
      {#if screen === 'pairing'}
        <form
          on:submit|preventDefault={submitName}
          class="flex flex-col items-center gap-6 px-12 text-center"
        >
          <label class="flex flex-col items-center gap-4 text-white" for="tv-name">
            <span class="text-3xl font-bold tracking-wide">Nome desta TV</span>
            <!-- svelte-ignore a11y_autofocus: kiosk sem teclado físico — foco automático é o ponto -->
            <input
              id="tv-name"
              bind:value={nameInput}
              placeholder="Ex: Balcão"
              autofocus
              class="w-[28rem] max-w-full text-3xl text-center rounded-xl px-6 py-4 bg-white text-black outline-none"
            />
          </label>
          <button
            type="submit"
            class="text-2xl font-bold px-10 py-4 rounded-xl bg-[#f5c518] text-black"
          >
            Confirmar
          </button>
        </form>
      {:else}
        <div class="text-2xl text-white/70">Conectando…</div>
      {/if}
    </div>
  {:else}
    <!-- Vídeo continua montado (só pausa/retoma) para voltar rápido do idle -->
    <VideoPlayer live={screen === 'live'} />
    <SignageOverlay event={signageEvent} />
    {#if screen !== 'live'}
      <div class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black gap-3">
        <div class="text-white/80 text-2xl font-semibold">{tvName}</div>
        {#if screen === 'reconnecting'}
          <div class="text-white/50 text-sm uppercase tracking-widest">Reconectando…</div>
        {/if}
      </div>
    {/if}
  {/if}
</div>
