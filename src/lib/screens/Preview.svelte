<script lang="ts">
  import ToolFrame from '../frame/ToolFrame.svelte'
  import EmptyState from '../ui/EmptyState.svelte'

  const sizes = ['Desktop', 'Tablet', 'Phone']
  let size = $state('Desktop')
</script>

<ToolFrame statusLeft="Built-in static server, no pack needed" statusCenter={size}>
  {#snippet actions()}
    <button class="btn" disabled>Open in browser</button>
    <button class="btn primary" disabled>Reload</button>
  {/snippet}

  <section class="source">
    <div class="tabs">
      <span class="tab current">index.html</span>
      <span class="tab">style.css</span>
      <span class="tab">app.js</span>
    </div>
    <EmptyState icon="code" title="Live preview is on the way" text="Edit HTML, CSS and JavaScript here and see the page update beside it." />
  </section>

  <section class="browser">
    <div class="address">
      <div class="url">localhost</div>
      <div class="sizes" role="group" aria-label="Preview size">
        {#each sizes as item}
          <button aria-pressed={item === size} onclick={() => (size = item)}>{item}</button>
        {/each}
      </div>
    </div>
    <div class="stage">
      <div class="page" style:max-width={size === 'Phone' ? '375px' : size === 'Tablet' ? '600px' : 'none'}></div>
    </div>
    <div class="console">Console</div>
  </section>
</ToolFrame>

<style>
  section {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .source {
    flex: 0 0 36%;
    background: var(--editor);
    border-right: 1px solid var(--border);
  }
  .tabs {
    height: 40px;
    flex: none;
    display: flex;
    align-items: flex-end;
    padding: 0 12px;
    border-bottom: 1px solid var(--border);
  }
  .tab {
    height: 38px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    border-bottom: 2px solid transparent;
    font-size: 13px;
    color: var(--muted);
  }
  .tab.current {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  .browser {
    background: var(--panel);
    padding: 0 16px 16px;
  }
  .address {
    height: 48px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .url {
    flex: 1;
    height: 34px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--bg);
    font-size: 13px;
    color: var(--muted);
  }
  .sizes {
    display: flex;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    overflow: hidden;
  }
  .sizes button {
    height: 32px;
    padding: 0 11px;
    border: 0;
    background: transparent;
    font-size: 12px;
  }
  .sizes button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--bg);
    font-weight: 700;
  }
  .sizes button:focus-visible {
    outline-offset: -3px;
  }
  .stage {
    flex: 1;
    min-height: 0;
    display: flex;
    justify-content: center;
  }
  .page {
    width: 100%;
    border-radius: 14px 14px 0 0;
    background: #f5f7f3;
  }
  .console {
    height: 132px;
    flex: none;
    padding: 10px 14px;
    border: 1px solid var(--border);
    border-radius: 0 0 14px 14px;
    background: var(--bg);
    font-size: 12px;
    font-weight: 600;
  }
</style>
