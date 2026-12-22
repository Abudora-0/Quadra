/** The open project: its file tree, tabs and autosave. */
import type { EditorState } from '@codemirror/state'
import { api, type TreeNode } from './api'
import { isDiagram } from './diagrams/catalog'
import { breakpointLines } from './editor/breakpoints'
import { createState, linting, lintFor, wrapExtension, wrapping } from './editor/setup'
import { prefs } from './prefs.svelte'
import { go, setLanguage } from './nav.svelte'
import { addRecent, DEFAULT_ROOT, projectState, saveSettings, settings } from './settings.svelte'
import { languageFor } from './theme/themes'

const SAVE_DELAY_MS = 400

export interface Doc {
  /** The project it belongs to, which may no longer be the open one when a save lands */
  root: string
  path: string
  state: EditorState
  bom: boolean
  crlf: boolean
  dirty: boolean
  scroll: number
  timer?: ReturnType<typeof setTimeout>
  /** Saves run one after another, so an older one never lands last */
  writing: Promise<void>
}

export const project = $state({
  root: '',
  tree: [] as TreeNode[],
  tabs: [] as string[],
  active: null as string | null,
  /** Bumped when the editor has to reload a document it already shows */
  version: 0,
  /** Bumped when files on disk change, so the live preview reloads */
  saves: 0,
  unsaved: false,
  jumpTo: null as number | null,
  cursor: { line: 1, column: 1 },
  /** True while text is selected in the editor */
  selected: false,
  error: '',
})

// CodeMirror states are not reactive data, so they live outside $state
const docs = new Map<string, Doc>()

export const getDoc = (path: string) => docs.get(path)

export function report(error: unknown) {
  project.error = String(error)
}

export function projectName() {
  return project.root.split(/[\\/]/).filter(Boolean).pop() ?? ''
}

export function findNode(path: string, nodes = project.tree): TreeNode | undefined {
  for (const node of nodes) {
    if (node.path === path) return node
    const child = node.dir ? findNode(path, node.children) : undefined
    if (child) return child
  }
}

export function allFiles(nodes = project.tree): TreeNode[] {
  return nodes.flatMap((node) => (node.dir ? allFiles(node.children) : [node]))
}

function remember() {
  const state = projectState(project.root)
  state.tabs = [...project.tabs]
  state.active = project.active
  saveSettings()
}

let opening: Promise<void> | null = null

/** Open the last project the first time the Code screen is shown. */
export function initProject() {
  opening ??= openProject(settings.root).catch(async (error) => {
    report(error)
    // The saved folder is gone, fall back to the built in one
    if (settings.root !== DEFAULT_ROOT) await openProject(DEFAULT_ROOT).catch(report)
  })
  return opening
}

export async function openProject(root: string) {
  if (!(await flushAll())) return
  if (root === DEFAULT_ROOT) await api.ensureProject(root)
  const tree = await api.listTree(root)
  // Typed while the folder was being read
  if (!(await flushAll())) return

  docs.clear()
  project.root = root
  project.tree = tree
  project.tabs = []
  project.active = null
  project.error = ''
  settings.root = root

  const saved = projectState(root)
  const wanted = saved.active
  for (const path of [...saved.tabs]) {
    if (findNode(path)) await load(path).catch(report)
  }
  const first = wanted && docs.has(wanted) ? wanted : (project.tabs[0] ?? findNode('main.py')?.path)
  if (first) await openFile(first)
  else remember()
}

async function load(path: string) {
  if (docs.has(path)) return
  const root = project.root
  const file = await api.readFile(root, path)
  const doc: Doc = {
    root,
    path,
    state: undefined as unknown as EditorState,
    bom: file.bom,
    crlf: file.crlf,
    dirty: false,
    scroll: 0,
    writing: Promise.resolve(),
  }
  doc.state = newState(doc, file.text)
  // Another call may have loaded it while we were reading
  if (docs.has(path)) return
  docs.set(path, doc)
  project.tabs.push(path)
}

export function showCursor(state: EditorState) {
  const head = state.selection.main.head
  const line = state.doc.lineAt(head)
  project.cursor = { line: line.number, column: head - line.from + 1 }
  project.selected = !state.selection.main.empty
}

/** Every breakpoint in a file that is still there. */
export function breakpointList() {
  return Object.entries(projectState(project.root).breakpoints ?? {})
    .filter(([file]) => findNode(file))
    .flatMap(([file, lines]) => lines.map((line) => ({ file, line })))
}

function keepBreakpoints(path: string, lines: number[]) {
  const state = projectState(project.root)
  if ((state.breakpoints?.[path] ?? []).join() === lines.join()) return
  state.breakpoints = { ...state.breakpoints, [path]: lines }
  saveSettings()
  // A running debugger hears of it, otherwise this does nothing
  api.debugBreakpoints(project.root, breakpointList()).catch(report)
}

function newState(doc: Doc, text: string) {
  const stops = projectState(project.root).breakpoints?.[doc.path]
  return createState(doc.path, text, (state, changed) => {
    doc.state = state
    showCursor(state)
    keepBreakpoints(doc.path, breakpointLines(state))
    if (changed) {
      doc.dirty = true
      project.unsaved = true
      clearTimeout(doc.timer)
      if (prefs.autosave) doc.timer = setTimeout(() => save(doc), SAVE_DELAY_MS)
    }
  }, stops, () => void save(doc))
}

export const isDatabase = (path: string) => /\.(db|sqlite3?)$/i.test(path)

