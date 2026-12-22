/** The Data screen: which database is open, what is in it and what the last run returned. */
import { open, save } from '@tauri-apps/plugin-dialog'
import {
  api,
  type Collection,
  type Engine,
  type EngineId,
  type MongoReport,
  type QueryResult,
  type Report,
  type ServerStatus,
  type SqlLogin,
  type Table,
} from './api'
import { problemWith } from './code/actions'
import type { Practice } from './data/practice'
import { packReady } from './packs.svelte'
import {
  allFiles,
  createEntry,
  findNode,
  flushAll,
  getDoc,
  isDatabase,
  openFile,
  project,
  refresh,
} from './project.svelte'
import { projectState, saveSettings, settings } from './settings.svelte'
import { ask } from './ui/prompts.svelte'
import { completeFrom } from './editor/complete'
import { deleteSql, findEditTarget, lockedBecause, takesNumbers, updateSql, type EditTarget } from './data/edit'

export const data = $state({
  /** Server databases, which only the server knows */
  databases: [] as string[],
  tables: [] as Table[],
  /** MongoDB's stand in for tables */
  collections: [] as Collection[],
  report: null as Report | null,
  /** Which of the report's results is shown */
  result: 0,
  tab: 'result' as 'result' | 'messages' | 'schema' | 'chart',
  /** What produced the report, so its rows can be edited */
  script: '',
  running: false,
  /** A slow step in progress, such as loading a practice database */
  busy: '',
  status: 'stopped' as ServerStatus,
  error: '',
  /** Signed in to SQL Server, until Quadra closes */
  connected: false,
  version: '',
})

completeFrom(() => data)

/** The SQL Server sign in dialog */
export const login = $state({ open: false })

export const engines: { id: EngineId; name: string; dot: string }[] = [
  { id: 'sqlite', name: 'SQLite', dot: '#8FB4E8' },
  { id: 'mysql', name: 'MySQL', dot: '#5CC8E0' },
  { id: 'mongodb', name: 'MongoDB', dot: '#5EDC8A' },
  { id: 'mssql', name: 'SQL Server', dot: '#FF6B6B' },
]

export const engineId = (): EngineId => settings.engine ?? 'sqlite'

/** The engine to run SQL with, null for MongoDB. */
export function engine(): Engine | null {
  const id = engineId()
  return id === 'mongodb' ? null : id
}

/** The pack the engine runs from, if it needs one. */
export const enginePack = () => ({ mysql: 'mariadb', mongodb: 'mongodb', sqlite: '', mssql: '' })[engineId()]
export const needsPack = () => !!enginePack() && !packReady(enginePack())
export const needsLogin = () => engineId() === 'mssql' && !data.connected
/** Nothing can be run yet */
export const blocked = () => needsPack() || needsLogin()

export const queryExtension = () => (engineId() === 'mongodb' ? '.mongodb' : '.sql')
export const isQueryFile = (path: string) => path.toLowerCase().endsWith(queryExtension())
export const queryFiles = () => allFiles().filter((file) => isQueryFile(file.path))

export const sqliteFiles = () => allFiles().map((file) => file.path).filter(isDatabase)

/** The database queries run against, '' when none is picked. */
export function database() {
  switch (engineId()) {
    case 'mysql':
      return settings.mysqlDatabase ?? ''
    case 'mongodb':
      // The shell's own default
      return settings.mongoDatabase ?? 'test'
    case 'mssql':
      return settings.mssql?.database ?? ''
    default: {
      // Read only: this runs inside derived values, which must not create settings
      const wanted = settings.projects[project.root]?.database
      return wanted && findNode(wanted) ? wanted : (sqliteFiles()[0] ?? '')
    }
  }
}

function setDatabase(name: string) {
  const id = engineId()
  if (id === 'mysql') settings.mysqlDatabase = name
  else if (id === 'mongodb') settings.mongoDatabase = name
  else if (id === 'sqlite') projectState(project.root).database = name
  else if (settings.mssql) settings.mssql.database = name
}

export function chooseEngine(id: EngineId) {
  // Whatever is running finishes on the engine it started on
  if (id === engineId() || data.running) return
  settings.engine = id
  Object.assign(data, { report: null, tables: [], collections: [], databases: [], error: '', tab: 'result' })
  saveSettings()
}

export function chooseDatabase(name: string) {
  setDatabase(name)
  data.report = null
  saveSettings()
  refreshSchema()
}

// Only the newest schema request may write its answer
let asked = 0

