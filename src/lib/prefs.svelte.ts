/** The choices on the Settings screen. They are kept inside data/settings.json. */
import { saveSettings, settings } from './settings.svelte'

export type ThemeChoice = 'dark' | 'light' | 'system'

export interface Prefs {
  theme: ThemeChoice
  /** Editor text size in px */
  fontSize: number
  wrap: boolean
  autosave: boolean
  /** Tidy the file when Ctrl+S is pressed */
  formatOnSave: boolean
  /** Underline syntax mistakes while typing */
  lint: boolean
  /** Ask GitHub for a newer release when Quadra starts */
  updates: boolean
}

export const defaults: Prefs = {
  theme: 'dark',
  fontSize: 14,
  wrap: false,
  autosave: true,
  formatOnSave: false,
  lint: true,
  updates: false,
}

export const FONT_SIZES = { min: 11, max: 24 }

export const prefs = $state<Prefs>({ ...defaults })

const query = matchMedia('(prefers-color-scheme: light)')
const system = $state({ light: query.matches })
query.addEventListener('change', (event) => (system.light = event.matches))

/** The theme in use right now, with "system" settled to dark or light */
export function resolvedTheme(): 'dark' | 'light' {
  if (prefs.theme === 'system') return system.light ? 'light' : 'dark'
  return prefs.theme
}

/** Call once settings have been read from disk */
export function loadPrefs() {
  const saved = settings.prefs ?? {}
  for (const key of Object.keys(defaults) as (keyof Prefs)[]) {
    if (typeof saved[key] === typeof defaults[key]) (prefs[key] as Prefs[typeof key]) = saved[key] as Prefs[typeof key]
  }
  prefs.fontSize = Math.min(FONT_SIZES.max, Math.max(FONT_SIZES.min, Math.round(prefs.fontSize)))
  if (!['dark', 'light', 'system'].includes(prefs.theme)) prefs.theme = defaults.theme
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs[key] = value
  settings.prefs = $state.snapshot(prefs)
  saveSettings()
}

export function resetPrefs() {
  Object.assign(prefs, defaults)
  settings.prefs = $state.snapshot(prefs)
  saveSettings()
}
