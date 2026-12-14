<script lang="ts">
  import { cancelInstall, installPack, megabytes, packInfo, packs, packStatus, useExisting } from '../packs.svelte'

  /** Offers a missing pack right where it is needed. */
  let { id, title }: { id: string; title: string } = $props()

  const info = $derived(packInfo[id])
  const found = $derived(packs.found[id])
  const warning = $derived(packStatus(id)?.warning)
  const size = $derived(megabytes(packStatus(id)?.download_bytes ?? 0))
  // Another pack's progress is not this one's
  const progress = $derived(packs.installing === id ? packs.progress : null)
</script>

<div class="card">
  {#if packs.installing === id}
    <strong>
      {progress?.stage === 'verify' ? 'Checking the download' : progress?.stage === 'unpack' ? `Unpacking ${info.name}` : `Downloading ${info.name}`}
    </strong>
    <div class="meter"><span style:width="{progress ? (progress.done / progress.total) * 100 : 0}%"></span></div>
    <div class="row">
      <span>{megabytes(progress?.done ?? 0)} of {size} MB</span>
      {#if !progress || progress.stage === 'download'}
        <button class="btn" onclick={cancelInstall}>Cancel</button>
      {/if}
    </div>
  <!-- Database servers are never looked for on this PC, so there is nothing to wait for -->
  {:else if packs.detecting && id !== 'mariadb' && id !== 'mongodb'}
    <p>Checking this PC for {info.name}</p>
  {:else}
    {#if found}
      <strong>{info.name.split(' ')[0]} {found.version} is already on this PC</strong>
      <p title={found.path}>Use it with no download, or get Quadra's own copy, {size} MB.</p>
    {:else}
      <strong>{title}</strong>
      <p>Downloads {size} MB from {info.source}. It goes into Quadra's pack folder.</p>
    {/if}
    {#if warning}<p class="error">{warning}</p>{/if}
    {#if packs.errors[id]}<p class="error" role="alert">{packs.errors[id]}</p>{/if}
    <div class="row">
      {#if found}
        <button class="btn primary" onclick={() => useExisting(id)}>Use it</button>
      {/if}
      <button class="btn" class:primary={!found} disabled={!!packs.installing} onclick={() => installPack(id)}>
        {packs.errors[id] ? 'Try again' : found ? 'Download' : 'Install'}
      </button>
    </div>
  {/if}
</div>

<style>
  .card {
    width: min(420px, 100% - 32px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 24px;
    border-radius: 18px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    color: var(--text);
    text-align: center;
  }
  p {
    margin: 0;
    font-size: 13px;
    line-height: 20px;
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .meter {
    width: 100%;
    height: 6px;
    border-radius: 3px;
    background: var(--border);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
</style>
