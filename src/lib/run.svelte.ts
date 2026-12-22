/** Running the open file and collecting what it prints. */
import { api, type Pause, type RunEvent, type Step } from './api'
import { runnerFor } from './extensions.svelte'
import { gather } from './gather'
import { detectInstalls, installPack, packReady, packs, packStatus, refreshPacks, useExisting } from './packs.svelte'
import { findProblems, type Problem } from './problems'
import { allFiles, breakpointList, flushAll, openFile, project, report } from './project.svelte'
import { ask } from './ui/prompts.svelte'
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
  /** The file is running, or about to, under the debugger */
  debugging: false,
  /** Where the debugger has stopped, and which call of the stack is shown */
  paused: null as Pause | null,
  frame: 0,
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
  printed.flush()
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

const printed = gather<Kind>(append)

/** Put a status line on its own row. */
function appendLine(kind: Kind, text: string) {
  const last = segments.at(-1)
  if (last && !last.text.endsWith('\n')) append(last.kind, '\n')
  append(kind, `${text}\n`)
}

export const canRun = (path: string | null): path is string =>
  !!path && (!!languageFor(path)?.packs.length || !!runnerFor(path))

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

/** An extension's command, with its placeholders filled in as far as they make sense here */
function extensionCommand(parts: string[], name: string) {
  const stem = name.replace(/\.[^.]*$/, '')
  return parts.join(' ').replaceAll('{file}', name).replaceAll('{stem}', stem).replaceAll('{build}', 'build')
}

/** Whether npm install should go first. Null when the user would rather not run at all. */
async function wantsInstall(path: string) {
  if (!/\.(js|mjs|cjs|ts)$/i.test(path)) return false
  const missing = await api.missingPackages(project.root, path)
  if (!missing.length) return false
  const names = missing.length > 3 ? `${missing.slice(0, 3).join(', ')} and ${missing.length - 3} more` : missing.join(', ')
  const yes = await ask({
    title: 'Install packages first?',
    text: `package.json lists ${names}, not installed yet. npm downloads them into this folder.`,
    confirm: 'Install and run',
  })
  return yes || null
}

export async function start(path = project.active, debugging = false) {
  if (run.running || !canRun(path)) return
  run.debugging = debugging
  run.paused = null
  if (!packs.overview) await refreshPacks()
  if (missingPacks(path).length) {
    askForPacks(path)
    return
  }
  run.running = true
  run.waitingFor = null
  run.problems = []
  const runner = languageFor(path)?.packs.length ? undefined : runnerFor(path)
  run.compiling = runner ? !!runner.compile.length : !/\.(py|js|mjs|cjs|php)$/i.test(path)
  errorText = ''
  script = path
  scriptRoot = project.root
  try {
    if (!(await flushAll())) {
      run.running = run.compiling = false
      return
    }
    const install = await wantsInstall(path)
    if (install === null) {
      run.running = run.compiling = false
      return
    }
    // A failed install is a failed build, not the program's own exit
    if (install) run.compiling = true
    let input = projectState(project.root).inputs[path] ?? ''
    if (input && !input.endsWith('\n')) input += '\n'

    clearOutput()
    const name = path.split('/').pop()!
    const command = runner ? extensionCommand(runner.run, name) : commandFor(languageFor(path)!, name)
    appendLine('command', `$ ${install ? 'npm install && ' : ''}${command}`)
    if (input) appendLine('note', 'Using the text from the Input tab')
    await api.runFile(project.root, path, input, install, debugging ? breakpointList() : null, onEvent)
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
    printed.push(event.stream, event.text)
    // Compilers list the first mistake first, a crash is explained at the end
    if (run.compiling) errorText = (errorText + event.text).slice(0, 20_000)
    else if (event.stream === 'err') errorText = (errorText + event.text).slice(-8000)
    return
  }
  // Whatever happened next is shown below the output that came before it
  printed.flush()
  if (event.type === 'paused') {
    run.paused = event
    run.frame = 0
    // A crash deep in a library may leave no line of the user's to show
    if (event.frames.length) openFile(event.frames[0].file)
    return
  }
  if (event.type === 'started') {
    run.compiling = false
    errorText = ''
    return
  }

  const failedToBuild = run.compiling
  run.running = run.compiling = false
  run.paused = null
  const seconds = (event.ms / 1000).toFixed(2)
  if (event.stopped) {
    appendLine('note', `Stopped after ${seconds} s`)
    return
  }
  if (event.code === 0) {
    appendLine('ok', `Finished in ${seconds} s, exit code 0`)
    return
  }
  // It never started, and the reason is already in the output
  if (event.code === null) {
    appendLine('fail', 'The program did not run')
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
  await start(path, run.debugging)
}

export async function useFoundAndRun() {
  const path = run.waitingFor
  if (!path) return
  for (const id of missingPacks(path).filter((id) => packs.found[id])) {
    if (!(await useExisting(id))) return
  }
  await start(path, run.debugging)
}

export function step(kind: Step) {
  if (!run.paused) return
  run.paused = null
  api.debugStep(kind).catch(report)
}

export const stop = () => api.stopRun()

export function send(line: string) {
  printed.flush()
  append('in', `${line}\n`)
  api.sendInput(`${line}\n`).catch(report)
}

export function endInput() {
  printed.flush()
  appendLine('note', 'End of input')
  api.endInput().catch(report)
}
