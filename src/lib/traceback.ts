/** Turn a Python traceback into a line in the user's own file. */
export interface Problem {
  path: string
  line: number
  message: string
}

export function findProblem(stderr: string, files: string[]): Problem | null {
  const frames = [...stderr.matchAll(/^\s*File "(.+?)", line (\d+)/gm)]
  const message = stderr.trimEnd().split('\n').pop()?.trim() ?? ''

  // The last frame inside the project is closest to the mistake
  for (const [, file, line] of frames.reverse()) {
    const full = file.replaceAll('\\', '/').toLowerCase()
    if (full.includes('/packs/python/')) continue
    const matches = files.filter((path) => full === path.toLowerCase() || full.endsWith(`/${path.toLowerCase()}`))
    // Prefer the deepest match, so week-2/main.py wins over main.py
    const path = matches.sort((a, b) => b.length - a.length)[0]
    if (path) return { path, line: Number(line), message }
  }
  return null
}
