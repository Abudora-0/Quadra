<script lang="ts">
  import { app, go, tools } from '../nav.svelte'
  import { update } from '../update.svelte'
  import Icon from '../ui/Icon.svelte'
</script>

<nav aria-label="Tools">
  <div>
    {#each tools as tool, i}
      <button
        aria-label={tool.label}
        aria-current={app.screen === tool.screen ? 'page' : undefined}
        title="{tool.label} (Ctrl+{i + 1})"
        onclick={() => go(tool.screen)}
      >
        <Icon name={tool.icon} />
      </button>
    {/each}
  </div>
  <button
    aria-label="Settings"
    aria-current={app.screen === 'settings' ? 'page' : undefined}
    title="Settings (Ctrl+,)"
    onclick={() => go('settings')}
  >
    <Icon name="sliders" />
    {#if update.latest}<i class="badge" aria-label="An update is available"></i>{/if}
  </button>
</nav>

<style>
  .badge {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }
  nav {
    width: 56px;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 12px 0;
    border-right: 1px solid var(--border);
  }
  div {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  button {
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 11px;
    background: transparent;
    color: var(--muted);
    position: relative;
    display: grid;
    place-items: center;
    transition:
      background-color 0.1s,
      color 0.1s;
  }
  button:hover:enabled {
    background: var(--panel);
    color: var(--text);
  }
  button[aria-current] {
    background: var(--raised);
    color: var(--accent);
  }
</style>
