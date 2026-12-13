<script lang="ts">
  import ToolFrame from '../frame/ToolFrame.svelte'
  import EmptyState from '../ui/EmptyState.svelte'

  const types = ['Flowchart', 'Class', 'Sequence', 'ER', 'DFD', 'Use case']
  let type = $state('Flowchart')
</script>

<ToolFrame statusLeft="{type} diagram" statusCenter="Diagram editor: draw.io">
  {#snippet center()}
    {#each types as item}
      <button class="chip" aria-pressed={item === type} onclick={() => (type = item)}>{item}</button>
    {/each}
  {/snippet}

  {#snippet actions()}
    <button class="btn" disabled>Export</button>
  {/snippet}

  <aside class="shapes" aria-label="Shapes">
    <div class="label">{type} shapes</div>
    <p>Shapes appear here with the editor.</p>
  </aside>

  <main>
    <EmptyState icon="diagram" title="Diagrams are on the way" text="Drag and drop editing, code mode and export arrive in a later build." />
  </main>

  <aside class="properties" aria-label="Properties">
    <div class="label">Selected</div>
    <p>Nothing selected</p>
  </aside>
</ToolFrame>

<style>
  aside {
    flex: none;
    padding: 16px;
    background: var(--editor);
  }
  .shapes {
    width: 232px;
    border-right: 1px solid var(--border);
  }
  .properties {
    width: 264px;
    border-left: 1px solid var(--border);
  }
  p {
    font-size: 13px;
    color: var(--muted);
  }
  /* Dotted canvas, as in the designs */
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    background-image: radial-gradient(var(--border) 1px, transparent 1px);
    background-size: 24px 24px;
  }
</style>
