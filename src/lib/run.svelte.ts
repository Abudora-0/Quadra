/** Running the open file and collecting what it prints. */
import { api, type RunEvent } from './api'
import { detectInstalls, installPack, packReady, packs, packStatus, refreshPacks, useExisting } from './packs.svelte'
import { findProblems, type Problem } from './problems'
import { allFiles, flushAll, project, report } from './project.svelte'
import { projectState } from './settings.svelte'
import { languageFor, type Language } from './theme/themes'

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
  /** The compiler is still at work */
  compiling: false,
  /** Set when Run needs a pack first, holds the file to run afterwards */
  waitingFor: null as string | null,
  problems: [] as Problem[],
})

// Kept outside deep $state: it is replaced as a whole and can be large
let segments = $state.raw<Segment[]>([])
let nextId = 0
/** What the error lines are read from: the compiler's output, then the program's stderr */
let errorText = ''
let script = ''
let scriptRoot = ''

export const output = () => segments

/** What the last run of this file printed, without Quadra's own status lines */
export function outputOf(path: string) {
  if (path !== script || project.root !== scriptRoot) return []
  return segments.filter((segment) => ['command', 'out', 'err', 'in'].includes(segment.kind))
}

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

export const canRun = (path: string | null): path is string => !!path && !!languageFor(path)?.packs.length

export const missingPacks = (path: string) => languageFor(path)?.packs.filter((id) => !packReady(id)) ?? []

/** Show the offer to set the language up, the run continues afterwards. */
function askForPacks(path: string) {
  run.waitingFor = path
  detectInstalls().catch(report)
}

/** "gcc main.c -o main && main", from the language's example command. */
function commandFor(language: Language, name: string) {
  const stem = name.replace(/\.[^.]*$/, '')
  const quoted = (text: string) => (text.includes(' ') ? `"${text}"` : text)
  // One pass, so "grades" inside the new name is not replaced again
  return language.command.replace(/grades(\.\w+)?/gi, (match, extension = '') =>
    quoted(match.toLowerCase() === language.file.toLowerCase() ? name : stem + extension),
  )
}

export async function start(path = project.active) {
  if (run.running || !canRun(path)) return
  if (!packs.overview) await refreshPacks()
  if (missingPacks(path).length) {
    askForPacks(path)
    return
  }
  run.running = true
  run.waitingFor = null
  run.problems = []
  run.compiling = !/\.(py|js|mjs|cjs|php)$/i.test(path)
  errorText = ''
  script = path
  scriptRoot = project.root
  try {
    if (!(await flushAll())) {
      run.running = run.compiling = false
      return
    }
    let input = projectState(project.root).inputs[path] ?? ''
    if (input && !input.endsWith('\n')) input += '\n'

    clearOutput()
    appendLine('command', `$ ${commandFor(languageFor(path)!, path.split('/').pop()!)}`)
    if (input) appendLine('note', 'Using the text from the Input tab')
    await api.runFile(project.root, path, input, onEvent)
  } catch (error) {
    run.running = run.compiling = false
    // The pack may have been removed outside Quadra
    await refreshPacks()
    if (missingPacks(path).length) askForPacks(path)
    else report(error)
  }
}

/** Windows ends a crashed program with one of these, and prints nothing itself. */
const crashes: Record<number, string> = {
  [-1073741819]: 'The program touched memory it may not. Check pointers and array indexes.',
  [-1073741571]: 'The program ran out of stack. Check for recursion that never ends.',
  [-1073741676]: 'The program divided a whole number by zero.',
  [-1073740940]: 'The program damaged its memory. Check writes past the end of an array.',
  [-1073741515]: 'Windows is missing a DLL the program needs, often the Visual C++ runtime.',
}

/** Python's own folder, so its files are not blamed for errors. */
function pythonLibrary() {
  if (!/\.py$/i.test(script)) return ''
  const external = packStatus('python')?.external
  if (external) return external.path.replace(/[\\/][^\\/]+$/, '')
  return `${packs.overview?.dir ?? ''}\\python`
}

function onEvent(event: RunEvent) {
  if (event.type === 'output') {
    append(event.stream, event.text)
    // Compilers list the first mistake first, a crash is explained at the end
    if (run.compiling) errorText = (errorText + event.text).slice(0, 20_000)
    else if (event.stream === 'err') errorText = (errorText + event.text).slice(-8000)
    return
  }
  if (event.type === 'started') {
    run.compiling = false
    errorText = ''
    return
  }

  const failedToBuild = run.compiling
  run.running = run.compiling = false
  const seconds = (event.ms / 1000).toFixed(2)
  if (event.stopped) {
    appendLine('note', `Stopped after ${seconds} s`)
    return
  }
  if (event.code === 0) {
    appendLine('ok', `Finished in ${seconds} s, exit code 0`)
    return
  }
  if (crashes[event.code ?? 0]) appendLine('fail', crashes[event.code!])
  appendLine('fail', failedToBuild ? 'Build failed' : `Finished in ${seconds} s, exit code ${event.code}`)
  run.problems = findProblems({
    script,
    text: errorText,
    compiling: failedToBuild,
    files: allFiles().map((file) => file.path),
    library: pythonLibrary(),
  })
}

export async function installAndRun() {
  const path = run.waitingFor
  if (!path) return
  for (const id of missingPacks(path)) {
    if (!(await installPack(id))) return
  }
  await start(path)
}

export async function useFoundAndRun() {
  const path = run.waitingFor
  if (!path) return
  for (const id of missingPacks(path).filter((id) => packs.found[id])) {
    if (!(await useExisting(id))) return
  }
  await start(path)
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
