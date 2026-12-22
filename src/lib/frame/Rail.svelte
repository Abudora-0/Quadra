<script lang="ts">
  import { app, go, tools } from '../nav.svelte'
  import { update } from '../update.svelte'
  import Icon from '../ui/Icon.svelte'
</script>

<nav aria-label="Tools">
  <div class="group">
    {#each tools as tool, i}
      <button
        aria-label={tool.label}
        aria-current={app.screen === tool.screen ? 'page' : undefined}
        title="{tool.label} (Ctrl+{i + 1})"
        onclick={() => go(tool.screen)}
      >
        <Icon name={tool.icon} size={21} />
        <span class="name">{tool.short ?? tool.label}</span>
      </button>
    {/each}
  </div>
  <button
    aria-label="Settings"
    aria-current={app.screen === 'settings' ? 'page' : undefined}
    title="Settings (Ctrl+,)"
    onclick={() => go('settings')}
  >
    <Icon name="sliders" size={21} />
    <span class="name">Settings</span>
    {#if update.latest}<i class="badge" aria-label="An update is available"></i>{/if}
  </button>
</nav>

<style>
  nav {
    width: 72px;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 12px 0;
    border-right: 1px solid var(--border);
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  button {
    width: 60px;
    height: 56px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--muted);
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    transition:
      background-color 0.12s,
      color 0.12s;
  }
  .name {
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.1px;
  }
  button:hover:enabled {
    background: var(--panel);
    color: var(--text);
  }
  button[aria-current] {
    background: var(--raised);
    color: var(--accent);
  }
  /* A small bar on the edge shows where you are */
  button[aria-current]::before {
    content: '';
    position: absolute;
    left: -6px;
    top: 16px;
    bottom: 16px;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--accent);
  }
  /* Eight buttons have to fit the smallest window */
  @media (max-height: 640px) {
    nav {
      padding: 8px 0;
    }
    .group {
      gap: 2px;
    }
    button {
      height: 52px;
      gap: 4px;
    }
  }
  .badge {
    position: absolute;
    top: 8px;
    right: 14px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }
</style>
