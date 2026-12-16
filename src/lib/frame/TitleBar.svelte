<script lang="ts">
  import type { Snippet } from 'svelte'
  import { go } from '../nav.svelte'
  import Logo from '../ui/Logo.svelte'
  import WindowControls from './WindowControls.svelte'

  let {
    center,
    actions,
  }: { center?: Snippet; actions?: Snippet } = $props()
</script>

<!-- The bar doubles as the window title bar, so empty areas drag the window -->
<header data-tauri-drag-region>
  <button class="brand" aria-label="Home" title="Home (Ctrl+0)" onclick={() => go('home')}>
    <Logo />
    <span class="word">quadra</span>
  </button>
  <div class="center" data-tauri-drag-region>{@render center?.()}</div>
  <div class="actions" data-tauri-drag-region>{@render actions?.()}</div>
  <WindowControls />
</header>

<style>
  header {
    height: 52px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 12px;
    padding-left: 10px;
    border-bottom: 1px solid var(--border);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 36px;
    padding: 0 8px 0 6px;
    border: 0;
    background: transparent;
  }
  /* The name is set in the editor font, like a prompt */
  .word {
    font-family: var(--mono);
    font-weight: 600;
    font-size: 17px;
    letter-spacing: -0.4px;
  }
  /* The logo alone on a narrow window, so the screen's own controls fit */
  @media (max-width: 1200px) {
    .brand .word {
      display: none;
    }
  }
  .center {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 4px;
  }
</style>
