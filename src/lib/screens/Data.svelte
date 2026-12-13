<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { onMount, untrack } from 'svelte'
  import { api } from '../api'
  import { chooseFolder, hasProject, newEntry } from '../code/actions'
  import CodeEditor from '../code/CodeEditor.svelte'
  import {
    chooseEngine,
    data,
    database,
    engine,
    engineId,
    engines,
    exportCsv,
    needsPack,
    refreshSchema,
    runEditor,
    stop,
  } from '../data.svelte'
  import ResultGrid from '../data/ResultGrid.svelte'
  import SchemaView from '../data/SchemaView.svelte'
  import Sidebar from '../data/Sidebar.svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { packReady, packs, refreshPacks } from '../packs.svelte'
  import { allFiles, flushAll, initProject, openFile, project, report as reportError } from '../project.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
  import Icon from '../ui/Icon.svelte'
  import PackCard from '../ui/PackCard.svelte'
  import { dialog } from '../ui/prompts.svelte'

  let ready = $state(false)

  const files = $derived(allFiles().filter((file) => /\.sql$/i.test(file.path)))
  const editing = $derived(project.active && /\.sql$/i.test(project.active) ? project.active : null)
  const kind = $derived(engine())
  const missing = $derived(!!packs.overview && needsPack())
  const result = $derived(data.report?.results[data.result])
  const name = $derived(engines.find((item) => item.id === engineId())?.name)

  onMount(() => {
    if (!isTauri()) return
    initProject().then(() => {
      // Show a query file rather than whatever the Code screen had open
      if (!editing && files.length) openFile(files[0].path)
      ready = true
    })
    refreshPacks()
    const poll = setInterval(async () => {
      if (engine() === 'mysql') data.status = await api.dbStatus()
    }, 1000)
    return () => clearInterval(poll)
  })

  // Read the tables again when the engine, project, database or pack changes
  $effect(() => {
    if (!ready || !packs.overview) return
    engineId()
    project.root
    if (engine() === 'mysql') packReady('mariadb')
    else database()
    untrack(refreshSchema)
  })

  function newQuery() {
    let number = 1
    while (files.some((file) => file.path === `query${number}.sql`)) number++
    newEntry('', false, `query${number}.sql`)
  }

  function step(by: number) {
    if (!files.length) return
    const index = files.findIndex((file) => file.path === project.active)
    openFile(files[(index + by + files.length) % files.length].path)
  }

  function shortcuts(e: KeyboardEvent) {
    if (dialog.question) return
    const key = e.key.toLowerCase()
    if (e.key === 'F5' || (e.ctrlKey && e.key === 'Enter')) {
      if (e.shiftKey) stop()
      else runEditor()
    } else if (!e.ctrlKey || e.altKey) return
    else if (key === 'tab') step(e.shiftKey ? -1 : 1)
    else if (key === 's') flushAll().catch(reportError)
    else if (key === 'n' && hasProject()) newQuery()
    else if (key === 'o') chooseFolder()
    // Ctrl+R would reload the whole app
    else if (key !== 'r') return
    e.preventDefault()
  }

  const count = (rows: number) => `${rows} ${rows === 1 ? 'row' : 'rows'}`
</script>

<svelte:window onkeydowncapture={shortcuts} />

<ToolFrame
  logoAccent="#5CC8E0"
  statusLeft={kind === 'sqlite' ? 'SQLite, built in' : kind === 'mysql' ? 'MariaDB 11.8, MySQL compatible' : (name ?? '')}
  statusCenter={editing ? `Ln ${project.cursor.line}, Col ${project.cursor.column}` : ''}
