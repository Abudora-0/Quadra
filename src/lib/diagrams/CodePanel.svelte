<script lang="ts">
  import { EditorView } from '@codemirror/view'
  import { onMount } from 'svelte'
  import { createState } from '../editor/setup'

  /** `apply` draws the text, and throws when it is not valid yet */
  let { code, apply }: { code: string; apply: (text: string) => void } = $props()

  const APPLY_DELAY_MS = 500

  let host: HTMLDivElement
  let editor: EditorView | undefined
  let error = $state('')
  let timer: ReturnType<typeof setTimeout> | undefined
  let replacing = false

  function run() {
    clearTimeout(timer)
    timer = undefined
    try {
      apply(editor!.state.doc.toString())
      error = ''
    } catch (problem) {
      // The parser's message goes on to list every token it could have taken
      const message = String((problem as Error).message ?? problem)
      error = message.split('\n').filter(Boolean).slice(0, 3).join('\n').slice(0, 240)
    }
  }

  onMount(() => {
    editor = new EditorView({
      parent: host,
      state: createState('diagram.mmd', code, (_, changed) => {
        if (!changed || replacing) return
        clearTimeout(timer)
        timer = setTimeout(run, APPLY_DELAY_MS)
      }),
    })
    editor.focus()
    return () => {
      if (timer) run()
      editor!.destroy()
    }
  })

  // Show changes made on the canvas, unless the text is being typed
  $effect(() => {
    const next = code
    if (!editor || timer || next === editor.state.doc.toString()) return
    replacing = true
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: next } })
    replacing = false
    error = ''
  })
</script>

<div class="head">
  <span class="label">Mermaid code</span>
  <span>Updates as you type</span>
</div>
<!-- Leaving the editor draws what was typed at once -->
<div class="editor" bind:this={host} onfocusout={() => timer && run()}></div>
{#if error}
  <pre class="error" role="alert">{error}</pre>
{/if}

<style>
  .head {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    color: var(--muted);
  }
  .editor {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .error {
    flex: none;
    max-height: 110px;
    overflow: auto;
    margin: 0;
    padding: 10px 16px;
    border-top: 1px solid var(--border);
    font: 11px/17px var(--mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--danger);
    user-select: text;
  }
</style>
