<script lang="ts">
  import { cancelInstall, installPack, megabytes, packs, packStatus, useExisting } from '../packs.svelte'

  const found = $derived(packs.found.php)
  const size = $derived(megabytes(packStatus('php')?.download_bytes ?? 0))
  const progress = $derived(packs.progress)
</script>

<div class="card">
  {#if packs.installing === 'php'}
    <strong>
      {progress?.stage === 'verify' ? 'Checking the download' : progress?.stage === 'unpack' ? 'Unpacking PHP 8.3' : 'Downloading PHP 8.3'}
    </strong>
    <div class="meter"><span style:width="{progress ? (progress.done / progress.total) * 100 : 0}%"></span></div>
    <div class="row">
      <span>{megabytes(progress?.done ?? 0)} of {size} MB</span>
      {#if !progress || progress.stage === 'download'}
        <button class="btn" onclick={cancelInstall}>Cancel</button>
      {/if}
    </div>
  {:else if packs.detecting}
    <p>Checking this PC for PHP</p>
  {:else}
    {#if found}
      <strong>PHP {found.version} is already on this PC</strong>
      <p title={found.path}>Use it with no download, or get Quadra's own copy, {size} MB.</p>
    {:else}
      <strong>PHP 8.3 is needed to show this page</strong>
      <p>A {size} MB download from php.net. It goes into Quadra's pack folder.</p>
    {/if}
    {#if packs.errors.php}<p class="error" role="alert">{packs.errors.php}</p>{/if}
    <div class="row">
      {#if found}
        <button class="btn primary" onclick={() => useExisting('php')}>Use it</button>
      {/if}
      <button class="btn" class:primary={!found} disabled={!!packs.installing} onclick={() => installPack('php')}>
        {packs.errors.php ? 'Try again' : found ? 'Download' : 'Install'}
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
