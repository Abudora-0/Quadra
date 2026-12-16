/**
 * Red underlines for code that cannot be read. They come from the same parser that
 * colours the code, so there is nothing to install. Only languages whose parser was
 * checked against valid code are listed: Java and C++ would flag fine code such as
 * `new int[3][3]` or `vector<int> v{1, 2}`.
 */
import { ensureSyntaxTree } from '@codemirror/language'
import { linter, type Diagnostic } from '@codemirror/lint'
import type { Extension } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

const CHECKED = /\.(py|js|mjs|cjs|ts|c|h|php|html?|css)$/i
const MAX_MARKS = 8

export const canLint = (path: string) => CHECKED.test(path)

function mistakes(view: EditorView): Diagnostic[] {
  const { state } = view
  const tree = ensureSyntaxTree(state, state.doc.length, 100)
  if (!tree) return []
  const marks: Diagnostic[] = []
  let lastLine = 0
  tree.iterate({
    enter(node) {
      if (marks.length >= MAX_MARKS || !node.type.isError) return
      // One mistake often causes several, so show the first on each line
      const line = state.doc.lineAt(node.from).number
      if (line === lastLine) return
      lastLine = line
      const missing = node.from === node.to
      const to = Math.min(Math.max(node.to, node.from + 1), state.doc.length)
      marks.push({
        from: Math.min(node.from, to - 1),
        to,
        severity: 'error',
        message: missing ? 'Something is missing here, such as a closing bracket, a quote or a colon.' : 'This part does not look right.',
      })
    },
  })
  return marks
}

export const lintExtension: Extension = linter(mistakes, { delay: 600 })
