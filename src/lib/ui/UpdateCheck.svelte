<script lang="ts">
  import { api, type Update } from '../api'
  import { prefs, setPref } from '../prefs.svelte'
  import { update } from '../update.svelte'
  import Toggle from './Toggle.svelte'

  let { version }: { version: string } = $props()

  let busy = $state(false)
  let found = $state<Update | null>(null)
  let problem = $state('')

  async function check() {
    busy = true
    problem = ''
    try {
      found = await api.checkUpdate(version)
      update.latest = found.newer ? found.latest : ''
    } catch (error) {
      found = null
      problem = String(error)
    } finally {
      busy = false
    }
  }
</script>

<div class="row">
  <div class="what">
    <strong>Quadra {version}</strong>
    <span role="status">
      {#if busy}
        Asking GitHub...
      {:else if problem}
        {problem}
      {:else if found?.newer}
        Version {found.latest.replace(/^v/i, '')} is out.
      {:else if found}
        You have the newest version.
      {:else}
        Quadra only asks when you press the button.
      {/if}
    </span>
  </div>
  {#if found?.newer}
    <button class="btn primary" onclick={() => api.openReleasePage(found!.url)}>See what is new</button>
  {/if}
  <button class="btn" disabled={busy || !version} onclick={check}>Check for updates</button>
</div>
<div class="row">
  <div class="what">
    <strong>Check when Quadra starts</strong>
    <span>Off by default. It sends only a request to GitHub, nothing about you.</span>
  </div>
  <Toggle label="Check for updates when Quadra starts" on={prefs.updates} onchange={(on) => setPref('updates', on)} />
</div>

<style>
  .row {
    min-height: 54px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 4px;
    border-top: 1px solid var(--border);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .what span {
    font-size: 12px;
    color: var(--muted);
  }
</style>
