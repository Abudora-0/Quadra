<script lang="ts">
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { app, setLanguage } from '../nav.svelte'
  import { languages } from '../theme/themes'
  import EmptyState from '../ui/EmptyState.svelte'
  import Icon from '../ui/Icon.svelte'

  const language = $derived(app.language)
</script>

<ToolFrame logoAccent={language.theme.accent} statusLeft={language.pack} statusCenter="UTF-8">
  {#snippet center()}
    {#each languages as item}
      <button class="chip" aria-pressed={item.name === language.name} onclick={() => setLanguage(item.name)}>
        <span class="dot" style:background={item.dot}></span>{item.name}
      </button>
    {/each}
  {/snippet}

  {#snippet actions()}
    <button class="btn" disabled>Stop</button>
    <button class="btn primary" disabled title="Running code is not available yet">
      <Icon name="play" size={12} />Run
    </button>
  {/snippet}

  <aside aria-label="Files">
    <div>
      <div class="label">Project</div>
      <p>No folder open</p>
    </div>
    <div class="theme">
      <div class="label">Theme</div>
      <div class="theme-row">
        <span>{language.name}</span>
        <span class="swatches">
          <span style:background="var(--panel)"></span>
          <span style:background="var(--border-strong)"></span>
          <span style:background="var(--accent)"></span>
        </span>
      </div>
    </div>
  </aside>

  <main>
    <div class="tabs">
      <span class="tab">{language.file}</span>
    </div>
    <div class="editor">
      <EmptyState icon="code" title="Editor coming next" text="Writing, saving and running files arrive in the next build." />
    </div>
    <section class="output" aria-label="Output">
      <div class="output-bar">
        <span class="current">Output</span>
        <span>Input</span>
        <span>Problems 0</span>
      </div>
      <div class="console">$ {language.command}</div>
      <div class="stdin">
        <label for="stdin">STDIN</label>
        <input id="stdin" disabled placeholder="Type input for the program and press Enter" />
      </div>
    </section>
  </main>
</ToolFrame>

<style>
  aside {
    width: 232px;
    flex: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 16px 10px;
    background: var(--editor);
    border-right: 1px solid var(--border);
  }
  aside .label {
    padding: 0 8px;
  }
  aside p {
    margin: 6px 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .theme {
    padding: 12px 4px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--raised);
  }
  .theme-row {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    padding: 0 8px;
    font-size: 13px;
    font-weight: 600;
  }
  .swatches {
    display: flex;
    gap: 4px;
  }
  .swatches span {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    border: 1px solid var(--border-strong);
  }

  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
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
    padding: 0 16px;
    display: flex;
    align-items: center;
    border-bottom: 2px solid var(--accent);
    font-size: 13px;
    font-weight: 600;
  }
  .editor {
    flex: 1;
    min-height: 0;
    display: flex;
    background: var(--editor);
  }
  .output {
    height: 228px;
    flex: none;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border-top: 1px solid var(--border);
  }
  .output-bar {
    height: 40px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
    color: var(--muted);
  }
  .current {
    color: var(--text);
    font-weight: 600;
  }
  .console {
    flex: 1;
    min-height: 0;
    padding: 12px 16px;
    font: 13px/22px var(--mono);
    color: var(--muted);
  }
  .stdin {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .stdin input {
    flex: 1;
    height: 28px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    font-size: 13px;
  }
</style>