>
  {#snippet center()}
    {#each engines as item}
      <button class="chip" aria-pressed={item.id === engineId()} onclick={() => chooseEngine(item.id)}>
        <span class="dot" style:background={item.dot}></span>{item.name}
      </button>
    {/each}
  {/snippet}

  {#snippet actions()}
    <button
      class="btn"
      disabled={!editing || !kind || missing || data.running || !project.selected}
      onclick={runEditor}
    >
      Run selection
    </button>
    {#if data.running && !data.busy}
      <button class="btn primary" onclick={stop} title="Stop (Shift+F5)">Stop</button>
    {:else}
      <button
        class="btn primary"
        disabled={!editing || !kind || missing || data.running}
        onclick={runEditor}
        title="Run the selection, or the whole file (F5)"
      >
        <Icon name="play" size={12} />Run
      </button>
    {/if}
  {/snippet}

  {#if !kind}
    <main class="later">
      <EmptyState
        icon="database"
        title="{name} comes next"
        text="SQLite and MySQL work today. {name} arrives in the next step."
      />
    </main>
  {:else}
    <Sidebar />
    <main>
      <div class="tabs">
        <div class="scroller" role="tablist" aria-label="SQL files">
          {#each files as file (file.path)}
            <button role="tab" aria-selected={file.path === project.active} title={file.path} onclick={() => openFile(file.path)}>
              {file.path}
            </button>
          {/each}
        </div>
        <button class="add" aria-label="New query file" title="New query file (Ctrl+N)" disabled={!hasProject()} onclick={newQuery}>
          <Icon name="newFile" size={16} />
        </button>
      </div>

      {#if data.error || project.error}
        <div class="error" role="alert">
          <span>{data.error || project.error}</span>
          <button aria-label="Dismiss" onclick={() => (data.error = project.error = '')}><Icon name="close" size={12} /></button>
        </div>
      {/if}

      <div class="editor">
        {#if editing}
          <CodeEditor />
        {:else}
          <EmptyState icon="database" title="No query file open" text="Write SQL in a file of its own, or load a practice database on the left.">
            <button class="btn primary" disabled={!hasProject()} onclick={newQuery}>New query file</button>
          </EmptyState>
        {/if}
      </div>

      <section aria-label="Results">
        {#if missing}
          <div class="center"><PackCard id="mariadb" title="MariaDB 11.8 is needed for MySQL" /></div>
        {:else}
          <div class="bar">
            <div class="views" role="tablist" aria-label="Result views">
              {#each ['result', 'messages', 'schema'] as const as view}
                <button role="tab" aria-selected={data.tab === view} onclick={() => (data.tab = view)}>{view}</button>
              {/each}
            </div>
            <div class="side">
              {#if data.busy || data.running}
                <span role="status">{data.busy || 'Running'}</span>
              {:else if data.report && data.tab !== 'schema'}
                {#if data.tab === 'result' && data.report.results.length > 1}
                  <div class="picker" role="group" aria-label="Result sets">
                    {#each data.report.results as _, i}
                      <button aria-pressed={i === data.result} onclick={() => (data.result = i)}>{i + 1}</button>
                    {/each}
                  </div>
                {/if}
                <span>{result && data.tab === 'result' ? `${count(result.total)}, ` : ''}{data.report.ms} ms</span>
                {#if result && data.tab === 'result'}
                  <button class="small" onclick={exportCsv}>Export CSV</button>
                {/if}
              {/if}
            </div>
          </div>

          {#if data.tab === 'schema'}
            <SchemaView tables={data.tables} />
          {:else if !data.report}
            <p class="hint">Press F5 to run the file, or select part of it first.</p>
          {:else if data.tab === 'result'}
            {#if result}
              {#key data.report}
                <ResultGrid {result} />
              {/key}
            {:else}
              <p class="hint">The last run returned no rows to show. See Messages.</p>
            {/if}
          {:else}
            <div class="messages">
              {#each data.report.messages as message}
                <div class="message" class:failed={!message.ok}>
                  <button title="Go to this line" onclick={() => editing && openFile(editing, message.line)}>
                    Line {message.line}
                  </button>
                  <code title={message.statement}>{message.statement}</code>
                  <span>{message.text}</span>
                </div>
              {/each}
              {#if data.report.ran > data.report.messages.length}
                <p class="hint">{data.report.ran} statements ran. The first {data.report.messages.length} are listed.</p>
              {/if}
            </div>
          {/if}
        {/if}
      </section>
    </main>
  {/if}
</ToolFrame>

<style>
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--editor);
  }
  .tabs {
    height: 40px;
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 4px;
    padding: 0 8px 0 12px;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  .scroller {
    min-width: 0;
    display: flex;
    gap: 2px;
    overflow: auto hidden;
  }
  .scroller::-webkit-scrollbar {
    height: 4px;
  }
  .scroller button {
    height: 38px;
    flex: none;
    padding: 0 16px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    font-size: 13px;
    color: var(--muted);
  }
  .scroller button[aria-selected='true'] {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  .scroller button:focus-visible {
    outline-offset: -3px;
  }
  .add,
  .error button {
    width: 28px;
    height: 28px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 7px;
    display: grid;
    place-items: center;
    background: transparent;
  }
  .add {
    margin: 0 0 5px auto;
    color: var(--muted);
  }
  .add:hover:enabled {
    background: var(--raised);
    color: var(--text);
  }
  .error {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    max-height: 96px;
    overflow: auto;
    padding: 4px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--raised);
    font-size: 13px;
    color: var(--danger);
    user-select: text;
  }
  .editor {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  section {
    height: 50%;
    flex: none;
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--border);
    background: var(--panel);
  }
  .center {
    flex: 1;
    min-height: 0;
    display: grid;
    place-items: center;
    overflow: auto;
    background: var(--editor);
  }
  .bar {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
  }
  .views,
  .side,
  .picker {
    display: flex;
    align-items: center;
  }
  .views {
    gap: 18px;
  }
  .views button {
    padding: 0;
    border: 0;
    background: transparent;
    text-transform: capitalize;
    color: var(--muted);
  }
  .views button[aria-selected='true'] {
    color: var(--text);
    font-weight: 600;
  }
  .side {
    gap: 10px;
    font-size: 12px;
    color: var(--muted);
  }
  .picker {
    gap: 2px;
  }
  .picker button,
  .small {
    height: 26px;
    border-radius: 7px;
    border: 1px solid var(--border-strong);
    background: transparent;
    font-size: 12px;
    color: var(--soft);
  }
  .picker button {
    min-width: 26px;
    border-color: transparent;
  }
  .picker button[aria-pressed='true'] {
    border-color: var(--border-strong);
    background: var(--raised);
    color: var(--text);
  }
  .small {
    padding: 0 10px;
  }
  .small:hover,
  .picker button:hover {
    background: var(--raised);
  }
  .hint {
    margin: 0;
    padding: 14px 16px;
    font-size: 13px;
    color: var(--muted);
  }
  .messages {
    flex: 1;
    min-height: 0;
    overflow: auto;
    user-select: text;
  }
  .message {
    display: grid;
    grid-template-columns: 70px minmax(120px, 1fr) minmax(0, 2fr);
    align-items: baseline;
    gap: 12px;
    padding: 6px 16px;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
  }
  .message button {
    padding: 0;
    border: 0;
    background: transparent;
    text-align: left;
    font-size: 12px;
    color: var(--muted);
  }
  .message button:hover {
    color: var(--accent);
  }
  code {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 12px var(--mono);
    color: var(--soft);
  }
  .failed span {
    color: var(--danger);
  }
  .later {
    background: var(--editor);
  }
</style>
