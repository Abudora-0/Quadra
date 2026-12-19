<script lang="ts">
  import type { Documents } from '../api'
  import JsonNode from './JsonNode.svelte'
  import { scalar } from './json'

  let { result }: { result: Documents } = $props()

  /** Null leaves only the first document open */
  let all = $state<boolean | null>(null)
  // A count or a message is one value, not a document
  const single = $derived(!result.found && result.docs.length === 1 ? scalar(result.docs[0]) : null)
</script>

<div class="scroll">
  {#if single}
    <p class="single">{typeof result.docs[0] === 'string' ? result.docs[0] : single.text}</p>
  {:else if !result.docs.length}
    <p>The query ran and matched no documents.</p>
  {:else}
    {#if result.docs.length > 1}
      <div class="tools">
        <button onclick={() => (all = true)}>Expand all</button>
        <button onclick={() => (all = false)}>Collapse all</button>
      </div>
    {/if}
    {#key all}
      {#each result.docs as doc, i}
        <div class="document">
          <JsonNode value={doc} number={result.found ? i + 1 : undefined} expanded={all ?? i === 0} />
        </div>
      {/each}
    {/key}
    {#if result.more}
      <p>Showing the first {result.docs.length}. Use skip() and limit() to see the rest.</p>
    {/if}
  {/if}
</div>

<style>
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    user-select: text;
  }
  .tools {
    position: sticky;
    top: 0;
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    padding: 4px 12px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
  }
  .tools button {
    height: 24px;
    padding: 0 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    font-size: 12px;
    color: var(--muted);
  }
  .tools button:hover {
    background: var(--raised);
    color: var(--text);
  }
  .document {
    padding: 4px 8px;
    border-bottom: 1px solid var(--border);
  }
  p {
    margin: 0;
    padding: 10px 14px;
    font-size: 12px;
    color: var(--muted);
  }
  .single {
    font: 20px/28px var(--mono);
    color: var(--text);
  }
</style>
