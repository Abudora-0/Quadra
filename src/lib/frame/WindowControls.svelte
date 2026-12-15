<script lang="ts">
  import { invoke, isTauri } from '@tauri-apps/api/core'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { onMount } from 'svelte'

  const appWindow = isTauri() ? getCurrentWindow() : null
  let maximized = $state(false)
  let maximize = $state<HTMLButtonElement>()
  // The invisible window that offers snap layouts takes the mouse, so it reports the hover
  let overMaximize = $state(false)

  function placeSnapButton() {
    if (!appWindow || !maximize) return
    const box = maximize.getBoundingClientRect()
    const pixels = (value: number) => Math.round(value * devicePixelRatio)
    invoke('place_maximize_button', {
      x: pixels(box.x),
      y: pixels(box.y),
      width: pixels(box.width),
      height: pixels(box.height),
    }).catch(console.error)
  }

  onMount(() => {
    if (!appWindow) return
    const sync = async () => (maximized = await appWindow.isMaximized())
    sync()
    placeSnapButton()
    const listening = [
      appWindow.onResized(sync),
      appWindow.listen<boolean>('maximize-hover', (event) => (overMaximize = event.payload)),
    ]
    return () => listening.forEach((unlisten) => unlisten.then((stop) => stop()))
  })
</script>

<svelte:window onresize={placeSnapButton} />

<!-- Same sizes and glyphs as the Windows caption buttons, drawn to match the theme -->
<div class="controls">
  <button aria-label="Minimize" title="Minimize" tabindex="-1" onclick={() => appWindow?.minimize()}>
    <svg width="10" height="10" viewBox="0 0 10 10"><path d="M0 5.5h10" /></svg>
  </button>
  <button
    bind:this={maximize}
    class:hover={overMaximize}
    aria-label={maximized ? 'Restore' : 'Maximize'}
    title={maximized ? 'Restore' : 'Maximize'}
    tabindex="-1"
    onclick={() => appWindow?.toggleMaximize()}
  >
    <svg width="10" height="10" viewBox="0 0 10 10">
      {#if maximized}
        <path d="M2.5 2.5v-2h7v7h-2M0.5 2.5h7v7h-7z" />
      {:else}
        <path d="M0.5 0.5h9v9h-9z" />
      {/if}
    </svg>
  </button>
  <button class="close" aria-label="Close" title="Close" tabindex="-1" onclick={() => appWindow?.close()}>
    <svg width="10" height="10" viewBox="0 0 10 10"><path d="M0.5 0.5l9 9M9.5 0.5l-9 9" /></svg>
  </button>
</div>

<style>
  .controls {
    display: flex;
    align-self: stretch;
    flex: none;
  }
  button {
    width: 46px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--text);
    display: grid;
    place-items: center;
    transition: background-color 0.1s;
  }
  button:hover,
  button.hover {
    background: var(--raised);
  }
  .close:hover {
    background: #c42b1c;
    color: #fff;
  }
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1;
  }
</style>
