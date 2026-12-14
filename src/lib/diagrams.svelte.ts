/** The Diagrams screen: which file is on the canvas, saving it, export and drawing a database. */
import { save } from '@tauri-apps/plugin-dialog'
import { api } from './api'
import { database, engine } from './data.svelte'
import { diagramTypes, isDiagram, typeOf, type Box, type Canvas, type DiagramType, type ExportFormat } from './diagrams/catalog'
import { go } from './nav.svelte'
import { allFiles, findNode, project, renameEntry } from './project.svelte'
import { addRecent, projectState, saveSettings, settings } from './settings.svelte'
import { ask } from './ui/prompts.svelte'

const SAVE_DELAY_MS = 400

export interface Drawing {
  boxes: Box[]
  links: { from: string; to: string; connector: string; label: string }[]
}

export const diagrams = $state({
  type: 'flow' as DiagramType,
  /** Null for a new diagram that has nothing in it yet */
  path: null as string | null,
  /** Bumped when the canvas has to load again */
  version: 0,
  /** Tables waiting to be drawn once the canvas is there */
  build: null as Drawing | null,
  error: '',
})

let pending: { root: string; path: string; text: string } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let writing = Promise.resolve()
/** Finishes a label still being typed on the canvas */
let commit = () => {}

export function onCommit(finish: () => void) {
  commit = finish
}

export const diagramFiles = (type?: DiagramType) =>
  allFiles()
    .map((file) => file.path)
    .filter((path) => isDiagram(path) && (!type || typeOf(path) === type))

function switchTo(path: string | null, type: DiagramType) {
  diagrams.path = path
  diagrams.type = type
  diagrams.error = ''
  projectState(project.root).diagram = path ?? undefined
  // A new diagram is added once it has been written
  if (path && findNode(path)) addRecent(project.root, path)
  saveSettings()
  diagrams.version++
}

export async function showDiagram(path: string) {
  await flushDiagram()
  switchTo(path, typeOf(path))
}

/** The last used diagram of this type, or an empty one */
export async function showType(type: DiagramType) {
  if (type === diagrams.type) return
  await flushDiagram()
  const recent = settings.recent.find(
    (item) => item.root === project.root && isDiagram(item.path) && typeOf(item.path) === type && findNode(item.path),
  )
  switchTo(recent?.path ?? diagramFiles(type)[0] ?? null, type)
}

export async function newDiagram() {
  await flushDiagram()
  switchTo(null, diagrams.type)
}

export async function renameDiagram() {
  const from = diagrams.path!
  const folder = from.slice(0, from.lastIndexOf('/') + 1)
  const ext = from.slice(from.lastIndexOf('.'))
  await ask({
    title: 'Rename diagram',
    value: from.slice(folder.length),
    confirm: 'Rename',
    submit: async (name) => {
      if (!name) return 'Type a name'
      const to = folder + (name.toLowerCase().endsWith(ext) ? name : name + ext)
      if (to === from) return
      await flushDiagram()
      await renameEntry(from, to)
      switchTo(to, diagrams.type)
    },
  })
}

/** Pick up where this project was left, once its files are known */
export function restoreDiagram() {
  if (diagrams.build) return
  const saved = projectState(project.root).diagram
  const path = saved && findNode(saved) ? saved : (diagramFiles(diagrams.type)[0] ?? null)
  switchTo(path, path ? typeOf(path) : diagrams.type)
}

/** 'diagram.erd', then 'diagram 2.erd' and so on */
function unusedPath() {
  const { file, ext } = diagramTypes.find((type) => type.id === diagrams.type)!
  let path = `${file}.${ext}`
  for (let i = 2; findNode(path); i++) path = `${file} ${i}.${ext}`
  return path
}

export function diagramChanged(text: string) {
  if (!diagrams.path) {
    diagrams.path = unusedPath()
    projectState(project.root).diagram = diagrams.path
    saveSettings()
  }
  pending = { root: project.root, path: diagrams.path, text }
  clearTimeout(timer)
  timer = setTimeout(write, SAVE_DELAY_MS)
}

function write(): Promise<void> {
  clearTimeout(timer)
  writing = writing.then(async () => {
    const job = pending
    if (!job) return
    pending = null
    try {
      const fresh = !findNode(job.path)
      await api.writeFile(job.root, job.path, { text: job.text, bom: false, crlf: false })
      diagrams.error = ''
      project.saves++
      if (fresh && job.root === project.root) {
        project.tree = await api.listTree(job.root)
        addRecent(job.root, job.path)
      }
    } catch (error) {
      // Keep it for the next try, unless something newer is already waiting
      pending ??= job
      diagrams.error = `Could not save ${job.path}: ${error}`
    }
  })
  return writing
}

/** Write what has not been written. False means it could not be saved. */
export async function flushDiagram() {
  commit()
  await write()
  return !pending
}

/** Draw the tables of the database that is open on the Data screen */
export async function diagramFromDatabase() {
  const kind = engine()
  const name = database()
  if (!kind || !name) return
  const tables = (await api.dbSchema(kind, project.root, name)).filter((table) => !table.view)
  if (!tables.length) throw new Error(`${name} has no tables yet`)

  const boxes: Box[] = tables.map((table) => ({
    kind: 'entity',
    name: table.name,
    rows: table.columns.map((column) => ({ name: column.name, type: column.kind, pk: column.pk, fk: !!column.fk })),
  }))
  // One arrow from each table that is pointed to, towards the many side
  const links: Drawing['links'] = []
  for (const table of tables) {
    for (const column of table.columns) {
      // "table.column", where the table may carry a schema: "sales.orders.id"
      const dot = column.fk?.lastIndexOf('.') ?? -1
      const parent = dot < 0 ? column.fk : column.fk?.slice(0, dot)
      if (!parent || !tables.some((other) => other.name === parent)) continue
      const twice = links.find((link) => link.from === parent && link.to === table.name)
      if (twice) twice.label = 'has many'
      else links.push({ from: parent, to: table.name, connector: '1n', label: 'has many' })
    }
  }

  // A server allows names that a file cannot have
  const path = `${name.replace(/\.(db|sqlite3?)$/i, '').replace(/[\\/:*?"<>|]/g, '_')}.erd`
  if (findNode(path)) {
    const replace = await ask({
      title: `Replace ${path}?`,
      text: 'It is drawn again from the database. Changes you made to the drawing are lost.',
      confirm: 'Replace',
      danger: true,
    })
    if (!replace) return
  }
  await flushDiagram()
  diagrams.build = { boxes, links }
  switchTo(path, 'er')
  go('diagrams')
}

export async function exportDiagram(canvas: Canvas, format: ExportFormat, light: boolean) {
  const name = (diagrams.path ?? 'diagram').split('/').pop()!.replace(/\.[^.]+$/, '')
  const target = await save({
    defaultPath: `${name}.${format}`,
    filters: [{ name: format.toUpperCase(), extensions: [format] }],
  })
  if (!target) return null
  // Copied out of the canvas frame, whose arrays Tauri would not take as raw bytes
  await api.saveExport(target, new Uint8Array(await canvas.image(format, light)))
  return target
}