export async function openFile(path: string, line?: number) {
  // A database is not text, it opens on the Data screen
  if (isDatabase(path)) {
    settings.engine = 'sqlite'
    projectState(project.root).database = path
    saveSettings()
    go('data')
    return
  }
  // Diagrams open on their own screen
  if (isDiagram(path)) {
    projectState(project.root).diagram = path
    addRecent(project.root, path)
    saveSettings()
    go('diagrams')
    return
  }
  try {
    await load(path)
  } catch (error) {
    report(error)
    return
  }
  project.error = ''
  project.active = path
  project.jumpTo = line ?? null
  const language = languageFor(path)
  if (language) setLanguage(language.name)
  addRecent(project.root, path)
  remember()
}

function save(doc: Doc): Promise<void> {
  clearTimeout(doc.timer)
  doc.writing = doc.writing.then(async () => {
    if (!doc.dirty) return
    const written = doc.state.doc
    try {
      await api.writeFile(doc.root, doc.path, { text: written.toString(), bom: doc.bom, crlf: doc.crlf })
      if (doc.state.doc === written) doc.dirty = false
      project.unsaved = [...docs.values()].some((other) => other.dirty)
      project.saves++
    } catch (error) {
      report(`Could not save ${doc.path}: ${error}`)
    }
  })
  return doc.writing
}

/** Write every unsaved change. False means something could not be saved. */
export async function flushAll() {
  await Promise.all([...docs.values()].map(save))
  return [...docs.values()].every((doc) => !doc.dirty)
}

function drop(path: string) {
  const doc = docs.get(path)
  clearTimeout(doc?.timer)
  docs.delete(path)
  const index = project.tabs.indexOf(path)
  if (index < 0) return
  project.tabs.splice(index, 1)
  if (project.active === path) {
    project.active = project.tabs[Math.min(index, project.tabs.length - 1)] ?? null
  }
}

export async function closeTab(path: string) {
  const doc = docs.get(path)
  if (doc) {
    await save(doc)
    // Keep the tab open rather than lose the change
    if (doc.dirty) return
  }
  drop(path)
  if (project.active) await openFile(project.active)
  else remember()
}

export async function createEntry(path: string, dir: boolean, text = '') {
  await api.createEntry(project.root, path, dir)
  if (text) await api.writeFile(project.root, path, { text, bom: false, crlf: false })
  project.tree = await api.listTree(project.root)
  project.saves++
  if (!dir) await openFile(path)
}

/** Open tabs at this path, or inside it when it is a folder. */
const tabsUnder = (path: string) => project.tabs.filter((tab) => tab === path || tab.startsWith(`${path}/`))

export async function renameEntry(from: string, to: string) {
  if (!(await flushAll())) return
  const moved = tabsUnder(from)
  const wasActive = project.active
  await api.renameEntry(project.root, from, to)
  moved.forEach(drop)
  project.tree = await api.listTree(project.root)
  project.saves++

  const state = projectState(project.root)
  const renamed = (path: string) => (path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path)
  state.inputs = Object.fromEntries(Object.entries(state.inputs).map(([path, text]) => [renamed(path), text]))
  state.namedInputs = Object.fromEntries(Object.entries(state.namedInputs ?? {}).map(([path, list]) => [renamed(path), list]))
  state.breakpoints = Object.fromEntries(Object.entries(state.breakpoints ?? {}).map(([path, lines]) => [renamed(path), lines]))
  state.diagram &&= renamed(state.diagram)
  state.titles = Object.fromEntries(Object.entries(state.titles ?? {}).map(([path, text]) => [renamed(path), text]))
  settings.recent = settings.recent.map((item) =>
    item.root === project.root ? { ...item, path: renamed(item.path) } : item,
  )

  for (const path of moved) await load(renamed(path)).catch(report)
  if (wasActive && findNode(renamed(wasActive))) await openFile(renamed(wasActive))
  else remember()
}

export async function deleteEntry(path: string) {
  await flushAll()
  await api.deleteEntry(project.root, path)
  tabsUnder(path).forEach(drop)
  project.tree = await api.listTree(project.root)
  project.saves++
  settings.recent = settings.recent.filter(
    (item) => item.root !== project.root || (item.path !== path && !item.path.startsWith(`${path}/`)),
  )
  remember()
}

/** Pick up changes made by other programs while Quadra was in the background. */
export async function refresh() {
  const root = project.root
  if (!root) return
  try {
    const tree = await api.listTree(root)
    // Another project was opened while this one was being read
    if (root !== project.root) return
    project.tree = tree
  } catch (error) {
    report(error)
    return
  }
  for (const doc of [...docs.values()]) {
    if (doc.dirty) continue
    if (!findNode(doc.path)) {
      drop(doc.path)
      continue
    }
    const file = await api.readFile(doc.root, doc.path).catch(() => null)
    if (!file || doc.dirty || file.text === doc.state.doc.toString()) continue
    Object.assign(doc, { bom: file.bom, crlf: file.crlf, state: newState(doc, file.text) })
    project.version++
  }
  remember()
}

/** The editor switches that can change while files are open. Used by the open file and every other tab. */
export const editorPrefEffects = (path: string) => [wrapping.reconfigure(wrapExtension()), linting.reconfigure(lintFor(path))]

/** Bring the tabs that are not on screen up to date with the Settings screen */
export function applyPrefsToTabs() {
  for (const doc of docs.values()) {
    if (doc.path === project.active) continue
    doc.state = doc.state.update({ effects: editorPrefEffects(doc.path) }).state
  }
}
