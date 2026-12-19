<script lang="ts">
  import Icon from '../ui/Icon.svelte'
  import { preview, scalar } from './json'
  import JsonNode from './JsonNode.svelte'

  let {
    name = '',
    value,
    number,
    expanded = false,
  }: { name?: string; value: unknown; number?: number; expanded?: boolean } = $props()

  // Only the starting state, clicking decides after that
  // svelte-ignore state_referenced_locally
  let open = $state(expanded)
  const simple = $derived(scalar(value))
</script>

{#if simple}
  <div class="line leaf">
    {#if number !== undefined}<span class="number-of">{number}</span>{/if}
    {#if name}<span class="key">{name}:</span>{/if}
    <span class={simple.kind}>{simple.text}</span>
  </div>
{:else}
  <button class="line" aria-expanded={open} onclick={() => (open = !open)}>
    <span class="chevron" class:open><Icon name="chevron" size={11} /></span>
    {#if number !== undefined}<span class="number-of">{number}</span>{/if}
    {#if name}<span class="key">{name}:</span>{/if}
    <span class="preview">{open ? (Array.isArray(value) ? `${value.length} in [ ]` : '') : preview(value)}</span>
  </button>
  {#if open}
    <div class="children">
      {#each Object.entries(value as object) as [key, child] (key)}
        <JsonNode name={key} value={child} />
      {/each}
    </div>
  {/if}
{/if}

<style>
  .line {
    width: 100%;
    min-height: 22px;
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 1px 8px 1px 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    font: 12px/20px var(--mono);
  }
  button.line:hover {
    background: var(--raised);
  }
  button.line:focus-visible {
    outline-offset: -2px;
  }
  /* Lines up with the text beside a chevron */
  .leaf {
    padding-left: 21px;
    overflow-wrap: anywhere;
  }
  .chevron {
    width: 11px;
    flex: none;
    align-self: center;
    display: flex;
    color: var(--muted);
  }
  .chevron.open {
    transform: rotate(90deg);
  }
  .number-of {
    min-width: 22px;
    flex: none;
    color: var(--muted);
    user-select: none;
  }
  .key {
    flex: none;
    color: var(--soft);
  }
  .preview {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
  }
  .children {
    margin-left: 9px;
    padding-left: 8px;
    border-left: 1px solid var(--border);
  }
  .string {
    color: var(--syn-string);
  }
  .number {
    color: var(--syn-number);
  }
  .keyword {
    color: var(--syn-keyword);
  }
  .type {
    color: var(--syn-type);
  }
</style>
