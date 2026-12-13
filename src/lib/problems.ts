/** Turn compiler errors and tracebacks into lines in the user's own files. */
export interface Problem {
  path: string
  line: number
  message: string
}

interface Spot {
  file: string
  line: number
  message: string
}

const MAX_PROBLEMS = 20

const each = (text: string, pattern: RegExp, message?: string): Spot[] =>
  [...text.matchAll(pattern)].map(({ groups }) => ({
    file: groups!.file,
    line: Number(groups!.line),
    message: (groups!.message ?? message ?? '').trim(),
  }))

/** One compiler error per line of output, in the order given. */
const compilerErrors: Record<string, RegExp> = {
  // main.c:3:5: error: message
  gcc: /^(?<file>(?:[A-Za-z]:)?[^:\n]+):(?<line>\d+):\d+: (?:fatal )?error: (?<message>.+)$/gm,
  // Main.java:3: error: message
  java: /^(?<file>(?:[A-Za-z]:)?[^:\n]+\.java):(?<line>\d+): error: (?<message>.+)$/gm,
  // C:\...\Grades.cs(3,5): error CS0103: message [C:\...]
  cs: /^\s*(?<file>[^(\n]+\.cs)\((?<line>\d+),\d+\): error \w+: (?<message>.+?)(?: \[[^\]\n]*\])?$/gm,
  // grades.ts(3,5): error TS2322: message
  ts: /^(?<file>[^(\n]+\.ts)\((?<line>\d+),\d+\): error TS\d+: (?<message>.+)$/gm,
}

/** The first line that names an error, such as "TypeError: ..." */
const firstError = (text: string) =>
  text.match(/^(?:Uncaught )?(?:[\w.]*(?:Error|Exception)\b.*)$/m)?.[0] ?? text.trim().split('\n')[0]

/** Where a crash happened, closest to the mistake first. */
const crashes: Record<string, (stderr: string) => Spot[]> = {
  py: (text) => {
    const message = text.trimEnd().split('\n').pop()
    return each(text, /^\s*File "(?<file>.+?)", line (?<line>\d+)/gm, message).reverse()
  },
  java: (text) => {
    const message = text.match(/^Exception in thread "[^"]*" (.+)$/m)?.[1]
    return each(text, /^\s*at [^(\n]+\((?<file>[^:)\n]+\.java):(?<line>\d+)\)/gm, message)
  },
  cs: (text) => {
    const message = text.match(/Unhandled exception\. (.+)/)?.[1]
    return each(text, /^\s*at .+ in (?<file>.+\.cs):line (?<line>\d+)/gm, message)
  },
  js: (text) => {
    const message = firstError(text.replace(/^[\s\S]*?\n\s*\n/, ''))
    const frames = each(text, /^\s*at (?:.+ \()?(?<file>(?:file:\/\/\/)?[A-Za-z]:[^:\n]+):(?<line>\d+):\d+\)?$/gm, message)
    // A syntax error has no frame in the file, only a heading with its position
    return [...frames, ...each(text, /^(?<file>[A-Za-z]:[^:\n]+):(?<line>\d+)$/gm, message)]
  },
  php: (text) =>
    each(text, /(?:error|Warning):\s+(?<message>.+?) in (?<file>[A-Za-z]:.+?)(?: on line |:)(?<line>\d+)/g),
}

const kinds: Record<string, string> = {
  py: 'py', c: 'gcc', cpp: 'gcc', cc: 'gcc', cxx: 'gcc', cs: 'cs', java: 'java',
  js: 'js', mjs: 'js', cjs: 'js', ts: 'ts', php: 'php',
}

interface Failure {
  /** The file that was run, relative to the project */
  script: string
  /** Everything a compiler printed, or what the program wrote to stderr */
  text: string
  compiling: boolean
  files: string[]
  /** Python's own folder, its frames are library code */
  library: string
}

const slashes = (path: string) => path.replaceAll('\\', '/').replace(/^file:\/\/\//, '').toLowerCase()

export function findProblems({ script, text, compiling, files, library }: Failure): Problem[] {
  const kind = kinds[script.split('.').pop()!.toLowerCase()]
  const pattern = compilerErrors[kind]
  let spots: Spot[] = []
  if (compiling) spots = pattern ? each(text, pattern) : []
  else spots = crashes[kind === 'ts' ? 'js' : kind]?.(text) ?? []

  const folder = script.split('/').slice(0, -1).join('/').toLowerCase()
  const home = library ? `${slashes(library)}/` : null

  /** The project file a path in the output means, if any. */
  function own(file: string) {
    const full = slashes(file).replace(/^\.\//, '')
    // MSYS2 keeps its library beside the bin folder, not inside it
    if ((home && full.startsWith(home)) || full.includes('/lib/python') || full.includes('/site-packages/')) return
    // Compilers name files relative to the folder they were run in
    const nearby = folder ? `${folder}/${full}` : full
    const exact = files.find((path) => path.toLowerCase() === nearby)
    if (exact) return exact
    // Prefer the deepest match, so week-2/main.py wins over main.py
    return files
      .filter((path) => full === path.toLowerCase() || full.endsWith(`/${path.toLowerCase()}`))
      .sort((a, b) => b.length - a.length)[0]
  }

  const problems: Problem[] = []
  for (const spot of spots) {
    const path = own(spot.file)
    if (path) problems.push({ path, line: spot.line, message: spot.message })
  }
  // A crash is one mistake, a compiler can report several
  return problems.slice(0, compiling ? MAX_PROBLEMS : 1)
}
