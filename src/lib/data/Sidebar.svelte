<script lang="ts">
  import {
    blocked,
    chooseDatabase,
    data,
    database,
    disconnectServer,
    engineId,
    importSql,
    loadPractice,
    login,
    needsPack,
    newDatabase,
    run,
    sqliteFiles,
  } from '../data.svelte'
  import type { Collection, Table } from '../api'
  import { diagramFromDatabase } from '../diagrams.svelte'
  import { settings } from '../settings.svelte'
  import { showMenu } from '../ui/contextMenu.svelte'
  import Glyph from '../ui/Glyph.svelte'
  import Icon from '../ui/Icon.svelte'
  import { practices } from './practice'

  const id = $derived(engineId())
  const mongo = $derived(id === 'mongodb')
  const mssql = $derived(id === 'mssql')
  const unready = $derived(blocked())
  const current = $derived(database())
  // A database just chosen may not exist on the server yet
  const names = $derived(
    id === 'sqlite'
      ? sqliteFiles()
      : mongo && !data.databases.includes(current)
        ? [...data.databases, current]
        : data.databases,
  )
  const status = $derived(
    id === 'sqlite'
      ? { text: 'Built in', on: true }
      : mssql
        ? data.connected
          ? { text: 'Connected', on: true }
          : { text: 'Not connected', on: false }
        : needsPack()
          ? { text: 'Not installed', on: false }
          : data.status === 'running'
            ? { text: 'Running', on: true }
            : data.status === 'starting'
              ? { text: 'Starting', on: false }
              : { text: 'Asleep', on: false },
  )
  const title = $derived({ sqlite: 'SQLite', mysql: 'Local MariaDB', mongodb: 'Local MongoDB', mssql: 'SQL Server' }[id])
  const about = $derived(
    {
      sqlite: 'A database is a .db file in the project',
      mysql: 'Port 3307, user root, sleeps after 10 idle minutes',
      mongodb: 'Port 27018, sleeps after 10 idle minutes',
      mssql: data.connected ? `${settings.mssql?.server}, version ${data.version}` : 'A server you already have',
    }[id],
  )

  let open = $state<Record<string, boolean>>({})

  function pick(event: MouseEvent) {
    showMenu(event, [
      ...names.map((name) => ({ label: name, hint: name === current ? 'Open' : '', run: () => chooseDatabase(name) })),
      { label: 'New database', run: () => newDatabase() },
    ])
  }

  function preview(table: Table) {
    if (id === 'mssql') {
      // "schema.table" outside dbo, and each part takes its own brackets
      const name = table.name.split('.').map((part) => `[${part.replaceAll(']', ']]')}]`)
      return run(`SELECT TOP 100 * FROM ${name.join('.')};`)
    }
    const quote = id === 'mysql' ? '`' : '"'
    return run(`SELECT * FROM ${quote}${table.name.replaceAll(quote, quote + quote)}${quote} LIMIT 100;`)
  }

  const collection = (name: string) => `db.getCollection(${JSON.stringify(name)})`
  const documents = (found: Collection) => run(`${collection(found.name)}.find().limit(50)`)

  function collectionMenu(event: MouseEvent, found: Collection) {
    showMenu(event, [
      { label: 'Show first 50 documents', run: () => documents(found) },
      { label: 'Count documents', run: () => run(`${collection(found.name)}.countDocuments()`) },
      { label: 'Copy name', run: () => navigator.clipboard.writeText(found.name) },
    ])
  }

  const drawDiagram = () => diagramFromDatabase().catch((error) => (data.error = String(error)))

  function tableMenu(event: MouseEvent, table: Table) {
    showMenu(event, [
      { label: 'Show first 100 rows', run: () => preview(table) },
      { label: 'Copy name', run: () => navigator.clipboard.writeText(table.name) },
    ])
  }
</script>