export async function refreshSchema() {
  const id = engineId()
  const request = ++asked
  if (blocked()) {
    Object.assign(data, { tables: [], collections: [], databases: [] })
    return
  }
  try {
    if (id === 'mongodb') {
      const found = await api.mongoBrowse(database())
      if (request !== asked) return
      data.databases = found.databases
      data.collections = found.collections
    } else {
      if (id !== 'sqlite') {
        const databases = await api.dbDatabases(id)
        if (request !== asked) return
        data.databases = databases
        if (!databases.includes(database())) setDatabase(databases[0] ?? '')
      }
      const name = database()
      const tables = name ? await api.dbSchema(id, project.root, name) : []
      if (request !== asked) return
      data.tables = tables
    }
    data.error = ''
  } catch (error) {
    if (request !== asked) return
    Object.assign(data, { tables: [], collections: [] })
    data.error = String(error)
  }
}

function show(report: Report) {
  data.report = report
  data.result = Math.max(0, report.results.length - 1)
  data.tab = report.failed || !report.results.length ? 'messages' : 'result'
}

/** Run one thing at a time, keeping its error on screen. */
async function attempt(busy: string, work: () => Promise<void>) {
  if (data.running) return
  Object.assign(data, { running: true, busy, error: '' })
  try {
    await work()
  } catch (error) {
    data.error = String(error)
  } finally {
    Object.assign(data, { running: false, busy: '' })
  }
}

function showMongo(report: MongoReport) {
  // The shell may have switched with "use"
  settings.mongoDatabase = report.database
  // A script it could not read says nothing about what is there
  if (!report.failed || report.collections.length) {
    data.databases = report.databases
    data.collections = report.collections
  }
  saveSettings()
  show(report)
}

export async function run(script: string, firstLine = 1) {
  const kind = engine()
  if (blocked() || !script.trim()) return
  remember(script)
  // SQLite needs a file to run against
  if (kind === 'sqlite' && !database()) return newDatabase(() => run(script, firstLine))
  await attempt('', async () => {
    if (!kind) return showMongo(await api.mongoRun(database(), script, firstLine))
    const report = await api.dbRun(kind, project.root, database(), script, firstLine)
    if (kind !== 'sqlite' && report.database !== null) setDatabase(report.database)
    data.script = script
    show(report)
    await refreshSchema()
  })
}

/** The selected text, or else the whole file. */
export function runEditor() {
  const doc = project.active ? getDoc(project.active) : undefined
  if (!doc || !isQueryFile(doc.path)) return
  const { from, to, empty } = doc.state.selection.main
  if (empty) return run(doc.state.doc.toString())
  return run(doc.state.sliceDoc(from, to), doc.state.doc.lineAt(from).number)
}

export const stop = () => api.dbCancel()

const newDatabaseText: Record<EngineId, { text: string; value: string }> = {
  sqlite: { text: 'A .db file in this project', value: 'practice' },
  mysql: { text: 'On the local MariaDB server', value: 'uni_db' },
  mongodb: { text: 'It appears in the list once you add something to it', value: 'uni_db' },
  mssql: { text: 'On your SQL Server, if your login may create databases', value: 'uni_db' },
}

