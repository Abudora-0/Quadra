/** The Data screen: which database is open, what is in it and what the last run returned. */
import { open, save } from '@tauri-apps/plugin-dialog'
import { api, type Engine, type Report, type ServerStatus, type Table } from './api'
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

export const data = $state({
  /** MySQL databases, which only the server knows */
  databases: [] as string[],
  tables: [] as Table[],
  report: null as Report | null,
  /** Which of the report's results the grid shows */
  result: 0,
  tab: 'result' as 'result' | 'messages' | 'schema',
  running: false,
  /** A slow step in progress, such as loading a practice database */
  busy: '',
  status: 'stopped' as ServerStatus,
  error: '',
})

export const engines = [
  { id: 'sqlite', name: 'SQLite', dot: '#8FB4E8' },
  { id: 'mysql', name: 'MySQL', dot: '#5CC8E0' },
  { id: 'mongodb', name: 'MongoDB', dot: '#5EDC8A' },
  { id: 'mssql', name: 'SQL Server', dot: '#FF6B6B' },
]

export const engineId = () => settings.engine ?? 'sqlite'
/** Null for an engine that cannot be used yet. */
export function engine(): Engine | null {
  const id = engineId()
  return id === 'sqlite' || id === 'mysql' ? id : null
}

export const needsPack = () => engine() === 'mysql' && !packReady('mariadb')

export const sqliteFiles = () => allFiles().map((file) => file.path).filter(isDatabase)

/** The database queries run against, '' when none is picked. */
export function database() {
  if (engine() === 'mysql') return settings.mysqlDatabase ?? ''
  // Read only: this runs inside derived values, which must not create settings
  const wanted = settings.projects[project.root]?.database
  return wanted && findNode(wanted) ? wanted : (sqliteFiles()[0] ?? '')
}

export function chooseEngine(id: string) {
  if (id === engineId()) return
  settings.engine = id
  Object.assign(data, { report: null, tables: [], error: '', tab: 'result' })
  saveSettings()
}

export function chooseDatabase(name: string) {
  if (engine() === 'mysql') settings.mysqlDatabase = name
  else projectState(project.root).database = name
  data.report = null
  saveSettings()
  refreshSchema()
}

// Only the newest schema request may write its answer
let asked = 0

export async function refreshSchema() {
  const kind = engine()
  const request = ++asked
  if (!kind || needsPack()) {
    data.tables = []
    data.databases = []
    return
  }
  try {
    if (kind === 'mysql') {
      const databases = await api.dbDatabases()
      if (request !== asked) return
      data.databases = databases
      if (!databases.includes(database())) settings.mysqlDatabase = databases[0] ?? ''
    }
    const name = database()
    const tables = name ? await api.dbSchema(kind, project.root, name) : []
    if (request !== asked) return
    data.tables = tables
    data.error = ''
  } catch (error) {
    if (request !== asked) return
    data.tables = []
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

export async function run(script: string, firstLine = 1) {
  const kind = engine()
  if (!kind || needsPack() || !script.trim()) return
  // SQLite needs a file to run against
  if (kind === 'sqlite' && !database()) return newDatabase(() => run(script, firstLine))
  await attempt('', async () => {
    const report = await api.dbRun(kind, project.root, database(), script, firstLine)
    if (kind === 'mysql' && report.database !== null) settings.mysqlDatabase = report.database
    show(report)
    await refreshSchema()
  })
}

/** The selected text, or else the whole file. */
export function runEditor() {
  const doc = project.active ? getDoc(project.active) : undefined
  if (!doc || !/\.sql$/i.test(doc.path)) return
  const { from, to, empty } = doc.state.selection.main
  if (empty) return run(doc.state.doc.toString())
  return run(doc.state.sliceDoc(from, to), doc.state.doc.lineAt(from).number)
}

export const stop = () => api.dbCancel()

export function newDatabase(then?: () => void) {
  const kind = engine()
  if (!kind) return
  ask({
    title: 'New database',
    text: kind === 'sqlite' ? 'A .db file in this project' : 'On the local MariaDB server',
    value: kind === 'sqlite' ? 'practice' : 'uni_db',
    confirm: 'Create',
    submit: async (name) => {
      const wrong = problemWith(name)
      if (wrong) return wrong
      if (name.includes('/')) return 'A database name cannot contain /'
      if (kind === 'sqlite') {
        const file = isDatabase(name) ? name : `${name}.db`
        await api.createEntry(project.root, file, false)
        await refresh()
        chooseDatabase(file)
      } else {
        await api.dbCreate(name)
        chooseDatabase(name)
      }
      then?.()
    },
  })
}

export async function loadPractice(practice: Practice) {
  const kind = engine()
  if (!kind || needsPack()) return
  const target = kind === 'sqlite' ? `${practice.id}.db` : practice.id
  if (kind === 'mysql') await refreshSchema()
  const exists = kind === 'sqlite' ? !!findNode(target) : data.databases.includes(target)
  if (exists) {
    const replace = await ask({
      title: `Load ${practice.name} again`,
      text:
        kind === 'sqlite'
          ? `${target} is replaced with a fresh copy. The old file goes to the Recycle Bin.`
          : `The database ${target} and everything in it is replaced with a fresh copy.`,
      confirm: 'Replace',
      danger: true,
    })
    if (!replace) return
  }
  await attempt(`Loading ${practice.name}`, async () => {
    await flushAll()
    const name = await api.dbPractice(kind, project.root, practice.id)
    await refresh()
    chooseDatabase(name)
    const queries = `${practice.id}.sql`
    if (findNode(queries)) await openFile(queries)
    else await createEntry(queries, false, practice.queries)
  })
}

export async function importSql() {
  const kind = engine()
  if (!kind || needsPack()) return
  if (kind === 'sqlite' && !database()) return newDatabase(importSql)
  const path = await open({ title: 'Import a .sql file', filters: [{ name: 'SQL', extensions: ['sql'] }] })
  if (!path) return
  await attempt('Importing', async () => {
    show(await api.dbImport(kind, project.root, database(), path))
    data.tab = 'messages'
    await refreshSchema()
  })
}

export async function exportCsv() {
  const path = await save({ defaultPath: 'result.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] })
  if (!path) return
  try {
    await api.dbExport(data.result, path)
  } catch (error) {
    data.error = String(error)
  }
}
