<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { onMount, untrack } from 'svelte'
  import { api, type Documents, type QueryResult } from '../api'
  import { chooseFolder, hasProject, newEntry } from '../code/actions'
  import CodeEditor from '../code/CodeEditor.svelte'
  import {
    blocked,
    chooseEngine,
    data,
    database,
    enginePack,
    engineId,
    engines,
    exportResult,
    isQueryFile,
    login,
    needsLogin,
    needsPack,
    queryExtension,
    queryFiles,
    refreshSchema,
    runEditor,
    stop,
  } from '../data.svelte'
  import ChartView from '../data/ChartView.svelte'
  import ConnectDialog from '../data/ConnectDialog.svelte'
  import QueryHistory from '../data/QueryHistory.svelte'
  import DocumentView from '../data/DocumentView.svelte'
  import ResultGrid from '../data/ResultGrid.svelte'
  import SchemaView from '../data/SchemaView.svelte'
  import Sidebar from '../data/Sidebar.svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { packReady, packs, refreshPacks } from '../packs.svelte'
  import { flushAll, initProject, openFile, project, report as reportError } from '../project.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
  import Glyph from '../ui/Glyph.svelte'
  import Icon from '../ui/Icon.svelte'
  import { reveal } from '../ui/reveal'
  import PackCard from '../ui/PackCard.svelte'
  import { dialog } from '../ui/prompts.svelte'
  import { settings } from '../settings.svelte'

  let ready = $state(false)
  let history = $state(false)

  const files = $derived(queryFiles())
  const editing = $derived(project.active && isQueryFile(project.active) ? project.active : null)
  const id = $derived(engineId())
  const mongo = $derived(id === 'mongodb')
  const missing = $derived(!!packs.overview && needsPack())
  const unready = $derived(missing || needsLogin())
  const result = $derived(data.report?.results[data.result])
  // A chart needs a table of rows with at least one number column
  const chartable = $derived(!!result && !('docs' in result) && result.rows.length > 0 && result.columns.some((column) => column.numeric))
  // MongoDB has no schema to show
  const views = $derived(
    (['result', 'chart', 'messages', 'schema'] as const).filter((view) => (!mongo || view !== 'schema') && (view !== 'chart' || chartable)),
  )

  $effect(() => {
    if (data.tab === 'chart' && !chartable) data.tab = 'result'
  })
  const about = $derived(
    {
      sqlite: 'SQLite, built in',
      mysql: 'MariaDB 11.8, MySQL compatible',
      mongodb: 'MongoDB 8.0',
      mssql: data.connected ? `SQL Server ${data.version} at ${settings.mssql?.server}` : 'SQL Server, connect only',
    }[id],
  )

  onMount(() => {
    if (!isTauri()) return
    initProject().then(() => (ready = true))
    refreshPacks()
    const poll = setInterval(async () => {
      if (enginePack()) data.status = await api.dbStatus(engineId())
    }, 1000)
    return () => clearInterval(poll)
  })

  // Show a query file of this engine rather than whatever was open before
  $effect(() => {
    if (!ready) return
    engineId()
    project.root
    untrack(() => {
      if (!editing && files.length) openFile(files[0].path)
    })
  })

  // Read the tables again when the engine, project, database or pack changes
  $effect(() => {
    if (!ready || !packs.overview) return
    project.root
    // A server's database is picked from its answer, so only SQLite's is watched
    if (engineId() === 'sqlite') database()
    else if (enginePack()) packReady(enginePack())
    untrack(refreshSchema)
  })

  function newQuery() {
    let number = 1
    while (files.some((file) => file.path === `query${number}${queryExtension()}`)) number++
    newEntry('', false, `query${number}${queryExtension()}`)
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

  /** The size of a result, ahead of the time it took */
  function counted(shown: QueryResult | Documents) {
    const [total, word] = 'docs' in shown ? [shown.docs.length, 'document'] : [shown.total, 'row']
    if ('docs' in shown && !shown.found) return ''
    return `${total} ${total === 1 ? word : `${word}s`}, `
  }
</script>

<svelte:window onkeydowncapture={shortcuts} />

<ToolFrame
  statusLeft={about}
  statusCenter={editing ? `Ln ${project.cursor.line}, Col ${project.cursor.column}` : ''}
>
  {#snippet center()}
    <div class="seg" role="group" aria-label="Database engine">
      {#each engines as item}
        <button
          class="chip"
          style:--tone={item.dot}
          aria-pressed={item.id === engineId()}
          disabled={data.running && item.id !== engineId()}
          title={item.name}
          onclick={() => chooseEngine(item.id)}
        >
          <Glyph name={item.id === 'mongodb' ? 'mongodb' : item.id} size={17} /><span class="t">{item.name}</span>
        </button>
      {/each}
    </div>
  {/snippet}

  {#snippet actions()}
    <button class="btn" onclick={() => (history = true)} title="Queries you ran before">History</button>
    <button class="btn" disabled={!editing || unready || data.running || !project.selected} onclick={runEditor}>
      Run selection
    </button>
    {#if data.running && !data.busy}
      <button class="btn primary" onclick={stop} title="Stop (Shift+F5)">Stop</button>
    {:else}
      <button
        class="btn primary"
        disabled={!editing || unready || data.running}
        onclick={runEditor}
        title="Run the selection, or the whole file (F5)"
      >
        <Icon name="play" size={12} />Run
      </button>
    {/if}
  {/snippet}

  <Sidebar />
  <main>
      <div class="tabs">
        <div class="scroller" role="tablist" aria-label="Query files">
          {#each files as file (file.path)}
            <button
              role="tab"
              aria-selected={file.path === project.active}
              title={file.path}
              onclick={() => openFile(file.path)}
              {@attach reveal(file.path === project.active)}
            >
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
          <EmptyState
            icon="database"
            title="No query file open"
            text="Write {mongo ? 'MongoDB commands' : 'SQL'} in a file of its own, or load a practice database on the left."
          >
            <button class="btn primary" disabled={!hasProject()} onclick={newQuery}>New query file</button>
          </EmptyState>
        {/if}
      </div>

      <section aria-label="Results">
        {#if missing}
          <div class="center">
            <PackCard id={enginePack()} title={mongo ? 'MongoDB is not installed yet' : 'MariaDB 11.8 is needed for MySQL'} />
          </div>
        {:else if needsLogin()}
          <div class="center">
            <EmptyState icon="database" title="Not connected" text="Sign in to a SQL Server you already have to run queries on it.">
              <button class="btn primary" onclick={() => (login.open = true)}>Connect</button>
            </EmptyState>
          </div>
        {:else}
          <div class="bar">
            <div class="views" role="tablist" aria-label="Result views">
              {#each views as view}
                <button role="tab" aria-selected={data.tab === view} onclick={() => (data.tab = view)}>{view}</button>
              {/each}
            </div>
            <div class="side">
              {#if data.busy || data.running}
                <span role="status">{data.busy || 'Running'}</span>
              {:else if data.report && data.tab !== 'schema'}
                {#if (data.tab === 'result' || data.tab === 'chart') && data.report.results.length > 1}
                  <div class="picker" role="group" aria-label="Result sets">
                    {#each data.report.results as _, i}
                      <button aria-pressed={i === data.result} onclick={() => (data.result = i)}>{i + 1}</button>
                    {/each}
                  </div>
                {/if}
                <span>{result && data.tab === 'result' ? counted(result) : ''}{data.report.ms} ms</span>
                {#if result && data.tab === 'result'}
                  <button class="small" onclick={exportResult}>Export {mongo ? 'JSON' : 'CSV'}</button>
                {/if}
              {/if}
            </div>
          </div>

          {#if data.tab === 'schema' && !mongo}
            <SchemaView tables={data.tables} />
          {:else if !data.report}
            <p class="hint">Press F5 to run the file, or select part of it first.</p>
          {:else if data.tab === 'chart' && result && !('docs' in result)}
            {#key result}
              <ChartView {result} />
            {/key}
          {:else if data.tab !== 'messages'}
            {#if result}
              {#key result}
                {#if 'docs' in result}
                  <DocumentView {result} />
                {:else}
                  <ResultGrid {result} />
                {/if}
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
</ToolFrame>

<ConnectDialog />
<QueryHistory bind:open={history} />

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
  /* print() output can be many lines */
  .message > span {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .failed span {
    color: var(--danger);
  }
</style>
