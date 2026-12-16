<script lang="ts">
  import { tick } from 'svelte'
  import { api, type SearchHit } from '../api'
  import { allFiles, flushAll, openFile, project } from '../project.svelte'
  import { languageFor } from '../theme/themes'
  import Icon from '../ui/Icon.svelte'
  import LanguageIcon from '../ui/LanguageIcon.svelte'
  import { finder, fuzzy } from './finder.svelte'

  let dialog = $state<HTMLDialogElement>()
  let input = $state<HTMLInputElement>()
  let query = $state('')
  let current = $state(0)
  let caseSensitive = $state(false)
  let wholeWord = $state(false)
  let regex = $state(false)
  let hits = $state<SearchHit[]>([])
  let summary = $state('')
  let problem = $state('')
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0

  const mode = $derived(finder.mode)

  $effect(() => {
    if (!dialog) return
    if (!mode) {
      if (dialog.open) dialog.close()
      return
    }
    if (!dialog.open) {
      query = ''
      current = 0
      hits = []
      summary = ''
      problem = ''
      dialog.showModal()
    }
    queueMicrotask(() => input?.select())
  })

  /** Open tabs first, then the rest, best match first */
  const files = $derived.by(() => {
    if (mode !== 'files') return []
    const recent = new Set(project.tabs)
    return allFiles()
      .map((node) => ({ path: node.path, score: fuzzy(query, node.path) }))
      .filter((item): item is { path: string; score: number } => item.score !== null)
      .sort((a, b) => (query ? b.score - a.score : Number(recent.has(b.path)) - Number(recent.has(a.path)) || a.path.localeCompare(b.path)))
      .slice(0, 60)
  })

  const rows = $derived(mode === 'files' ? files.length : hits.length)

  $effect(() => {
    // A new query or option searches again, after a short pause in typing
    if (mode !== 'search') return
    query
    caseSensitive
    wholeWord
    regex
    clearTimeout(timer)
    timer = setTimeout(search, 250)
    return () => clearTimeout(timer)
  })

  async function search() {
    const mine = ++latest
    if (!query) {
      hits = []
      summary = ''
      problem = ''
      return
    }
    await flushAll()
    try {
      const found = await api.searchFiles(project.root, query, caseSensitive, wholeWord, regex)
      if (mine !== latest) return
      hits = found.hits
      problem = ''
      current = 0
      summary = found.hits.length
        ? `${found.hits.length}${found.more ? '+' : ''} ${found.hits.length === 1 ? 'match' : 'matches'} in ${found.files} ${found.files === 1 ? 'file' : 'files'}`
        : 'Nothing found'
    } catch (error) {
      if (mine !== latest) return
      hits = []
      summary = ''
      problem = String(error)
    }
  }

  function close() {
    finder.mode = null
  }

  async function choose(index = current) {
    if (mode === 'files') {
      const item = files[index]
      if (!item) return
      close()
      await openFile(item.path)
    } else {
      const hit = hits[index]
      if (!hit) return
      close()
      await openFile(hit.path, hit.line)
    }
  }

  async function keys(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!rows) return
      current = (current + (e.key === 'ArrowDown' ? 1 : -1) + rows) % rows
      e.preventDefault()
      await tick()
      dialog?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose()
    }
  }

  const folder = (path: string) => path.split('/').slice(0, -1).join('/')
  const name = (path: string) => path.split('/').pop()!
</script>

