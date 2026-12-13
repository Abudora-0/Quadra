<script lang="ts">
  import ToolFrame from '../frame/ToolFrame.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
</script>

<ToolFrame statusLeft="Packs are checked against the publisher's checksum before use">
  {#snippet actions()}
    <span class="note" data-tauri-drag-region>Nothing touches PATH or needs admin rights.</span>
  {/snippet}

  <main>
    <header>
      <h1>Packs</h1>
      <p>Install only what you use. Each pack comes from the official source.</p>
    </header>
    <EmptyState icon="box" title="Pack installer is on the way" text="Languages and databases will be listed here with their size and an Install button." />
  </main>
</ToolFrame>

<style>
  .note {
    font-size: 13px;
    color: var(--soft);
  }
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 24px 32px;
  }
  h1 {
    margin: 0;
    font-size: 30px;
  }
  p {
    margin: 2px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
</style>
