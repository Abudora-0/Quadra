/** "Tidy the file": fix indents and stray spaces. It never reorders or rewrites code. */
import { indentRange } from '@codemirror/language'
import { ChangeSet, Text, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

// Languages where braces or tags say how deep a line is. In Python the indent IS the
// meaning, so it is left alone.
const REINDENT = /\.(js|mjs|cjs|ts|c|h|cpp|cc|cxx|hpp|cs|java|php|css|html?)$/i

/** Spaces at line ends go, runs of blank lines shrink to two, the file ends with one newline */
function whitespace(doc: Text): ChangeSet {
  const changes: { from: number; to: number; insert?: string }[] = []
  let blanks = 0
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n)
    const trimmed = line.text.replace(/[ \t]+$/, '')
    if (trimmed.length < line.text.length) changes.push({ from: line.from + trimmed.length, to: line.to })
    blanks = trimmed ? 0 : blanks + 1
    // The third blank line in a row, and later ones, are removed together with their break
    if (blanks > 2 && n < doc.lines) changes.push({ from: line.from, to: line.to + 1 })
  }
  const last = doc.line(doc.lines)
  if (doc.length) {
    const tail = doc.toString().match(/\n*$/)![0].length
    if (last.length === 0 && tail > 1) changes.push({ from: doc.length - tail + 1, to: doc.length })
    else if (last.length > 0) changes.push({ from: doc.length, to: doc.length, insert: '\n' })
  }
  // Overlapping edits (a trimmed blank line that is also removed) are merged by sorting and skipping
  changes.sort((a, b) => a.from - b.from || a.to - b.to)
  const clean: typeof changes = []
  for (const change of changes) {
    const before = clean.at(-1)
    if (before && change.from < before.to) before.to = Math.max(before.to, change.to)
    else clean.push(change)
  }
  return ChangeSet.of(clean, doc.length)
}

export function tidyChanges(state: EditorState, path: string): ChangeSet | null {
  if (/\.json$/i.test(path)) {
    try {
      const pretty = `${JSON.stringify(JSON.parse(state.doc.toString()), null, 2)}\n`
      return pretty === state.doc.toString() ? null : ChangeSet.of({ from: 0, to: state.doc.length, insert: pretty }, state.doc.length)
    } catch {
      return null
    }
  }
  let changes = ChangeSet.empty(state.doc.length)
  let doc = state.doc
  const text = state.doc.toString()
  // Inside <pre> and <textarea> the spaces are part of the page
  const risky = /\.html?$/i.test(path) && /<(pre|textarea)\b/i.test(text)
  if (REINDENT.test(path) && !risky) {
    changes = indentRange(state, 0, state.doc.length)
    doc = changes.apply(state.doc)
  }
  const tidied = changes.compose(whitespace(doc))
  return tidied.empty ? null : tidied
}

/** Dispatch the tidy-up. Returns false when there was nothing to change. */
export function tidy(view: EditorView, path: string): boolean {
  const changes = tidyChanges(view.state, path)
  if (!changes) return false
  view.dispatch({ changes })
  return true
}
