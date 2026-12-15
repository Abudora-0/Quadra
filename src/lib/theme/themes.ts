/** Matte black surfaces everywhere. Only the accent changes between tools and languages. */
export interface Palette {
  bg: string
  editor: string
  panel: string
  raised: string
  border: string
  borderStrong: string
  accent: string
}

const palette = (accent: string): Palette => ({
  bg: '#181818',
  editor: '#1C1C1C',
  panel: '#212121',
  raised: '#2C2C2C',
  border: '#343434',
  borderStrong: '#4A4A4A',
  accent,
})

export const toolThemes = {
  home: palette('#60CDFF'),
  data: palette('#A78BFA'),
  diagrams: palette('#F5B93A'),
  preview: palette('#FF8F66'),
  git: palette('#F28CB1'),
}

export interface Language {
  name: string
  dot: string
  /** File extensions that switch to this language */
  extensions: string[]
  file: string
  command: string
  /** Pack ids Run needs, none if it cannot run yet */
  packs: string[]
  theme: Palette
}

export const languages: Language[] = [
  {
    name: 'Python', extensions: ['py'], dot: '#5FD07A', file: 'grades.py', command: 'python grades.py', packs: ['python'],
    theme: palette('#7BE08A'),
  },
  {
    name: 'C', extensions: ['c', 'h'], dot: '#6EB1FF', file: 'grades.c', command: 'gcc grades.c -o grades && grades', packs: ['gcc'],
    theme: palette('#6EB1FF'),
  },
  {
    name: 'C++', extensions: ['cpp', 'cc', 'cxx', 'hpp'], dot: '#5C7DF0', file: 'grades.cpp', command: 'g++ grades.cpp -o grades && grades', packs: ['gcc'],
    theme: palette('#6C8CFF'),
  },
  {
    name: 'C#', extensions: ['cs'], dot: '#A478E0', file: 'Grades.cs', command: 'dotnet run Grades.cs', packs: ['dotnet'],
    theme: palette('#B48CFF'),
  },
  {
    name: 'Java', extensions: ['java'], dot: '#E5765C', file: 'Grades.java', command: 'javac Grades.java && java Grades', packs: ['jdk'],
    theme: palette('#FF7A6B'),
  },
  {
    name: 'JavaScript', extensions: ['js', 'mjs', 'cjs'], dot: '#F0D34A', file: 'grades.js', command: 'node grades.js', packs: ['node'],
    theme: palette('#F5D547'),
  },
  {
    name: 'TypeScript', extensions: ['ts'], dot: '#4F8FDB', file: 'grades.ts', command: 'tsc grades.ts && node grades.js', packs: ['node', 'typescript'],
    theme: palette('#35B6F2'),
  },
  {
    name: 'PHP', extensions: ['php'], dot: '#8A91D6', file: 'grades.php', command: 'php grades.php', packs: ['php'],
    theme: palette('#8E96FF'),
  },
  {
    name: 'HTML', extensions: ['html', 'htm', 'ejs', 'css'], dot: '#E8754A', file: 'index.html', command: 'open in Live preview', packs: [],
    theme: palette('#FF8A5C'),
  },
]

export function languageFor(path: string) {
  const extension = path.split('.').pop()?.toLowerCase() ?? ''
  return languages.find((language) => language.extensions.includes(extension))
}

export function applyPalette(p: Palette) {
  const style = document.documentElement.style
  style.setProperty('--bg', p.bg)
  style.setProperty('--editor', p.editor)
  style.setProperty('--panel', p.panel)
  style.setProperty('--raised', p.raised)
  style.setProperty('--border', p.border)
  style.setProperty('--border-strong', p.borderStrong)
  style.setProperty('--accent', p.accent)
}
