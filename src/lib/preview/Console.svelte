<script lang="ts">
  import { preview, type Log } from '../preview.svelte'
  import { findNode, openFile } from '../project.svelte'

  let list: HTMLDivElement
  // Stays at the newest line until the user scrolls up to read
  let follow = true

  const errors = $derived(preview.logs.filter((log) => log.level === 'error').length)
  const others = $derived(preview.logs.length - errors)

  $effect(() => {
    preview.logs.length
    if (follow) list.scrollTop = list.scrollHeight
  })

  function open(log: Log) {
    if (findNode(log.file)) openFile(log.file, log.line ?? undefined)
  }
</script>

<section aria-label="Console">
  <header>
    <span class="title">Console</span>
    <span class="count">
      <span class:bad={errors}>{errors} {errors === 1 ? 'error' : 'errors'}</span>,
      {others} {others === 1 ? 'log' : 'logs'}
    </span>
    <button disabled={!preview.logs.length} onclick={() => (preview.logs = [])}>Clear</button>
  </header>
  <div class="list" role="log" aria-label="Page console" bind:this={list} onscroll={() => (follow = list.scrollHeight - list.scrollTop - list.clientHeight < 24)}>
    {#each preview.logs as log (log.id)}
      <div class="entry {log.level}">
        <span class="text">{log.text}</span>
        {#if log.file}
          <button class="source" title="Show this line" onclick={() => open(log)}>
            {log.file}{log.line ? `:${log.line}` : ''}
          </button>
        {/if}
      </div>
    {:else}
      <p>Messages and errors from the page appear here.</p>
    {/each}
  </div>
</section>

<style>
  section {
    height: 136px;
    flex: none;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 0 0 14px 14px;
    background: var(--bg);
  }
  header {
    height: 32px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 8px 0 14px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
  }
  .title {
    flex: 1;
    font-weight: 600;
  }
  .count {
    color: var(--muted);
  }
  .bad {
    color: var(--danger);
  }
  header button {
    height: 24px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    font-size: 12px;
  }
  header button:hover:enabled {
    background: var(--raised);
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 6px 0;
    font-family: var(--mono);
    font-size: 12px;
    line-height: 20px;
    user-select: text;
  }
  .entry {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 0 14px;
  }
  .text {
    flex: 1;
    min-width: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .error {
    color: var(--danger);
  }
  .warn {
    color: var(--syn-number);
  }
  .debug {
    color: var(--muted);
  }
  .source {
    flex: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
  }
  .source:hover {
    color: var(--text);
    text-decoration: underline;
  }
  p {
    margin: 0;
    padding: 0 14px;
    color: var(--muted);
  }
</style>
