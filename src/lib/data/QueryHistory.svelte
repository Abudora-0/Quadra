<script lang="ts">
  import { clearHistory, engines } from '../data.svelte'
  import { allFiles, createEntry } from '../project.svelte'
  import { settings } from '../settings.svelte'
  import Glyph from '../ui/Glyph.svelte'
  import Icon from '../ui/Icon.svelte'

  let { open = $bindable(false) }: { open: boolean } = $props()

  let dialog = $state<HTMLDialogElement>()
  let filter = $state('')

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      filter = ''
      dialog.showModal()
    } else if (!open && dialog.open) dialog.close()
  })

  const items = $derived(
    (settings.history ?? []).filter((item) => !filter || item.sql.toLowerCase().includes(filter.toLowerCase())),
  )

  function when(at: number) {
    const minutes = Math.round((Date.now() - at) / 60000)
    if (minutes < 1) return 'just now'
    if (minutes < 60) return `${minutes} min ago`
    const hours = Math.round(minutes / 60)
    if (hours < 24) return `${hours} h ago`
    return new Date(at).toLocaleDateString()
  }

  /** A query file of its own, which is also how to keep one for good */
  async function useQuery(sql: string, engine: string) {
    const extension = engine === 'mongodb' ? 'mongodb' : 'sql'
    open = false
    let number = 1
    const taken = new Set(allFiles().map((file) => file.path))
    while (taken.has(`history${number}.${extension}`)) number++
    await createEntry(`history${number}.${extension}`, false, `${sql}\n`)
  }
</script>

<dialog bind:this={dialog} aria-label="Query history" onclose={() => (open = false)}>
  <div class="head">
    <h2>Recent queries</h2>
    <button class="close" aria-label="Close" onclick={() => (open = false)}><Icon name="close" size={14} /></button>
  </div>
  <input bind:value={filter} placeholder="Search the history" aria-label="Search the history" spellcheck="false" />
  <div class="list">
    {#each items as item (item.at + item.sql)}
      <div class="item">
        <div class="meta">
          <span class="logo" style:color={engines.find((one) => one.id === item.engine)?.dot}><Glyph name={item.engine} size={14} /></span>
          {engines.find((one) => one.id === item.engine)?.name}, {when(item.at)}
        </div>
        <pre>{item.sql}</pre>
        <button class="small" onclick={() => useQuery(item.sql, item.engine)}>Open in a new file</button>
      </div>
    {:else}
      <p>{filter ? 'Nothing matches.' : 'Queries you run appear here, the newest first.'}</p>
    {/each}
  </div>
  {#if settings.history?.length}
    <div class="foot">
      <span>Keep one by opening it in a file. Only the last 40 are remembered.</span>
      <button class="small" onclick={clearHistory}>Clear history</button>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(620px, calc(100vw - 48px));
    margin: 9vh auto 0;
    padding: 18px;
    border-radius: 14px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 16px 48px #0008;
  }
  dialog::backdrop {
    background: #0006;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  h2 {
    margin: 0;
    font-size: 17px;
  }
  .close {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    display: grid;
    place-items: center;
  }
  .close:hover {
    background: var(--raised);
    color: var(--text);
  }
  input {
    width: 100%;
    height: 34px;
    margin-bottom: 10px;
    padding: 0 10px;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    font-size: 13px;
  }
  .list {
    max-height: 50vh;
    overflow: auto;
  }
  .item {
    padding: 10px 4px;
    border-top: 1px solid var(--border);
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--muted);
  }
  .logo {
    display: grid;
  }
  pre {
    margin: 0 0 8px;
    max-height: 96px;
    overflow: auto;
    font: 12.5px/19px var(--mono);
    color: var(--soft);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  p,
  .foot span {
    margin: 0;
    padding: 12px 4px;
    font-size: 12px;
    color: var(--muted);
  }
  .small {
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--border-strong);
    border-radius: 7px;
    background: transparent;
    color: var(--soft);
    font-size: 12px;
  }
  .small:hover {
    background: var(--raised);
    color: var(--text);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-top: 1px solid var(--border);
    padding-top: 6px;
  }
</style>
