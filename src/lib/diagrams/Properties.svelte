<script lang="ts">
  import Icon from '../ui/Icon.svelte'
  import { connectors, swatches, type Canvas, type CanvasState, type DiagramType, type Row } from './catalog'

  let { canvas, view, type }: { canvas: Canvas; view: CanvasState; type: DiagramType } = $props()

  const selection = $derived(view.selection)
  const box = $derived(selection.box)
  let name = $state<HTMLInputElement | HTMLTextAreaElement>()

  /** A double click on the canvas lands here */
  export function focusName() {
    name?.focus()
    name?.select()
  }

  const lines = (text: string) => text.split('\n').filter((line) => line.trim())

  function setRow(index: number, change: Partial<Row>) {
    canvas.setBox({ ...box!, rows: box!.rows!.map((row, i) => (i === index ? { ...row, ...change } : row)) })
  }

  function addRow() {
    const rows = box!.rows ?? []
    canvas.setBox({ ...box!, rows: [...rows, { name: `field_${rows.length + 1}`, type: 'text', pk: false, fk: false }] })
  }

  const removeRow = (index: number) => canvas.setBox({ ...box!, rows: box!.rows!.filter((_, i) => i !== index) })
</script>

<div class="label">Selected</div>

{#if selection.kind === 'none'}
  <p>Click a shape or a line to edit it. Drag on empty space to pick several.</p>
  <p>Scroll to move around, Ctrl and scroll to zoom, right drag to pan.</p>
{:else}
  <div class="title">
    <strong>{selection.kind === 'many' ? selection.what : selection.label || selection.what}</strong>
    {#if selection.kind !== 'many'}<span>{selection.what.toLowerCase()}</span>{/if}
  </div>

  {#if box}
    <label>
      Name
      <input bind:this={name} value={box.name} spellcheck="false" onchange={(e) => canvas.rename(e.currentTarget.value)} />
    </label>

    {#if box.kind === 'entity'}
      <div class="heading">Fields</div>
      <div class="rows">
        {#each box.rows ?? [] as row, i (i)}
          <div class="row">
            <input class="field" aria-label="Field name" value={row.name} spellcheck="false" onchange={(e) => setRow(i, { name: e.currentTarget.value })} />
            <input class="type" aria-label="Field type" value={row.type} spellcheck="false" onchange={(e) => setRow(i, { type: e.currentTarget.value })} />
            <button class="key pk" aria-label="Primary key" title="Primary key" aria-pressed={row.pk} onclick={() => setRow(i, { pk: !row.pk })}>PK</button>
            <button class="key fk" aria-label="Foreign key" title="Foreign key" aria-pressed={row.fk} onclick={() => setRow(i, { fk: !row.fk })}>FK</button>
            <button class="drop" aria-label="Remove field" title="Remove field" onclick={() => removeRow(i)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        {/each}
      </div>
      <button class="add" onclick={addRow}>Add field</button>
    {:else}
      <label>
        Attributes, one per line
        <textarea rows={Math.max(3, (box.attributes?.length ?? 0) + 1)} spellcheck="false" value={box.attributes?.join('\n') ?? ''} onchange={(e) => canvas.setBox({ ...box, attributes: lines(e.currentTarget.value) })}></textarea>
      </label>
      <label>
        Methods, one per line
        <textarea rows={Math.max(3, (box.methods?.length ?? 0) + 1)} spellcheck="false" value={box.methods?.join('\n') ?? ''} onchange={(e) => canvas.setBox({ ...box, methods: lines(e.currentTarget.value) })}></textarea>
      </label>
    {/if}
  {:else if selection.kind === 'shape'}
    <label>
      Text
      <textarea bind:this={name} rows="2" value={selection.label} onchange={(e) => canvas.rename(e.currentTarget.value)}></textarea>
    </label>
  {:else if selection.kind === 'edge'}
    <label>
      Label
      <input bind:this={name} value={selection.label} onchange={(e) => canvas.rename(e.currentTarget.value)} />
    </label>
    <div class="heading">Type</div>
    <div class="types">
      {#each connectors[type] as item (item.id)}
        <button aria-pressed={item.id === selection.connector} onclick={() => canvas.connect(item.id)}>{item.name}</button>
      {/each}
    </div>
  {/if}

  <div class="heading">Colour</div>
  <div class="swatches">
    {#each swatches as swatch (swatch.name)}
      <button
        aria-label={swatch.name}
        title={swatch.name}
        aria-pressed={selection.color.toUpperCase() === swatch.color}
        style:background={swatch.color}
        onclick={() => canvas.setColor(swatch.color)}
      ></button>
    {/each}
  </div>

  <div class="actions">
    {#if selection.kind !== 'edge'}
      <button class="btn" onclick={() => canvas.duplicate()}>Duplicate</button>
    {/if}
    <button class="btn" onclick={() => canvas.remove()}>Delete</button>
  </div>
{/if}

{#if view.code !== null && view.shapes > 0}
  <div class="source">
    <div class="label">Code view, read only</div>
    <pre>{view.code}</pre>
  </div>
{/if}

<style>
  p {
    margin: 10px 0 0;
    font-size: 13px;
    line-height: 19px;
    color: var(--muted);
  }
  .title {
    margin: 8px 0 12px;
    overflow-wrap: anywhere;
  }
  .title strong {
    font-size: 16px;
    margin-right: 6px;
  }
  .title span {
    font-size: 12px;
    color: var(--muted);
  }
  label,
  .heading {
    display: block;
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--muted);
  }
  label {
    margin-bottom: 12px;
  }
  input,
  textarea {
    width: 100%;
    border: 1px solid var(--border-strong);
    border-radius: 9px;
    background: var(--bg);
    color: var(--text);
    font: 13px var(--ui);
  }
  input {
    height: 34px;
    padding: 0 10px;
  }
  label input,
  label textarea {
    display: block;
    margin-top: 6px;
  }
  textarea {
    padding: 8px 10px;
    line-height: 19px;
    resize: none;
    max-height: 200px;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 2px;
    border-radius: 8px;
    background: var(--panel);
  }
  .row input {
    height: 28px;
    padding: 0 6px;
    border-radius: 6px;
    border-color: transparent;
    background: transparent;
    font-size: 12px;
  }
  .row input:hover,
  .row input:focus {
    border-color: var(--border-strong);
    background: var(--bg);
  }
  .row .field {
    flex: 1;
    min-width: 0;
  }
  .row .type {
    width: 62px;
    flex: none;
    color: var(--muted);
  }
  .key {
    width: 24px;
    height: 20px;
    flex: none;
    padding: 0;
    border-radius: 5px;
    border: 1px solid var(--border);
    background: transparent;
    color: var(--muted);
    font-size: 10px;
    font-weight: 700;
    opacity: 0.6;
  }
  .key[aria-pressed='true'] {
    opacity: 1;
    border-color: transparent;
    color: var(--bg);
  }
  .pk[aria-pressed='true'] {
    background: var(--accent);
  }
  .fk[aria-pressed='true'] {
    background: #60cdff;
  }
  .drop {
    width: 18px;
    height: 24px;
    flex: none;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
  }
  .drop:hover {
    color: var(--danger);
  }
  .add {
    width: 100%;
    height: 30px;
    margin: 6px 0 14px;
    border: 1px dashed var(--border-strong);
    border-radius: 8px;
    background: transparent;
    font-size: 12px;
    color: var(--soft);
  }
  .add:hover {
    background: var(--panel);
  }
  .types {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 14px;
  }
  .types button {
    height: 28px;
    padding: 0 9px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: transparent;
    font-size: 12px;
  }
  .types button[aria-pressed='true'] {
    border-color: var(--border-strong);
    background: var(--raised);
    font-weight: 600;
  }
  .swatches {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
  }
  .swatches button {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid transparent;
    padding: 0;
  }
  .swatches button[aria-pressed='true'] {
    border-color: var(--text);
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .source {
    margin-top: auto;
    padding-top: 16px;
    min-height: 0;
  }
  pre {
    max-height: 150px;
    overflow: auto;
    margin: 8px 0 0;
    padding: 10px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--bg);
    font: 11px/17px var(--mono);
    color: var(--soft);
    user-select: text;
  }
</style>
