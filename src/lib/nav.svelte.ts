import { languages, toolThemes, type Palette } from './theme/themes'

export type Screen = 'home' | 'code' | 'data' | 'diagrams' | 'preview' | 'git' | 'packs'

/** Order matches the rail and the Ctrl+1 to Ctrl+6 shortcuts. */
export const tools: { screen: Screen; label: string; icon: string }[] = [
  { screen: 'code', label: 'Code', icon: 'code' },
  { screen: 'data', label: 'Databases', icon: 'database' },
  { screen: 'diagrams', label: 'Diagrams', icon: 'diagram' },
  { screen: 'preview', label: 'Live preview', icon: 'window' },
  { screen: 'git', label: 'Git', icon: 'branch' },
  { screen: 'packs', label: 'Packs', icon: 'box' },
]

const LANGUAGE_KEY = 'quadra.language'

function savedLanguage() {
  const name = localStorage.getItem(LANGUAGE_KEY)
  return languages.find((l) => l.name === name) ?? languages[0]
}

export const app = $state({
  screen: 'home' as Screen,
  language: savedLanguage(),
})

export function go(screen: Screen) {
  app.screen = screen
}

export function setLanguage(name: string) {
  app.language = languages.find((l) => l.name === name) ?? app.language
  localStorage.setItem(LANGUAGE_KEY, app.language.name)
}

export function currentPalette(): Palette {
  switch (app.screen) {
    case 'code':
      return app.language.theme
    case 'data':
      return toolThemes.data
    case 'diagrams':
      return toolThemes.diagrams
    case 'preview':
      return toolThemes.preview
    case 'git':
      return toolThemes.git
    default:
      return toolThemes.home
  }
}