<dialog bind:this={dialog} aria-label={mode === 'files' ? 'Open a file' : 'Search in files'} onclose={close}>
  <div class="bar">
    <Icon name="search" size={16} />
    <input
      bind:this={input}
      bind:value={query}
      oninput={() => (current = 0)}
      onkeydown={keys}
      placeholder={mode === 'files' ? 'Type part of a file name' : 'Search in every file of this project'}
      aria-label={mode === 'files' ? 'File name' : 'Search text'}
      role="combobox"
      aria-expanded="true"
      aria-controls="finder-list"
      spellcheck="false"
      autocomplete="off"
    />
    {#if mode === 'search'}
      <button class="opt" aria-pressed={caseSensitive} title="Match case" onclick={() => (caseSensitive = !caseSensitive)}>Aa</button>
      <button class="opt" aria-pressed={wholeWord} title="Whole word" onclick={() => (wholeWord = !wholeWord)}>ab</button>
      <button class="opt mono" aria-pressed={regex} title="Regular expression" onclick={() => (regex = !regex)}>.*</button>
    {/if}
  </div>

  <div class="list" id="finder-list" role="listbox" aria-label="Results">
    {#if mode === 'files'}
      {#each files as item, i (item.path)}
        <button
          class="row"
          role="option"
          aria-selected={i === current}
          onclick={() => choose(i)}
          onmousemove={() => (current = i)}
        >
          {#if languageFor(item.path) && !/\.css$/i.test(item.path)}
            <LanguageIcon name={languageFor(item.path)!.name} size={14} />
          {:else}
            <span class="dot"></span>
          {/if}
          <span class="file">{name(item.path)}</span>
          <span class="where">{folder(item.path)}</span>
        </button>
      {:else}
        <p class="empty">No file matches.</p>
      {/each}
    {:else}
      {#each hits as hit, i (hit.path + ':' + hit.line + ':' + hit.column)}
        {#if i === 0 || hits[i - 1].path !== hit.path}
          <div class="group">{hit.path}</div>
        {/if}
        <button
          class="row hit"
          role="option"
          aria-selected={i === current}
          onclick={() => choose(i)}
          onmousemove={() => (current = i)}
        >
          <span class="line">{hit.line}</span>
          <span class="text">{hit.before}<mark>{hit.matched}</mark>{hit.after}</span>
        </button>
      {:else}
        <p class="empty" role={problem ? 'alert' : 'status'}>
          {problem || (query ? summary : 'Type to search. Press Enter to open the first match.')}
        </p>
      {/each}
    {/if}
  </div>
  {#if mode === 'search' && hits.length}
    <div class="foot" role="status">{summary}</div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(660px, calc(100vw - 48px));
    margin: 11vh auto 0;
    padding: 0;
    border-radius: 14px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 16px 48px #0008;
    overflow: hidden;
  }
  dialog::backdrop {
    background: #0006;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    height: 50px;
    border-bottom: 1px solid var(--border);
    color: var(--muted);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 36px;
    border: 0;
    background: transparent;
    font-size: 15px;
    color: var(--text);
  }
  input:focus-visible {
    outline: none;
  }
  .opt {
    min-width: 32px;
    height: 28px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
    font-weight: 700;
  }
  .opt.mono {
    font-family: var(--mono);
  }
  .opt:hover {
    background: var(--raised);
  }
  .opt[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
  .list {
    max-height: 52vh;
    overflow: auto;
    padding: 6px;
  }
  .row {
    width: 100%;
    min-height: 34px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    text-align: left;
  }
  .row[aria-selected='true'] {
    background: var(--raised);
  }
  .dot {
    width: 8px;
    height: 8px;
    margin: 0 3px;
    border-radius: 50%;
    background: var(--border-strong);
  }
  .file {
    font-weight: 600;
    white-space: nowrap;
  }
  .where {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--muted);
  }
  .group {
    padding: 10px 10px 4px;
    font-size: 12px;
    font-weight: 700;
    color: var(--soft);
  }
  .hit {
    min-height: 30px;
    font-family: var(--mono);
    font-size: 12.5px;
  }
  .line {
    flex: none;
    width: 38px;
    text-align: right;
    color: var(--muted);
  }
  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: pre;
    text-overflow: ellipsis;
    color: var(--soft);
  }
  mark {
    background: color-mix(in srgb, var(--accent) 28%, transparent);
    color: var(--text);
    border-radius: 3px;
  }
  .empty {
    margin: 0;
    padding: 18px 12px;
    font-size: 13px;
    color: var(--muted);
  }
  .foot {
    padding: 7px 14px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--muted);
  }
</style>
