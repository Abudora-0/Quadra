<script lang="ts">
  import { EditorView } from '@codemirror/view'
  import { onMount } from 'svelte'
  import { createState } from '../editor/setup'
  import type { DiagramType } from './catalog'
  import { isPlantUml, PLANTUML_TYPES } from './plantuml'

  /** `apply` draws the text, and throws when it is not valid yet */
  let {
    type,
    code,
    apply,
    onlanguage,
  }: { type: DiagramType; code: string; apply: (text: string) => void; onlanguage: (plant: boolean) => void } = $props()

  const plant = $derived(isPlantUml(code))

  function choose(next: boolean) {
    // What is still being typed is drawn first, so it is not lost
    if (timer) run()
    if (!error && next !== plant) onlanguage(next)
  }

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
  {#if PLANTUML_TYPES.includes(type)}
    <div class="languages" role="group" aria-label="Code language">
      <button aria-pressed={!plant} onclick={() => choose(false)}>Mermaid</button>
      <button aria-pressed={plant} onclick={() => choose(true)}>PlantUML</button>
    </div>
  {:else}
    <span class="label">Mermaid code</span>
  {/if}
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
  .languages {
    display: flex;
    gap: 2px;
    margin-left: -6px;
  }
  .languages button {
    height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 12px;
    color: var(--soft);
  }
  .languages button[aria-pressed='true'] {
    background: var(--raised);
    color: var(--text);
    font-weight: 600;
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
