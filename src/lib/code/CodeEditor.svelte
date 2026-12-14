<script lang="ts">
  import { EditorView } from '@codemirror/view'
  import { onMount, untrack } from 'svelte'
  import { getDoc, project, showCursor, type Doc } from '../project.svelte'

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
    // Jumping to a line decides the scroll position itself
    if (untrack(() => project.jumpTo) === null) {
      requestAnimationFrame(() => {
        if (view) view.scrollDOM.scrollTop = doc.scroll
      })
    }
    view.focus()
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
