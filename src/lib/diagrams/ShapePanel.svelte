<script lang="ts">
  import { database, engine } from '../data.svelte'
  import { go } from '../nav.svelte'
  import { connectors, diagramTypes, shapes, type DiagramType } from './catalog'

  let {
    type,
    connector,
    onadd,
    onconnect,
    ondatabase,
  }: {
    type: DiagramType
    /** What the next connection will be */
    connector: string
    onadd: (shape: string) => void
    onconnect: (connector: string) => void
    ondatabase: () => void
  } = $props()

  const name = $derived(diagramTypes.find((item) => item.id === type)!.name)
  const source = $derived(engine() ? database().split('/').pop() : '')

  function drag(e: DragEvent, id: string) {
    e.dataTransfer!.setData('text/quadra-shape', id)
    e.dataTransfer!.effectAllowed = 'copy'
  }
</script>

<div class="label">{name} shapes</div>
<div class="grid">
  {#each shapes[type] as item (item.id)}
    <button
      class="tile"
      draggable="true"
      ondragstart={(e) => drag(e, item.id)}
      onclick={() => onadd(item.id)}
      title="Drag onto the canvas, or click to add"
    >
      <svg width="30" height="20" viewBox="0 0 30 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
        <path d={item.icon} />
      </svg>
      <span>{item.name}</span>
    </button>
  {/each}
</div>

<div class="label">Connectors</div>
<div class="connectors">
  {#each connectors[type] as item (item.id)}
    <button aria-pressed={item.id === connector} onclick={() => onconnect(item.id)}>
      <span>{item.name}</span>
      <span class="hint">{item.hint}</span>
    </button>
  {/each}
</div>
<p>
  {type === 'seq'
    ? 'Pick one lifeline, Shift click another, then choose a message.'
    : type === 'mind'
      ? 'Drag from the arrows around a topic to grow a branch.'
      : 'Drag from the arrows around a shape, or Shift click two and pick a connector.'}
</p>

{#if type === 'er'}
  <div class="card">
    <strong>From a database</strong>
    {#if source}
      <p>Draw the tables of {source}. Moving boxes never changes the database.</p>
      <button class="btn primary" onclick={ondatabase}>Open {source}</button>
    {:else}
      <p>Draw the tables of a database as an ER diagram.</p>
      <button class="btn primary" onclick={() => go('data')}>Choose a database</button>
    {/if}
  </div>
{/if}

<style>
  .label {
    margin-bottom: 8px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 16px;
  }
  .tile {
    height: 68px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 0 4px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--panel);
    font-size: 12px;
    line-height: 14px;
    text-align: center;
    cursor: grab;
  }
  .tile svg {
    color: var(--accent);
  }
  .tile:hover {
    background: var(--raised);
    border-color: var(--border-strong);
  }
  .connectors {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .connectors button {
    height: 34px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 10px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    font-size: 13px;
  }
  .connectors button:hover {
    background: var(--panel);
  }
  .connectors button[aria-pressed='true'] {
    background: var(--raised);
    font-weight: 600;
  }
  .hint {
    font: 12px var(--mono);
    color: var(--accent);
  }
  p {
    margin: 8px 0 12px;
    font-size: 12px;
    line-height: 17px;
    color: var(--muted);
  }
  .card {
    margin-top: auto;
    padding: 12px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--panel);
    font-size: 13px;
  }
  .card p {
    margin: 4px 0 10px;
    overflow-wrap: anywhere;
  }
  .primary {
    width: 100%;
    justify-content: center;
    border-color: var(--accent);
    background: var(--accent);
    color: var(--bg);
    font-weight: 700;
  }
  .primary:hover:enabled {
    filter: brightness(1.1);
  }
</style>
