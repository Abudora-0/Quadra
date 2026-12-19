<script lang="ts">
  import type { Table } from '../api'

  let { tables }: { tables: Table[] } = $props()
</script>

<div class="schema">
  {#each tables as table (table.name)}
    <section aria-label={table.name}>
      <h3>{table.name}{#if table.view}<small>view</small>{/if}</h3>
      {#each table.columns as column}
        <div class="column">
          <span class="name">{column.name}</span>
          {#if column.pk}<span class="tag pk">PK</span>{/if}
          {#if column.fk}<span class="tag fk" title="Points to {column.fk}">FK</span>{/if}
          <span class="kind">{column.fk ? column.fk : column.kind}</span>
        </div>
      {/each}
    </section>
  {:else}
    <p>This database has no tables yet.</p>
  {/each}
</div>

<style>
  .schema {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    align-content: flex-start;
    gap: 12px;
    padding: 14px 16px;
    user-select: text;
  }
  section {
    min-width: 220px;
    border: 1px solid var(--border-strong);
    border-radius: 14px;
    overflow: hidden;
    background: var(--editor);
  }
  h3 {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
    padding: 8px 12px;
    background: var(--raised);
    font-size: 13px;
  }
  small {
    font-weight: 400;
    color: var(--muted);
  }
  .column {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    font-size: 12px;
    color: var(--soft);
  }
  .column:last-child {
    padding-bottom: 8px;
  }
  .name {
    flex: 1;
  }
  .kind {
    font-size: 11px;
    color: var(--muted);
  }
  .tag {
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 700;
    color: var(--bg);
  }
  .pk {
    background: var(--accent);
  }
  .fk {
    background: var(--syn-type);
  }
  p {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }
</style>
