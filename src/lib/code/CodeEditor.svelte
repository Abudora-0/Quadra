<script lang="ts">
  import { EditorView } from '@codemirror/view'
  import { onMount, untrack } from 'svelte'
  import { setStopped } from '../editor/breakpoints'
  import { applyPrefsToTabs, editorPrefEffects, getDoc, project, showCursor, type Doc } from '../project.svelte'
  import { prefs } from '../prefs.svelte'
  import { run } from '../run.svelte'

  let host: HTMLDivElement
  let view = $state.raw<EditorView>()
  let shown: Doc | undefined

  onMount(() => {
    const editor = new EditorView({ parent: host })
    view = editor
    return () => {
      if (shown) shown.scroll = editor.scrollDOM.scrollTop
      editor.destroy()
    }
  })

  // Show the active document, keeping each file's own undo history and scroll
  $effect(() => {
    project.version
    const doc = project.active ? getDoc(project.active) : undefined
    if (!view || !doc || (doc === shown && view.state === doc.state)) return
    if (shown && shown !== doc) shown.scroll = view.scrollDOM.scrollTop
    shown = doc
    view.setState(doc.state)
    showCursor(doc.state)
    // Jumping to a line, or the debugger's stop, decides the scroll position itself
    if (untrack(() => project.jumpTo === null && run.paused?.frames[run.frame]?.file !== doc.path)) {
      requestAnimationFrame(() => {
        if (view) view.scrollDOM.scrollTop = doc.scroll
      })
    }
    view.focus()
  })

  // Settings that change while a file is open
  $effect(() => {
    prefs.wrap
    prefs.lint
    const path = project.active
    if (!view || !path) return
    const editor = view
    untrack(() => {
      editor.dispatch({ effects: editorPrefEffects(path) })
      applyPrefsToTabs()
    })
  })

  $effect(() => {
    prefs.fontSize
    view?.requestMeasure()
  })

  // Mark the line the debugger is on, in whichever file that is
  $effect(() => {
    const frame = run.paused?.frames[run.frame]
    const path = project.active
    project.version
    if (!view || !path) return
    const editor = view
    untrack(() => {
      const { doc } = editor.state
      const line = frame?.file === path && frame.line <= doc.lines ? frame.line : null
      const scroll = line ? [EditorView.scrollIntoView(doc.line(line).from, { y: 'center' })] : []
      editor.dispatch({ effects: [setStopped.of(line), ...scroll] })
    })
  })

  $effect(() => {
    const line = project.jumpTo
    if (!view || line === null) return
    project.jumpTo = null
    const at = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines))
    // In SQL a selection is what F5 runs, so only the cursor goes there
    const head = /\.(sql|mongodb)$/i.test(project.active ?? '') ? at.from : at.to
    view.dispatch({ selection: { anchor: at.from, head }, scrollIntoView: true })
    view.focus()
  })
</script>

<div bind:this={host}></div>

<style>
  div {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
</style>
