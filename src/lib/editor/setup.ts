/** CodeMirror configuration. Colours come from CSS variables, so themes retint the editor. */
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeAnyWord,
  completionKeymap,
} from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { java } from '@codemirror/lang-java'
import { javascript } from '@codemirror/lang-javascript'
import { php } from '@codemirror/lang-php'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import {
  bracketMatching,
  ensureSyntaxTree,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  StreamLanguage,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { EditorState, type Extension } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { highlightTree, tagHighlighter, tags as t } from '@lezer/highlight'
import { snippets } from './snippets'

const words = EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }])

function language(path: string): Extension[] {
  switch (path.split('.').pop()?.toLowerCase()) {
    case 'py':
      return [python()]
    case 'c':
    case 'h':
      return [cpp(), snippets('c'), words]
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
      return [cpp(), snippets('cpp'), words]
    case 'cs':
      return [StreamLanguage.define(csharp), snippets('cs'), words]
    case 'java':
      return [java(), snippets('java'), words]
    case 'js':
    case 'mjs':
    case 'cjs':
      return [javascript()]
    case 'ts':
      return [javascript({ typescript: true })]
    case 'php':
      return [php(), snippets('php'), words]
    case 'html':
    case 'htm':
      return [html()]
    case 'css':
      return [css()]
    case 'sql':
      return [sql()]
    // MongoDB shell scripts are JavaScript
    case 'mongodb':
      return [javascript(), words]
    default:
      return [words]
  }
}

/** Which parts of code get which --syn colour */
const syntax = {
  keyword: [t.keyword, t.operatorKeyword, t.modifier, t.tagName],
  type: [t.typeName, t.className, t.namespace, t.attributeName, t.standard(t.variableName)],
  function: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.function(t.variableName))],
  string: [t.string, t.special(t.string), t.attributeValue],
  number: [t.number, t.bool, t.null, t.atom],
  comment: [t.comment, t.meta],
}

export type Syntax = keyof typeof syntax

const highlight = HighlightStyle.define(
  Object.entries(syntax).map(([name, tag]) => ({ tag, color: `var(--syn-${name})` })),
)
const names = tagHighlighter(Object.entries(syntax).map(([name, tag]) => ({ tag, class: name })))

export interface Span {
  text: string
  syntax?: Syntax
}

/** A file as lines of coloured pieces, coloured as the editor does it */
export function colouredLines(path: string, text: string): Span[][] {
  const state = EditorState.create({ doc: text, extensions: language(path) })
  const tree = ensureSyntaxTree(state, state.doc.length, 1000) ?? syntaxTree(state)
  const lines: Span[][] = [[]]
  let done = 0
  const add = (to: number, kind?: Syntax) => {
    if (to <= done) return
    state
      .sliceDoc(done, to)
      .split('\n')
      .forEach((part, i) => {
        if (i) lines.push([])
        if (part) lines.at(-1)!.push({ text: part, syntax: kind })
      })
    done = to
  }
  highlightTree(tree, names, (from, to, classes) => {
    add(from)
    add(to, classes.split(' ')[0] as Syntax)
  })
  add(state.doc.length)
  return lines
}

const theme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--editor)', color: 'var(--text)', fontSize: '14px' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '24px' },
    '.cm-content': { padding: '14px 0', caretColor: 'var(--accent)' },
    '.cm-line': { padding: '0 12px' },
    '.cm-gutters': { backgroundColor: 'var(--editor)', color: 'var(--syn-comment)', border: 'none' },
    '.cm-lineNumbers .cm-gutterElement': { minWidth: '52px', padding: '0 12px 0 0' },
    '.cm-activeLine, .cm-activeLineGutter': {
      backgroundColor: 'color-mix(in srgb, var(--raised) 60%, transparent)',
    },
    '.cm-cursor': { borderLeft: '2px solid var(--accent)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: 'color-mix(in srgb, var(--accent) 24%, transparent)',
    },
    '.cm-selectionMatch': { backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)' },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
      backgroundColor: 'transparent',
      outline: '1px solid var(--border-strong)',
    },

    '.cm-tooltip': {
      backgroundColor: 'var(--panel)',
      border: '1px solid var(--border-strong)',
      borderRadius: '9px',
      overflow: 'hidden',
      boxShadow: '0 8px 24px #0006',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--mono)', fontSize: '13px' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: 'var(--raised)',
      color: 'var(--text)',
    },
    '.cm-completionIcon': { display: 'none' },
    '.cm-completionDetail': { marginLeft: '12px', fontStyle: 'normal', color: 'var(--muted)' },
    '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--accent)' },

    // The find bar, without any browser default controls
    '.cm-panels': { backgroundColor: 'var(--panel)', color: 'var(--text)' },
    '.cm-panels-top': { borderBottom: '1px solid var(--border)' },
    '.cm-panel.cm-search': { padding: '8px 12px', fontFamily: 'var(--ui)', fontSize: '12px' },
    '.cm-panel.cm-search label': { display: 'inline-flex', alignItems: 'center', gap: '4px' },
    '.cm-textfield': {
      height: '28px',
      padding: '0 8px',
      borderRadius: '7px',
      border: '1px solid var(--border-strong)',
      backgroundColor: 'var(--bg)',
      fontSize: '13px',
    },
    '.cm-button': {
      height: '28px',
      borderRadius: '7px',
      border: '1px solid var(--border-strong)',
      backgroundImage: 'none',
      backgroundColor: 'transparent',
      fontSize: '12px',
    },
    '.cm-panel.cm-search input[type=checkbox]': {
      appearance: 'none',
      width: '14px',
      height: '14px',
      margin: '0',
      borderRadius: '4px',
      border: '1px solid var(--border-strong)',
      backgroundColor: 'var(--bg)',
    },
    '.cm-panel.cm-search input[type=checkbox]:checked': {
      backgroundColor: 'var(--accent)',
      boxShadow: 'inset 0 0 0 3px var(--bg)',
    },
    '.cm-panel.cm-search [name=close]': { color: 'var(--muted)', fontSize: '18px' },
    '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--syn-number) 25%, transparent)' },
  },
  { dark: true },
)

/** Spaces per indent in this kind of file */
export const tabSize = (path: string) => (/\.(js|mjs|cjs|ts|html|htm|css)$/i.test(path) ? 2 : 4)

export function createState(
  path: string,
  text: string,
  onUpdate: (state: EditorState, changed: boolean) => void,
): EditorState {
  const spaces = tabSize(path)
  return EditorState.create({
    doc: text,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      search({ top: true }),
      // Sentence case labels, like other Windows apps
      EditorState.phrases.of({
        next: 'Next',
        previous: 'Previous',
        all: 'Select all',
        'match case': 'Match case',
        regexp: 'Regex',
        'by word': 'Whole word',
        replace: 'Replace',
        'replace all': 'Replace all',
        close: 'Close',
      }),
      indentUnit.of(' '.repeat(spaces)),
      EditorState.tabSize.of(spaces),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      language(path),
      syntaxHighlighting(highlight),
      theme,
      EditorView.contentAttributes.of({
        'aria-label': `Code in ${path}`,
        'aria-description': 'Tab indents. Press Escape, then Tab, to leave the editor.',
        spellcheck: 'false',
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged || update.selectionSet) onUpdate(update.state, update.docChanged)
      }),
    ],
  })
}
