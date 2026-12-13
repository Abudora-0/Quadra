<script lang="ts">
  import type { Snippet } from 'svelte'
  import { memory } from '../memory.svelte'
  import Rail from './Rail.svelte'
  import TitleBar from './TitleBar.svelte'

  let {
    logoAccent,
    center,
    actions,
    statusLeft,
    statusCenter = '',
    children,
  }: {
    logoAccent?: string
    center?: Snippet
    actions?: Snippet
    statusLeft: string
    statusCenter?: string
    children: Snippet
  } = $props()

  // Full bar at this many MB
  const RAM_BAR_MB = 350
</script>

<TitleBar {logoAccent} {center} {actions} />

<div class="body">
  <Rail />
  {@render children()}
</div>

<footer>
  <span>{statusLeft}</span>
  <span class="middle">{statusCenter}</span>
  <span class="ram">
    {#if memory.mb !== null}
      RAM {memory.mb} MB
      <span class="meter"><span style:width="{Math.min(100, (memory.mb / RAM_BAR_MB) * 100)}%"></span></span>
    {/if}
  </span>
</footer>

<style>
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  footer {
    height: 28px;
    flex: none;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: 0 16px;
    background: var(--panel);
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--soft);
  }
  .ram {
    justify-self: end;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .meter {
    width: 64px;
    height: 6px;
    border-radius: 3px;
    background: var(--border);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--accent);
  }
</style>
