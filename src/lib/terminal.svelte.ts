/** The terminal panel's session: what was typed, what came back, and the folder it is in. */
import { api, type TerminalEvent } from './api'
import { gather } from './gather'
import { project, refresh } from './project.svelte'

export interface Line {
  id: number
  kind: 'command' | 'out' | 'err' | 'in' | 'note'
  text: string
}

export const terminal = $state({
  /** The folder commands run in, relative to the project */
  cwd: '',
  running: false,
  /** Set to bring the panel forward, such as from Ctrl+`. The panel clears it. */
  wake: 0,
})

// Replaced as a whole, so it stays out of deep $state
let lines = $state.raw<Line[]>([])
let nextId = 0
let used: string[] = []
let root = ''

const MAX_CHARS = 200_000
// Joined up to here, so old output can be dropped a piece at a time
const PIECE_CHARS = 4000
// Colour codes would show as junk, the panel prints plain text
const ESCAPES = /\u001b\[[0-9;?]*[ -/]*[@-~]/g

export const history = () => used
export const transcriptText = () => lines.map((line) => line.text).join('')
export const transcript = () => lines

function add(kind: Line['kind'], text: string) {
  const last = lines.at(-1)
  // Output arrives in pieces, so it is joined while it is the same kind
  if (last && last.kind === kind && last.text.length < PIECE_CHARS && (kind === 'out' || kind === 'err')) {
    lines = [...lines.slice(0, -1), { ...last, text: last.text + text }]
  } else lines = [...lines, { id: nextId++, kind, text }]
  let total = lines.reduce((sum, line) => sum + line.text.length, 0)
  while (total > MAX_CHARS && lines.length > 1) total -= lines.shift()!.text.length
}

const printed = gather<Line['kind']>(add)

export function clearTerminal() {
  printed.flush()
  lines = []
}

/** Start again in the project folder when another project is opened */
export function resetTerminal() {
  if (root === project.root) return
  root = project.root
  terminal.cwd = ''
  lines = []
}

export const prompt = () => `${terminal.cwd || project.root.split(/[\\/]/).pop() || 'project'}>`

function onEvent(event: TerminalEvent) {
  if (event.type === 'output') printed.push(event.stream, event.text.replace(ESCAPES, ''))
  else {
    printed.flush()
    terminal.running = false
    if (event.stopped) add('note', 'Stopped\n')
    else if (event.code) add('note', `Exited with code ${event.code}\n`)
    // The command may have made or changed files
    refresh()
  }
}

/** Run a line, or give it to the running command as input */
export async function submit(text: string) {
  if (terminal.running) {
    printed.flush()
    add('in', `${text}\n`)
    await api.terminalInput(`${text}\n`)
    return
  }
  const line = text.trim()
  if (!line) return
  used = [...used.filter((one) => one !== line), line].slice(-50)
  add('command', `${prompt()} ${line}\n`)
  const cd = /^cd(?:\s+(?:\/d\s+)?(.*))?$/i.exec(line) ?? /^cd(\.\.)$/i.exec(line)
  try {
    if (cd) {
      terminal.cwd = await api.terminalCd(project.root, terminal.cwd, cd[1] ?? '')
    } else if (/^(cls|clear)$/i.test(line)) clearTerminal()
    else {
      terminal.running = true
      await api.terminalRun(project.root, terminal.cwd, line, onEvent)
    }
  } catch (error) {
    terminal.running = false
    add('err', `${error}\n`)
  }
}

export const stopCommand = () => api.terminalStop()
export const endInput = () => api.terminalEndInput()
