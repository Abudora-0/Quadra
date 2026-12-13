<script lang="ts">
  import ToolFrame from '../frame/ToolFrame.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
  import Icon from '../ui/Icon.svelte'

  const engines = [
    { name: 'SQLite', dot: '#8FB4E8' },
    { name: 'MySQL', dot: '#5CC8E0' },
    { name: 'MongoDB', dot: '#5EDC8A' },
    { name: 'SQL Server', dot: '#FF6B6B' },
  ]
  let engine = $state('SQLite')
</script>

<ToolFrame logoAccent="#5CC8E0" statusLeft={engine === 'SQLite' ? 'SQLite, built in' : engine}>
  {#snippet center()}
    {#each engines as item}
      <button class="chip" aria-pressed={item.name === engine} onclick={() => (engine = item.name)}>
        <span class="dot" style:background={item.dot}></span>{item.name}
      </button>
    {/each}
  {/snippet}

  {#snippet actions()}
    <button class="btn" disabled>Run selection</button>
    <button class="btn primary" disabled title="Queries are not available yet">
      <Icon name="play" size={12} />Run
    </button>
  {/snippet}

  <aside aria-label="Database">
    <div class="label">Tables</div>
    <p>No database open</p>
    <div class="label practice">Practice databases</div>
    {#each ['Library', 'Hospital', 'Online shop'] as name}
      <button disabled>{name}</button>
    {/each}
  </aside>

  <main>
    <div class="editor">
      <EmptyState icon="database" title="Databases are on the way" text="The SQL editor, results grid and practice databases arrive in a later build." />
    </div>
    <div class="results">
      <span class="current">Result</span>
      <span>Messages</span>
      <span>Schema</span>
    </div>
    <div class="grid"></div>
  </main>
</ToolFrame>

<style>
  aside {
    width: 264px;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 16px 12px;
    border-right: 1px solid var(--border);
    background: var(--editor);
  }
  .label {
    padding: 0 8px;
  }
  p {
    margin: 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .practice {
    margin: 20px 0 6px;
  }
  aside button {
    height: 30px;
    padding: 0 8px;
    border: 0;
    background: transparent;
    text-align: left;
    font-size: 13px;
  }
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .editor {
    flex: 1;
    min-height: 0;
    display: flex;
    background: var(--editor);
  }
  .results {
    height: 46px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 16px;
    border-block: 1px solid var(--border);
    background: var(--panel);
    font-size: 13px;
    color: var(--muted);
  }
  .current {
    color: var(--text);
    font-weight: 600;
  }
  .grid {
    height: 45%;
    background: var(--panel);
  }
</style>