export function newDatabase(then?: () => void) {
  const id = engineId()
  if (blocked()) return
  ask({
    title: 'New database',
    ...newDatabaseText[id],
    confirm: 'Create',
    submit: async (name) => {
      const wrong = problemWith(name)
      if (wrong) return wrong
      if (name.includes('/')) return 'A database name cannot contain /'
      if (id === 'mongodb' && /[\s."$\\]/.test(name)) return 'Use letters, digits, - and _'
      if (id === 'sqlite') {
        const file = isDatabase(name) ? name : `${name}.db`
        await api.createEntry(project.root, file, false)
        await refresh()
        chooseDatabase(file)
      } else {
        if (id !== 'mongodb') await api.dbCreate(id, name)
        chooseDatabase(name)
      }
      then?.()
    },
  })
}

export async function loadPractice(practice: Practice) {
  const id = engineId()
  if (blocked() || data.running) return
  const target = id === 'sqlite' ? `${practice.id}.db` : practice.id
  if (id !== 'sqlite') await refreshSchema()
  const exists = id === 'sqlite' ? !!findNode(target) : data.databases.includes(target)
  if (exists) {
    const where = id === 'mssql' ? ` on ${settings.mssql?.server}` : ''
    const replace = await ask({
      title: `Load ${practice.name} again`,
      text:
        id === 'sqlite'
          ? `${target} is replaced with a fresh copy. The old file goes to the Recycle Bin.`
          : `The database ${target}${where} and everything in it is replaced with a fresh copy.`,
      confirm: 'Replace',
      danger: true,
    })
    if (!replace) return
  }
  // The engine may have been switched while we were looking
  if (engineId() !== id) return
  await attempt(`Loading ${practice.name}`, async () => {
    await flushAll()
    const name =
      id === 'mongodb' ? await api.mongoPractice(practice.id) : await api.dbPractice(id, project.root, practice.id)
    await refresh()
    chooseDatabase(name)
    const queries = `${practice.id}${queryExtension()}`
    if (findNode(queries)) await openFile(queries)
    else await createEntry(queries, false, id === 'mongodb' ? practice.mongo : practice.queries)
  })
}

export async function importSql() {
  const kind = engine()
  if (!kind || blocked()) return
  if (kind === 'sqlite' && !database()) return newDatabase(importSql)
  const path = await open({ title: 'Import a .sql file', filters: [{ name: 'SQL', extensions: ['sql'] }] })
  if (!path) return
  await attempt('Importing', async () => {
    show(await api.dbImport(kind, project.root, database(), path))
    data.tab = 'messages'
    await refreshSchema()
  })
}

/** CSV for a table of rows, JSON for documents. */
export async function exportResult() {
  const json = engineId() === 'mongodb'
  const path = await save({
    defaultPath: json ? 'result.json' : 'result.csv',
    filters: [json ? { name: 'JSON', extensions: ['json'] } : { name: 'CSV', extensions: ['csv'] }],
  })
  if (!path) return
  try {
    await (json ? api.mongoExport(data.result, path) : api.dbExport(data.result, path))
  } catch (error) {
    data.error = String(error)
  }
}

export async function connectServer(details: SqlLogin) {
  data.version = await api.mssqlConnect(details)
  const { server, windows, user, trust } = details
  settings.mssql = { server, windows, user, trust, database: settings.mssql?.database }
  Object.assign(data, { connected: true, report: null, error: '' })
  saveSettings()
  refreshSchema()
}

export async function disconnectServer() {
  await api.mssqlDisconnect()
  Object.assign(data, { connected: false, version: '', report: null, tables: [], databases: [] })
}

// ---- history ----

const HISTORY = 40

/** Keep what was run, newest first, once for each different text */
function remember(script: string) {
  const sql = script.trim()
  const rest = (settings.history ?? []).filter((item) => item.sql !== sql || item.engine !== engineId())
  settings.history = [{ sql, engine: engineId(), at: Date.now() }, ...rest].slice(0, HISTORY)
  saveSettings()
}

export function clearHistory() {
  settings.history = []
  saveSettings()
}

// ---- editing rows ----

/** Whether this result can be edited in place, and how */
export function editTargetFor(result: QueryResult): EditTarget | null {
  if (!engine() || data.report?.results.length !== 1 || !data.script) return null
  return findEditTarget(data.script, result, data.tables)
}

/** Run one change, giving back what went wrong or null */
async function change(sql: string): Promise<string | null> {
  const kind = engine()
  if (!kind || data.running) return 'Wait for the running query to finish.'
  try {
    const report = await api.dbRun(kind, project.root, database(), sql, 1)
    if (report.failed) return report.messages.find((message) => !message.ok)?.text ?? 'The change was not saved.'
    if (report.messages[0]?.text === '0 rows changed') return 'Nothing was changed, the row is no longer like this. Run the query again.'
    return null
  } catch (error) {
    return String(error)
  }
}

export async function updateCell(result: QueryResult, target: EditTarget, row: number, column: number, value: string | null) {
  const kind = engine()!
  const locked = lockedBecause(target, result.rows[row], column)
  if (locked) return locked
  const numeric = takesNumbers(target, result)
  let sql: string
  try {
    sql = updateSql(kind, target, numeric, result.rows[row], column, value)
  } catch (error) {
    return (error as Error).message
  }
  const failed = await change(sql)
  if (!failed) result.rows[row][column] = value
  return failed
}

export async function deleteRow(result: QueryResult, target: EditTarget, row: number) {
  const locked = lockedBecause(target, result.rows[row], target.keys[0])
  if (locked) return locked
  const numeric = takesNumbers(target, result)
  const failed = await change(deleteSql(engine()!, target, numeric, result.rows[row]))
  if (!failed) {
    result.rows.splice(row, 1)
    result.total = Math.max(0, result.total - 1)
  }
  return failed
}
