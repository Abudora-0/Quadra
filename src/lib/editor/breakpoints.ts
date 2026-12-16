/** The breakpoint gutter and the highlight on the line the debugger stopped at. */
import { RangeSet, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, gutter, GutterMarker, keymap, type DecorationSet } from '@codemirror/view'

export const canDebug = (path: string | null) => !!path && /\.(py|js|mjs|cjs|ts|c|cpp|cc|cxx)$/i.test(path)

const toggle = StateEffect.define<number>()
export const setStopped = StateEffect.define<number | null>()

class Dot extends GutterMarker {
  // So that pressing Enter at the start of the line takes the dot down with the code
  startSide = 1
  toDOM() {
    const dot = document.createElement('span')
    dot.className = 'cm-breakpoint'
    dot.title = 'Breakpoint'
    return dot
  }
}
const dot = new Dot()

/** Markers on these lines, which the file may no longer all have */
function marks(state: EditorState, lines: number[]) {
  const kept = [...new Set(lines)].filter((line) => line <= state.doc.lines).sort((a, b) => a - b)
  return RangeSet.of(kept.map((line) => dot.range(state.doc.line(line).from)))
}

function linesOf(state: EditorState, set: RangeSet<GutterMarker>) {
  const lines: number[] = []
  for (const cursor = set.iter(); cursor.value; cursor.next()) lines.push(state.doc.lineAt(cursor.from).number)
  return [...new Set(lines)]
}

const points = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, transaction) {
    const { state } = transaction
    // An edit can leave a dot in the middle of a line, put it back at the start
    if (transaction.docChanged) set = marks(state, linesOf(state, set.map(transaction.changes)))
    for (const effect of transaction.effects) {
      if (!effect.is(toggle)) continue
      const line = state.doc.lineAt(effect.value).number
      const lines = linesOf(state, set)
      set = marks(state, lines.includes(line) ? lines.filter((other) => other !== line) : [...lines, line])
    }
    return set
  },
})

const stopped = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(shown, transaction) {
    shown = shown.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(setStopped)) continue
      const { doc } = transaction.state
      shown =
        effect.value && effect.value <= doc.lines
          ? Decoration.set([Decoration.line({ class: 'cm-stopped' }).range(doc.line(effect.value).from)])
          : Decoration.none
    }
    return shown
  },
  provide: (field) => EditorView.decorations.from(field),
})

export const breakpointLines = (state: EditorState) => {
  const set = state.field(points, false)
  return set ? linesOf(state, set) : []
}

export function breakpoints(initial: number[]): Extension {
  return [
    points.init((state) => marks(state, initial)),
    stopped,
    gutter({
      class: 'cm-breakpoints',
      markers: (view) => view.state.field(points),
      initialSpacer: () => dot,
      domEventHandlers: {
        mousedown(view, line) {
          view.dispatch({ effects: toggle.of(line.from) })
          return true
        },
      },
    }),
    keymap.of([
      {
        key: 'F9',
        run(view) {
          view.dispatch({ effects: toggle.of(view.state.selection.main.head) })
          return true
        },
      },
    ]),
  ]
}
