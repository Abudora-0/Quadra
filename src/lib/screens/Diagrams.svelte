<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { api } from '../api'
  import { database, engine, refreshSchema } from '../data.svelte'
  import {
    diagramChanged,
    diagramFiles,
    diagramFromDatabase,
    diagrams,
    flushDiagram,
    newDiagram,
    onCommit,
    renameDiagram,
    restoreDiagram,
    showDiagram,
    showType,
  } from '../diagrams.svelte'
  import { diagramTypes, type Align, type Canvas, type CanvasState } from '../diagrams/catalog'
  import CodePanel from '../diagrams/CodePanel.svelte'
  import ExportButton from '../diagrams/ExportButton.svelte'
  import Properties from '../diagrams/Properties.svelte'
  import ShapePanel from '../diagrams/ShapePanel.svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { resolvedTheme } from '../prefs.svelte'
  import { initProject, project } from '../project.svelte'
  import { menu, showMenu } from '../ui/contextMenu.svelte'
  import Icon from '../ui/Icon.svelte'

  let frame: HTMLIFrameElement
  let properties = $state<ReturnType<typeof Properties>>()
  // Plain references, the canvas is another document and must not be wrapped
  let canvas = $state.raw<Canvas | null>(null)
  let view = $state.raw<CanvasState | null>(null)
  let restored = $state(false)
  let mode = $state<'drag' | 'code'>('drag')
  let exporting = $state(false)

  /** The load the canvas is showing, so late changes never reach the wrong file */
  let shown = -1
  let asked = 0

  const info = $derived(diagramTypes.find((type) => type.id === diagrams.type)!)
  const coding = $derived((mode === 'code' || !!info.codeOnly) && info.mermaid)
  const selected = $derived(view?.selection.count ?? 0)
  const title = $derived(diagrams.path ?? `New ${info.name} diagram`)

  const counts = $derived.by(() => {
    if (!view) return ''
    const [shape, link] = diagrams.type === 'er' ? ['entity', 'relationship'] : ['shape', 'connector']
    const plural = (count: number, word: string) =>
      `${count} ${count === 1 ? word : word.replace(/y$/, 'ie') + 's'}`
    return `${plural(view.shapes, shape)} · ${plural(view.links, link)}`
  })

  onMount(() => {
    initProject().then(() => {
      restoreDiagram()
      restored = true
      // So the panel can offer the open database
      if (engine() === 'sqlite') refreshSchema()
    })
    return () => {
      flushDiagram()
      onCommit(() => {})
    }
  })

  async function connect() {
    const ready = (frame.contentWindow as Window & { quadra?: Canvas }).quadra
    if (!ready) {
      diagrams.error = 'The diagram editor could not start'
      return
    }
    await ready.ready
    ready.onState = (state) => (view = state)
    ready.onChange = () => {
      if (shown === diagrams.version) diagramChanged(ready.xml())
    }
    // App shortcuts typed on the canvas
    ready.onKey = (e) => window.dispatchEvent(new KeyboardEvent('keydown', e))
    ready.onPress = () => {
      // A half typed property belongs to what was selected before this press
      // (not the frame itself: that would end a label being typed on the canvas)
      const active = document.activeElement as HTMLElement | null
      if (active !== frame) active?.blur()
      menu.open = null
      exporting = false
    }
    ready.onMenu = contextMenu
    ready.onEdit = () => properties?.focusName()
    onCommit(() => ready.commit())
    canvas = ready
  }

  $effect(() => {
    diagrams.version
    if (canvas && restored) untrack(() => load(canvas!))
  })

  async function load(target: Canvas) {
    const request = ++asked
    const { path, type, version, build } = diagrams
    try {
      const text = path && !build ? (await api.readFile(project.root, path)).text : null
      if (request !== asked) return
      target.load(text, type)
      shown = version
      if (build) {
        diagrams.build = null
        target.build(build.boxes, build.links)
      }
    } catch (error) {
      if (request !== asked) return
      // Show an empty canvas, and never write over the file that could not be read
      target.load(null, type)
      diagrams.path = null
      shown = version
      diagrams.error = `Could not open ${path}: ${(error as Error).message ?? error}`
    }
  }

  function contextMenu({ x, y }: { x: number; y: number }) {
    const box = frame.getBoundingClientRect()
    const target = canvas!
    const items = []
    // Asked from the canvas, which has already selected what was clicked
    if (target.hasSelection()) {
      items.push(
        { label: 'Cut', hint: 'Ctrl+X', run: () => target.clipboard('cut') },
        { label: 'Copy', hint: 'Ctrl+C', run: () => target.clipboard('copy') },
        { label: 'Duplicate', hint: 'Ctrl+D', run: () => target.duplicate() },
        { label: 'Delete', hint: 'Del', run: () => target.remove() },
      )
    }
    items.push(
      { label: 'Paste', hint: 'Ctrl+V', run: () => target.clipboard('paste') },
      { label: 'Select all', hint: 'Ctrl+A', run: () => target.selectAll() },
      { label: 'Fit to window', hint: '', run: () => target.zoom('fit') },
    )
    menu.open = { x: box.left + x, y: box.top + y, items }
  }

  function fileMenu(event: MouseEvent) {
    showMenu(event, [
      ...diagramFiles().map((path) => ({
        label: path,
        hint: path === diagrams.path ? 'Open' : '',
        run: () => showDiagram(path),
      })),
      { label: `New ${info.name} diagram`, run: newDiagram },
      ...(diagrams.path ? [{ label: 'Rename', run: renameDiagram }] : []),
    ])
  }

  function alignMenu(event: MouseEvent) {
    const items: [string, Align][] = [
      ['Align left', 'left'],
      ['Align centre', 'center'],
      ['Align right', 'right'],
      ['Align top', 'top'],
      ['Align middle', 'middle'],
      ['Align bottom', 'bottom'],
      ['Space evenly across', 'across'],
      ['Space evenly down', 'down'],
    ]
    showMenu(
      event,
      items.map(([label, how]) => ({ label, run: () => canvas!.align(how) })),
    )
  }

  async function fromDatabase() {
    try {
      await diagramFromDatabase()
    } catch (error) {
      diagrams.error = String(error)
    }
  }

  function add(shape: string) {
    canvas?.add(shape)
    canvas?.focus()
  }

  // Keys pressed while a panel button has the focus
  function keys(e: KeyboardEvent) {
    const key = e.key.toLowerCase()
    if (e.ctrlKey && key === 's') {
      e.preventDefault()
      flushDiagram()
      return
    }
    const target = e.target as HTMLElement
    if (!canvas || e.defaultPrevented || target.closest?.('input, textarea, .cm-editor, dialog')) return
    if (key === 'delete') canvas.remove()
    else if (e.ctrlKey && key === 'z' && !e.shiftKey) canvas.undo()
    else if (e.ctrlKey && (key === 'y' || (key === 'z' && e.shiftKey))) canvas.redo()
    else return
    e.preventDefault()
  }

  // Read once: changing it would reload the frame and lose the drawing
  const frameTheme = resolvedTheme()
