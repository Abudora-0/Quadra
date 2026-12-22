/** Find "file:line" mentions in program output, so a click can open that line. */
import type { TreeNode } from '../api'

export interface Piece {
  text: string
  /** The project file this piece points to, when it is a link */
  path?: string
  line?: number
}

const EXTENSIONS = 'py|js|mjs|cjs|ts|c|h|cpp|cc|cxx|hpp|cs|java|php|html|htm|css|ejs|sql'

// main.c:3:5   Main.java:3   x.js:12:7   grades.ts(3,5)   File "x.py", line 3   in x.php on line 3
// A name is only looked for where one can start. Trying from every letter froze the window on a long line.
const reference = new RegExp(
  `(?<![\\w.\\\\/:~-])(?<file>[\\w.\\\\/:~-]*[\\w-]\\.(?:${EXTENSIONS}))(?:"?, line (?<a>\\d+)|:(?<b>\\d+)(?::\\d+)?|\\((?<c>\\d+),\\d+\\)| on line (?<d>\\d+))`,
  'gi',
)

export function projectFiles(nodes: TreeNode[]): string[] {
  return nodes.flatMap((node) => (node.dir ? projectFiles(node.children) : [node.path]))
}

const slashes = (path: string) => path.replaceAll('\\', '/').replace(/^file:\/\/\//, '').toLowerCase()

/** The project file that a path in the output means, if there is one. The deepest match wins. */
export function ownFile(file: string, files: string[]): string | undefined {
  const full = slashes(file).replace(/^\.\//, '')
  return files
    .filter((path) => full === path.toLowerCase() || full.endsWith(`/${path.toLowerCase()}`))
    .sort((a, b) => b.length - a.length)[0]
}

/** The text split into plain pieces and links. Library code and other files stay plain. */
export function linkify(text: string, files: string[]): Piece[] {
  const pieces: Piece[] = []
  let done = 0
  for (const match of text.matchAll(reference)) {
    const path = ownFile(match.groups!.file, files)
    if (!path) continue
    const line = Number(match.groups!.a ?? match.groups!.b ?? match.groups!.c ?? match.groups!.d)
    if (match.index > done) pieces.push({ text: text.slice(done, match.index) })
    pieces.push({ text: match[0], path, line })
    done = match.index + match[0].length
  }
  if (done < text.length) pieces.push({ text: text.slice(done) })
  return pieces
}
