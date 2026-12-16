/** CodeMirror configuration. Colours come from CSS variables, so themes retint the editor. */
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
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
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  StreamLanguage,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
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
import { extensionSnippets, cHelp, cppHelp, csharpHelp, javaHelp, javascriptHelp, mongoHelp, phpHelp, pythonHelp, sqlHelp, words } from './complete'
import { breakpoints, canDebug } from './breakpoints'
import { prefs } from '../prefs.svelte'
import { tidy } from './format'
import { canLint, lintExtension } from './lint'
import { streamLanguage } from './modes'
import { snippets } from './snippets'

/** Switches that change while a file is open, so they live in compartments */
export const wrapping = new Compartment()
export const linting = new Compartment()

export const wrapExtension = () => (prefs.wrap ? EditorView.lineWrapping : [])
export const lintFor = (path: string) => (prefs.lint && canLint(path) ? lintExtension : [])

function language(path: string): Extension[] {
  switch (path.split('.').pop()?.toLowerCase()) {
    case 'py':
      return [python(), pythonHelp]
    case 'c':
    case 'h':
      return [cpp(), snippets('c'), cHelp]
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
      return [cpp(), snippets('cpp'), cppHelp]
    case 'cs':
      return [StreamLanguage.define(csharp), snippets('cs'), csharpHelp]
    case 'java':
      return [java(), snippets('java'), javaHelp]
    case 'js':
    case 'mjs':
    case 'cjs':
      return [javascript(), javascriptHelp(), words]
    case 'ts':
      return [javascript({ typescript: true }), javascriptHelp(), words]
    case 'php':
      return [php(), snippets('php'), phpHelp]
    case 'html':
    case 'htm':
    case 'ejs':
      return [html(), javascriptHelp()]
    case 'css':
      return [css()]
    case 'sql':
      return [sql(), sqlHelp, words]
    // MongoDB shell scripts are JavaScript
    case 'mongodb':
      return [javascript(), javascriptHelp(), mongoHelp, words]
    default: {
      const other = streamLanguage(path)
      return other ? [other, words] : [words]
    }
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
    '&': { height: '100%', backgroundColor: 'var(--editor)', color: 'var(--text)', fontSize: 'var(--editor-size, 14px)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: 'calc(var(--editor-size, 14px) * 1.72)' },
    '.cm-content': { padding: '14px 0', caretColor: 'var(--accent)' },
    '.cm-line': { padding: '0 12px' },
    '.cm-gutters': { backgroundColor: 'var(--editor)', color: 'var(--syn-comment)', border: 'none' },
    '.cm-lineNumbers .cm-gutterElement': { minWidth: '52px', padding: '0 12px 0 0' },
    '.cm-activeLine, .cm-activeLineGutter': {
      backgroundColor: 'color-mix(in srgb, var(--raised) 60%, transparent)',
    },
    '.cm-cursor': { borderLeft: '2px solid var(--accent)' },
    '.cm-foldGutter': { width: '18px' },
    '.cm-foldGutter .cm-gutterElement': { display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'var(--muted)' },
    '.cm-foldGutter .fold': { display: 'grid', opacity: '0', transition: 'opacity 0.1s' },
    '.cm-gutters:hover .cm-foldGutter .fold, .cm-foldGutter .fold.closed': { opacity: '1' },
    '.cm-foldGutter .fold svg': { width: '14px', height: '14px', fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round' },
    '.cm-foldPlaceholder': {
      margin: '0 4px',
      padding: '0 8px',
      borderRadius: '6px',
      border: '1px solid var(--border-strong)',
      backgroundColor: 'var(--raised)',
      color: 'var(--muted)',
    },
    '.cm-lintRange-error': {
      backgroundImage: 'none',
      textDecoration: 'underline wavy var(--danger)',
      textUnderlineOffset: '4px',
    },
    '.cm-tooltip-lint': { padding: '2px 0' },
    '.cm-diagnostic': { padding: '6px 12px', fontFamily: 'var(--ui)', fontSize: '13px', borderLeft: 'none' },
    '.cm-diagnostic-error': { color: 'var(--danger)' },
    '.cm-breakpoints': { minWidth: '20px', cursor: 'pointer' },
    '.cm-breakpoints .cm-gutterElement': { display: 'grid', placeItems: 'center', paddingLeft: '6px' },
    '.cm-breakpoints .cm-gutterElement:hover:empty::after': {
      content: '""',
      width: '9px',
      height: '9px',
      borderRadius: '50%',
      backgroundColor: 'color-mix(in srgb, var(--danger) 45%, transparent)',
    },
    '.cm-breakpoint': { width: '11px', height: '11px', borderRadius: '50%', backgroundColor: 'var(--danger)' },
    '.cm-line.cm-stopped': { backgroundColor: 'color-mix(in srgb, #f5b93a 24%, transparent)' },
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
export const tabSize = (path: string) => (/\.(js|mjs|cjs|ts|html|htm|ejs|css)$/i.test(path) ? 2 : 4)

export function createState(
  path: string,
  text: string,
  onUpdate: (state: EditorState, changed: boolean) => void,
  stops: number[] = [],
  onSave?: () => void,
): EditorState {
  const spaces = tabSize(path)
  return EditorState.create({
    doc: text,
    extensions: [
      // Left of the line numbers, where other editors have it
      canDebug(path) ? breakpoints(stops) : [],
      lineNumbers(),
      foldGutter({
        markerDOM(open) {
          const mark = document.createElement('span')
          mark.className = open ? 'fold open' : 'fold closed'
          mark.title = open ? 'Fold' : 'Unfold'
          mark.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'}"/></svg>`
          return mark
        },
      }),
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
      wrapping.of(wrapExtension()),
      linting.of(lintFor(path)),
      keymap.of([
        {
          key: 'Mod-s',
          run(view) {
            if (!onSave) return false
            if (prefs.formatOnSave) tidy(view, path)
            onSave()
            return true
          },
        },
        { key: 'Shift-Alt-f', run: (view) => (tidy(view, path), true) },
        ...foldKeymap,
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      language(path),
      extensionSnippets(path.split('.').pop()!.toLowerCase()),
      syntaxHighlighting(highlight),
      theme,
      EditorView.contentAttributes.of({
        'aria-label': `Code in ${path}`,
        'aria-description': 'Tab indents. Press Escape, then Tab, to leave the editor.',
        spellcheck: 'false',
      }),
      EditorView.updateListener.of((update) => {
        // Every transaction, so the kept state never falls behind the one on screen
        if (update.transactions.length) onUpdate(update.state, update.docChanged)
      }),
    ],
  })
}
