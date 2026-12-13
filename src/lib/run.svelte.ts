/** Running the open file and collecting what it prints. */
import { api, type RunEvent } from './api'
import { detectInstalls, installPack, packs, pythonHome, pythonReady, refreshPacks, useExisting } from './packs.svelte'
import { allFiles, flushAll, project, report } from './project.svelte'
import { projectState } from './settings.svelte'
import { findProblem, type Problem } from './traceback'

export type Kind = 'command' | 'out' | 'err' | 'in' | 'note' | 'ok' | 'fail'

export interface Segment {
  id: number
  kind: Kind
  text: string
}

// Old output is dropped past this, to keep the window fast
const MAX_CHARS = 200_000
const SEGMENT_CHARS = 4000

export const run = $state({
  running: false,
  /** Set when Run needs Python first, holds the file to run afterwards */
  waitingFor: null as string | null,
  problem: null as Problem | null,
})

// Kept outside deep $state: it is replaced as a whole and can be large
let segments = $state.raw<Segment[]>([])
let nextId = 0
let errorTail = ''

export const output = () => segments

export function clearOutput() {
  segments = []
}

export function outputText() {
  return segments.map((segment) => segment.text).join('')
}

function append(kind: Kind, text: string) {
  const list = [...segments]
  const last = list.at(-1)
  if (last && last.kind === kind && last.text.length < SEGMENT_CHARS) {
    list[list.length - 1] = { ...last, text: last.text + text }
  } else {
    list.push({ id: nextId++, kind, text })
  }
  let size = list.reduce((total, segment) => total + segment.text.length, 0)
  while (size > MAX_CHARS && list.length > 1) size -= list.shift()!.text.length
  segments = list
}

/** Put a status line on its own row. */
function appendLine(kind: Kind, text: string) {
  const last = segments.at(-1)
  if (last && !last.text.endsWith('\n')) append(last.kind, '\n')
  append(kind, `${text}\n`)
}

export const canRun = (path: string | null): path is string => !!path && /\.py$/i.test(path)

/** Show the offer to set Python up, the run continues afterwards. */
function askForPython(path: string) {
  run.waitingFor = path
  detectInstalls().catch(report)
}

export async function start(path = project.active) {
  if (run.running || !canRun(path)) return
  if (!packs.overview) await refreshPacks()
  if (!pythonReady()) {
    askForPython(path)
    return
  }
  run.running = true
  run.waitingFor = null
  run.problem = null
  errorTail = ''
  try {
    if (!(await flushAll())) {
      run.running = false
      return
    }
    let input = projectState(project.root).inputs[path] ?? ''
    if (input && !input.endsWith('\n')) input += '\n'

    clearOutput()
    const name = path.split('/').pop()!
    appendLine('command', `$ python ${name.includes(' ') ? `"${name}"` : name}`)
    if (input) appendLine('note', 'Using the text from the Input tab')
    await api.runPython(project.root, path, input, onEvent)
  } catch (error) {
    run.running = false
    // The pack may have been removed outside Quadra
    await refreshPacks()
    if (pythonReady()) report(error)
    else askForPython(path)
  }
}

function onEvent(event: RunEvent) {
  if (event.type === 'output') {
    append(event.stream, event.text)
    if (event.stream === 'err') errorTail = (errorTail + event.text).slice(-8000)
    return
  }
  run.running = false
  const seconds = (event.ms / 1000).toFixed(2)
  if (event.stopped) {
    appendLine('note', `Stopped after ${seconds} s`)
    return
  }
  appendLine(event.code === 0 ? 'ok' : 'fail', `Finished in ${seconds} s, exit code ${event.code}`)
  if (event.code !== 0) {
    run.problem = findProblem(errorTail, allFiles().map((file) => file.path), pythonHome())
  }
}

export async function installAndRun() {
  if ((await installPack('python')) && run.waitingFor) await start(run.waitingFor)
}

export async function useFoundAndRun() {
  if ((await useExisting('python')) && run.waitingFor) await start(run.waitingFor)
}

export const stop = () => api.stopRun()

export function send(line: string) {
  append('in', `${line}\n`)
  api.sendInput(`${line}\n`).catch(report)
}

export function endInput() {
  appendLine('note', 'End of input')
  api.endInput().catch(report)
}
