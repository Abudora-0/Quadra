<script lang="ts">
  import type { Snippet } from 'svelte'
  import { go } from '../nav.svelte'
  import Logo from '../ui/Logo.svelte'
  import WindowControls from './WindowControls.svelte'

  /** `center` holds the screen's switcher, `actions` its buttons. Both sit in the same places on every screen. */
  let { center, actions }: { center?: Snippet; actions?: Snippet } = $props()
</script>

<!-- The bar doubles as the window title bar, so empty areas drag the window -->
<header data-tauri-drag-region>
  <button class="brand" aria-label="Home" title="Home (Ctrl+0)" onclick={() => go('home')}>
    <Logo size={26} />
    <span class="word">quadra</span>
  </button>
  {#if center}<span class="rule" aria-hidden="true"></span>{/if}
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
    gap: 14px;
    padding-left: 15px;
    border-bottom: 1px solid var(--border);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 11px;
    height: 36px;
    padding: 0 6px 0 0;
    border: 0;
    border-radius: 9px;
    background: transparent;
  }
  /* The name is set in the editor font, like a prompt */
  .word {
    font-family: var(--mono);
    font-weight: 600;
    font-size: 16px;
    letter-spacing: -0.4px;
  }
  .rule {
    width: 1px;
    height: 20px;
    flex: none;
    background: var(--border-strong);
  }
  /* Everything the screen puts here starts at the same place, right after the title */
  .center {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    padding-left: 6px;
    container-type: inline-size;
    container-name: bar;
  }
  .actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 6px;
  }
  /* The logo alone on a narrow window, so the screen's own controls fit */
  @media (max-width: 1100px) {
    .word {
      display: none;
    }
  }
</style>
