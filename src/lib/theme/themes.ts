/** The colours that change between tools and languages. Text and syntax colours never do. */
export interface Palette {
  bg: string
  editor: string
  panel: string
  raised: string
  border: string
  borderStrong: string
  accent: string
}

const palette = (
  bg: string,
  editor: string,
  panel: string,
  raised: string,
  border: string,
  borderStrong: string,
  accent: string,
): Palette => ({ bg, editor, panel, raised, border, borderStrong, accent })

const lagoon = palette('#0A1F21', '#0C2528', '#0F2A2D', '#14363A', '#1F4A4F', '#2B6A70', '#C8F25A')

export const toolThemes = {
  lagoon,
  data: palette('#081F26', '#0A2429', '#0A252D', '#123844', '#1B4A58', '#2A6A7E', '#5CC8E0'),
  diagrams: { ...lagoon, accent: '#9FE3D6' },
  preview: { ...lagoon, accent: '#E4EEE9' },
}

export interface Language {
  name: string
  dot: string
  /** File extensions that switch to this language */
  extensions: string[]
  file: string
  command: string
  pack: string
  theme: Palette
}

export const languages: Language[] = [
  {
    name: 'Python', extensions: ['py'], dot: '#5FD07A', file: 'grades.py', command: 'python grades.py', pack: 'Python 3.14 pack',
    theme: palette('#0A1F14', '#0C2519', '#0F2A1C', '#143624', '#1F4A31', '#2B6A46', '#7BE08A'),
  },
  {
    name: 'C', extensions: ['c', 'h'], dot: '#6EB1FF', file: 'grades.c', command: 'gcc grades.c -o grades && grades', pack: 'GCC (MinGW) pack',
    theme: palette('#0A1726', '#0C1C2E', '#0F2236', '#142E48', '#1F4468', '#2B5F8E', '#6EB1FF'),
  },
  {
    name: 'C++', extensions: ['cpp', 'cc', 'cxx', 'hpp'], dot: '#5C7DF0', file: 'grades.cpp', command: 'g++ grades.cpp -o grades && grades', pack: 'GCC (MinGW) pack',
    theme: palette('#080D24', '#0A112D', '#0D1536', '#131D48', '#1E2D6B', '#2D44A6', '#6C8CFF'),
  },
  {
    name: 'C#', extensions: ['cs'], dot: '#A478E0', file: 'Grades.cs', command: 'dotnet run Grades.cs', pack: '.NET 10 SDK pack',
    theme: palette('#150E26', '#1A1130', '#1D1438', '#271A4A', '#3A2670', '#5738A8', '#B48CFF'),
  },
  {
    name: 'Java', extensions: ['java'], dot: '#E5765C', file: 'Grades.java', command: 'javac Grades.java && java Grades', pack: 'JDK 21 pack',
    theme: palette('#1F0F12', '#251317', '#2A161B', '#381D23', '#5A2A33', '#8A3F4B', '#FF7A6B'),
  },
  {
    name: 'JavaScript', extensions: ['js', 'mjs', 'cjs'], dot: '#F0D34A', file: 'grades.js', command: 'node grades.js', pack: 'Node 26 pack',
    theme: palette('#1C1A08', '#221F0A', '#27240D', '#33300F', '#524C16', '#7E7522', '#F5D547'),
  },
  {
    name: 'TypeScript', extensions: ['ts'], dot: '#4F8FDB', file: 'grades.ts', command: 'tsc grades.ts && node grades.js', pack: 'Node 26 and TypeScript pack',
    theme: palette('#071A2A', '#0A2133', '#0C2740', '#123454', '#1B4C78', '#2A6FA8', '#35B6F2'),
  },
  {
    name: 'PHP', extensions: ['php'], dot: '#8A91D6', file: 'grades.php', command: 'php grades.php', pack: 'PHP 8.3 pack',
    theme: palette('#121228', '#161733', '#1A1B3D', '#242650', '#343775', '#4F54B0', '#8E96FF'),
  },
  {
    name: 'HTML', extensions: ['html', 'htm', 'css'], dot: '#E8754A', file: 'index.html', command: 'open in Live preview', pack: 'No pack needed',
    theme: palette('#1F110B', '#26150E', '#2C1A12', '#3A2418', '#5C3724', '#8A5236', '#FF8A5C'),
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
