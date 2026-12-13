<script lang="ts">
  import { menu, type MenuItem } from './contextMenu.svelte'

  let element = $state<HTMLDivElement>()
  let position = $state({ left: 0, top: 0 })

  $effect(() => {
    const open = menu.open
    if (!open || !element) return
    // Keep the menu inside the window
    position = {
      left: Math.min(open.x, innerWidth - element.offsetWidth - 8),
      top: Math.min(open.y, innerHeight - element.offsetHeight - 8),
    }
    element.querySelector('button')?.focus()
  })

  const close = () => (menu.open = null)

  function choose(item: MenuItem) {
    close()
    item.run()
  }

  function keys(e: KeyboardEvent) {
    if (!menu.open || !element) return
    const buttons = [...element.querySelectorAll('button')]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowDown') buttons[(index + 1) % buttons.length]?.focus()
    else if (e.key === 'ArrowUp') buttons[(index - 1 + buttons.length) % buttons.length]?.focus()
    else return
    e.preventDefault()
  }
</script>

<svelte:window
  onkeydown={keys}
  onpointerdown={(e) => element && !element.contains(e.target as Node) && close()}
  onblur={close}
  onresize={close}
/>

{#if menu.open}
  <div class="menu" role="menu" bind:this={element} style:left="{position.left}px" style:top="{position.top}px">
    {#each menu.open.items as item}
      <button role="menuitem" onclick={() => choose(item)}>
        <span>{item.label}</span>
        <span class="hint">{item.hint}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .menu {
    position: fixed;
    z-index: 20;
    min-width: 200px;
    padding: 4px;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    box-shadow: 0 8px 24px #0006;
  }
  button {
    width: 100%;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    font-size: 13px;
  }
  button:hover,
  button:focus-visible {
    background: var(--raised);
    outline: none;
  }
  .hint {
    font-size: 11px;
    color: var(--muted);
  }
</style>