</script>

<svelte:window onkeydown={keys} />

<ToolFrame
  statusLeft={diagrams.error || (diagrams.path ? `${diagrams.path}, autosaved` : 'Saved once you add something')}
  statusCenter={counts}
>
  {#snippet center()}
    {#each diagramTypes as type (type.id)}
      <button class="chip" aria-pressed={type.id === diagrams.type} onclick={() => showType(type.id)}>{type.name}</button>
    {/each}
  {/snippet}

  {#snippet actions()}
    {#if !info.codeOnly}
    <div class="modes" role="group" aria-label="Editing mode">
      <button aria-pressed={!coding} onclick={() => (mode = 'drag')}>Drag</button>
      <button
        aria-pressed={coding}
        disabled={!info.mermaid}
        title={info.mermaid ? 'Edit as code' : `${info.name} diagrams have no code form`}
        onclick={() => (mode = 'code')}>Code</button>
    </div>
    {/if}
    <ExportButton {canvas} disabled={!view?.shapes} bind:open={exporting} />
  {/snippet}

  <aside class={coding ? 'code' : 'shapes'} aria-label={coding ? 'Code' : 'Shapes'}>
    {#if coding}
      {#if view && view.code !== null}
        {#key diagrams.version}
          <CodePanel
            type={diagrams.type}
            code={view.code}
            apply={(text) => canvas!.fromCode(text)}
            onlanguage={(plant) => canvas!.useLanguage(plant)}
          />
        {/key}
      {/if}
    {:else}
      <ShapePanel
        type={diagrams.type}
        connector={view?.selection.connector ?? ''}
        onadd={add}
        onconnect={(id) => canvas?.connect(id)}
        ondatabase={fromDatabase}
      />
    {/if}
  </aside>

  <main>
    <div class="toolbar">
      <button class="file" aria-haspopup="menu" title="Open another diagram" onclick={fileMenu}>
        <Icon name="file" size={15} />
        <span>{title}</span>
        <span class="chevron"><Icon name="chevron" size={11} /></span>
      </button>
      <span class="divider"></span>
      <button aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!view?.canUndo} onclick={() => canvas?.undo()}><Icon name="undo" size={17} /></button>
      <button aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!view?.canRedo} onclick={() => canvas?.redo()}><Icon name="redo" size={17} /></button>
      <span class="divider"></span>
      <button title="Align the selected shapes" aria-haspopup="menu" disabled={selected < 2} onclick={alignMenu}>Align</button>
      <button title="Dots and snapping" aria-pressed={view?.grid ?? true} onclick={() => canvas?.toggleGrid()}>Grid</button>

      <div class="zoom">
        <button aria-label="Zoom out" title="Zoom out" onclick={() => canvas?.zoom('out')}><Icon name="minus" size={15} /></button>
        <button class="level" title="Actual size" onclick={() => canvas?.zoom('actual')}>{view?.zoom ?? 100}%</button>
        <button aria-label="Zoom in" title="Zoom in" onclick={() => canvas?.zoom('in')}><Icon name="plus" size={15} /></button>
        <button aria-label="Fit to window" title="Fit to window" onclick={() => canvas?.zoom('fit')}><Icon name="fit" size={15} /></button>
      </div>
    </div>
    <iframe bind:this={frame} src="canvas.html?theme={frameTheme}" title="Diagram canvas" onload={connect}></iframe>
  </main>

  {#if !coding}
    <aside class="properties" aria-label="Properties">
      {#if canvas && view}
        <Properties bind:this={properties} {canvas} {view} type={diagrams.type} />
      {/if}
    </aside>
  {/if}
</ToolFrame>

<style>
  aside {
    flex: none;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--editor);
  }
  .shapes {
    width: 232px;
    padding: 14px;
    overflow-y: auto;
    border-right: 1px solid var(--border);
  }
  .code {
    width: 380px;
    border-right: 1px solid var(--border);
  }
  .properties {
    width: 264px;
    padding: 14px;
    overflow-y: auto;
    border-left: 1px solid var(--border);
  }
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--editor);
  }
  iframe {
    flex: 1;
    min-height: 0;
    width: 100%;
    border: 0;
  }
  .toolbar {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 10px;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
    white-space: nowrap;
  }
  .toolbar button {
    height: 30px;
    min-width: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 13px;
  }
  .toolbar button:hover:enabled {
    background: var(--panel);
  }
  .toolbar button[aria-pressed='true'] {
    background: var(--raised);
  }
  .toolbar .file {
    min-width: 0;
    flex: 0 1 auto;
    overflow: hidden;
    font-weight: 600;
  }
  .file span:first-of-type {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chevron {
    display: flex;
    transform: rotate(90deg);
    color: var(--muted);
  }
  .divider {
    width: 1px;
    height: 20px;
    flex: none;
    margin: 0 6px;
    background: var(--border);
  }
  .zoom {
    margin-left: auto;
    display: flex;
  }
  .toolbar .level {
    width: 52px;
    font-size: 12px;
    color: var(--soft);
  }
  .modes {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--bg);
  }
  .modes button {
    width: 62px;
    height: 28px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 13px;
  }
  .modes button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--bg);
    font-weight: 700;
  }
</style>