<aside aria-label="Database">
  <div class="server">
    <div class="line">
      <strong class="title"><span class="logo"><Glyph name={id} size={18} /></span>{title}</strong>
      <span class="state" class:on={status.on}><i></i>{status.text}</span>
    </div>
    <p title={about}>{about}</p>
    <button class="select" aria-label="Database" aria-haspopup="menu" disabled={unready || data.running} onclick={pick}>
      <span>{current || 'No database yet'}</span>
      <span class="chevron"><Icon name="chevron" size={12} /></span>
    </button>
    {#if mssql}
      <button
        class="btn connect"
        class:primary={!data.connected}
        disabled={data.running}
        onclick={data.connected ? disconnectServer : () => (login.open = true)}
      >
        {data.connected ? 'Disconnect' : 'Connect'}
      </button>
    {/if}
  </div>

  <div class="tables">
    <div class="label">{mongo ? 'Collections' : 'Tables'}</div>
    {#if mongo}
      {#each data.collections as found (found.name)}
        <button
          class="table"
          title="Show its documents"
          disabled={data.running}
          onclick={() => documents(found)}
          oncontextmenu={(e) => collectionMenu(e, found)}
        >
          <i></i><span>{found.name}</span>
          <small>{found.count ?? 'view'}</small>
        </button>
      {:else}
        <p>{unready ? 'No database open' : 'No collections yet'}</p>
      {/each}
    {:else}
      {#each data.tables as table (table.name)}
        <button
          class="table"
          class:open={open[table.name]}
          aria-expanded={!!open[table.name]}
          title="Double-click to see its rows"
          onclick={() => (open[table.name] = !open[table.name])}
          ondblclick={() => preview(table)}
          oncontextmenu={(e) => tableMenu(e, table)}
        >
          <i></i><span>{table.name}</span>
        </button>
        {#if open[table.name]}
          {#each table.columns as column}
            <div class="column">
              <span>{column.name}</span>
              {#if column.pk}
                <span class="tag pk">PK</span>
              {:else if column.fk}
                <span class="tag fk" title="Points to {column.fk}">FK</span>
              {:else}
                <span class="kind">{column.kind}</span>
              {/if}
            </div>
          {/each}
        {/if}
      {:else}
        <p>{current && !unready ? 'No tables yet' : 'No database open'}</p>
      {/each}
    {/if}
  </div>

  {#if !mongo && data.tables.length}
    <button class="btn diagram" onclick={drawDiagram}>
      <Icon name="diagram" size={16} />
      Generate ER diagram
    </button>
  {/if}

  <div>
    <div class="label">Practice databases</div>
    {#each practices as practice}
      <button class="practice" disabled={unready || data.running} onclick={() => loadPractice(practice)}>
        {practice.name}
      </button>
    {/each}
  </div>

  {#if !mongo}
    <button class="btn import" disabled={unready || data.running} onclick={importSql}>Import .sql file</button>
  {/if}
</aside>

<style>
  aside {
    width: 264px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 14px 12px;
    border-right: 1px solid var(--border);
    background: var(--editor);
  }
  .server {
    flex: none;
    padding: 12px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--raised);
  }
  .line {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .state {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
  }
  .state i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--border-strong);
  }
  .state.on {
    color: var(--syn-string);
  }
  .state.on i {
    background: var(--syn-string);
  }
  .server p {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--muted);
  }
  .select {
    width: 100%;
    height: 34px;
    margin-top: 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 10px;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: var(--editor);
    font-size: 13px;
  }
  .select span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chevron {
    display: flex;
    transform: rotate(90deg);
    color: var(--muted);
  }
  .tables {
    flex: 1;
    min-height: 80px;
    overflow: auto;
  }
  .label {
    padding: 0 6px 6px;
  }
  .tables p {
    margin: 0;
    padding: 0 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .table,
  .practice {
    width: 100%;
    height: 30px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    text-align: left;
    font-size: 13px;
  }
  .table:hover,
  .practice:hover:enabled {
    background: var(--panel);
  }
  .table.open {
    background: var(--raised);
    font-weight: 600;
  }
  .table i {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 2px;
    background: var(--border-strong);
  }
  .table.open i {
    background: var(--accent);
  }
  .table span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .column {
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 8px 0 26px;
    font-size: 12px;
    color: var(--soft);
  }
  .kind {
    font-size: 11px;
    color: var(--muted);
  }
  .tag {
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 700;
    color: var(--bg);
  }
  .pk {
    background: var(--accent);
  }
  .fk {
    background: var(--syn-type);
  }
  .connect {
    width: 100%;
    height: 30px;
    margin-top: 8px;
    justify-content: center;
  }
  .table small {
    margin-left: auto;
    font-size: 11px;
    color: var(--muted);
  }
  .server p {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .import,
  .diagram {
    flex: none;
    justify-content: center;
  }
  .diagram {
    color: var(--accent);
  }
  .title {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .logo {
    display: grid;
    color: var(--accent);
  }
</style>
