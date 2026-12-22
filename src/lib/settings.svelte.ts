/** What Quadra remembers between launches, saved as data/settings.json. */
import { isTauri } from '@tauri-apps/api/core'
import { api, type EngineId } from './api'
import type { Prefs } from './prefs.svelte'

export interface ProjectState {
  tabs: string[]
  active: string | null
  /** Saved program input, by file */
  inputs: Record<string, string>
  /** Inputs kept under a name, to switch between, by file */
  namedInputs?: Record<string, { name: string; text: string }[]>
  /** Lines the debugger pauses on, by file */
  breakpoints?: Record<string, number[]>
  /** The SQLite file the Data screen has open */
  database?: string
  /** The file the Diagrams screen has open */
  diagram?: string
  /** Task title on the exported sheet, by file */
  titles?: Record<string, string>
}

export interface Recent {
  root: string
  path: string
  at: number
}

interface Settings {
  /** Choices from the Settings screen */
  prefs?: Partial<Prefs>
  root: string
  projects: Record<string, ProjectState>
  recent: Recent[]
  /** The Data screen's last engine and server databases */
  engine?: EngineId
  mysqlDatabase?: string
  mongoDatabase?: string
  /** How to reach the user's SQL Server. The password is never saved. */
  mssql?: { server: string; windows: boolean; user: string; trust: boolean; database?: string }
  /** Practice exercises solved, as "language/exercise", with when */
  practice?: Record<string, number>
  /** The newest queries run on the Data screen */
  history?: { sql: string; engine: EngineId; at: number }[]
  /** Printed at the top of an exported sheet */
  student?: { course: string; name: string; regNo: string }
  /** How the last sheet was exported */
  sheet?: { format: 'png' | 'pdf' | 'svg'; dark: boolean; output: boolean; numbers: boolean; header: boolean }
}

export const DEFAULT_ROOT = 'projects/My project'

export const settings = $state<Settings>({ root: DEFAULT_ROOT, projects: {}, recent: [] })

let timer: ReturnType<typeof setTimeout> | undefined

export async function loadSettings() {
  if (!isTauri()) return
  const saved = (await api.loadSettings()) as Partial<Settings> | null
  if (saved) Object.assign(settings, saved)
}

export function projectState(root: string): ProjectState {
  settings.projects[root] ??= { tabs: [], active: null, inputs: {} }
  return settings.projects[root]
}

export async function flushSettings() {
  clearTimeout(timer)
  if (isTauri()) await api.saveSettings($state.snapshot(settings))
}

/** Call after changing anything above. Writes are grouped together. */
export function saveSettings() {
  clearTimeout(timer)
  timer = setTimeout(flushSettings, 400)
}

export function addRecent(root: string, path: string) {
  const others = settings.recent.filter((item) => item.root !== root || item.path !== path)
  settings.recent = [{ root, path, at: Date.now() }, ...others].slice(0, 4)
  saveSettings()
}
