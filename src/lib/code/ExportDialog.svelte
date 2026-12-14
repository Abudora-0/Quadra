<script lang="ts">
  import { save } from '@tauri-apps/plugin-dialog'
  import { onMount } from 'svelte'
  import { api } from '../api'
  import { colouredLines, tabSize } from '../editor/setup'
  import { drawSheet, loadFonts, onScreen, paper, sheetFile, type Content } from '../export/sheet'
  import { getDoc, project } from '../project.svelte'
  import { canRun, outputOf } from '../run.svelte'
  import { projectState, saveSettings, settings } from '../settings.svelte'
  import { languageFor, toolThemes } from '../theme/themes'
  import Icon from '../ui/Icon.svelte'
  import Toggle from '../ui/Toggle.svelte'

  let { path, onclose }: { path: string; onclose: () => void } = $props()

  // Read once: the dialog is modal, so neither can change while it is open
  // svelte-ignore state_referenced_locally
  const file = path
  const name = file.split('/').pop()!
  const code = colouredLines(file, getDoc(file)!.state.doc.toString())
  while (code.length > 1 && !code.at(-1)!.length) code.pop()
  const output = outputOf(file)
  const theme = languageFor(file)?.theme ?? toolThemes.lagoon

  settings.sheet ??= { format: 'png', dark: false, output: true, numbers: true, header: true }
  settings.student ??= { course: '', name: '', regNo: '' }
  const options = settings.sheet
  const student = settings.student
  const remembered = projectState(project.root)
  remembered.titles ??= {}
  const titles = remembered.titles

  $effect(() => {
    $state.snapshot([options, student, titles])
    saveSettings()
  })

  const content = $derived<Content>({
    course: options.header ? student.course.trim() : '',
    name: options.header ? student.name.trim() : '',
    regNo: options.header ? student.regNo.trim() : '',
    title: (titles[file] ?? '').trim(),
    file: name,
    code,
    output: options.output && output.length ? output : null,
    numbers: options.numbers,
    tab: tabSize(file),
  })
  const colors = $derived(options.dark ? onScreen(theme) : paper)
  let ready = $state(false)
  const sheets = $derived(ready ? drawSheet(content, colors, options.format === 'pdf') : [])

  let dialog = $state<HTMLDialogElement>()
  let message = $state('')
  let failed = $state(false)
  let busy = $state(false)

  onMount(() => {
    dialog!.showModal()
    loadFonts().then(() => (ready = true))
  })

  async function attempt(work: () => Promise<string>) {
    busy = true
    message = ''
    try {
      message = await work()
      failed = false
    } catch (problem) {
      message = String((problem as Error).message ?? problem)
      failed = true
    }
    busy = false
  }

  const saveFile = () =>
    attempt(async () => {
      const format = options.format
      const target = await save({
        defaultPath: `${name.replace(/\.[^.]*$/, '')}.${format}`,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      })
      if (!target) return ''
      await api.saveExport(target, await sheetFile(content, colors, format))
      return `Saved to ${target}`
    })

  const copy = () =>
    attempt(async () => {
      // The clipboard takes the promise, so the click still counts while the picture is made
      const picture = sheetFile(content, colors, 'png').then((bytes) => new Blob([bytes], { type: 'image/png' }))
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
      return 'Copied. Paste it into your document.'
    })

  const formats = ['png', 'pdf', 'svg'] as const
</script>

<dialog bind:this={dialog} aria-label="Export as image" {onclose}>
  <header>
    <div>
      <h2>Export as image</h2>
      <p>Code and output together, ready for your assignment</p>
    </div>
    <button class="shut" aria-label="Close" onclick={() => dialog?.close()}><Icon name="close" size={16} /></button>
  </header>

  <div class="body">
    <div class="stage" role="img" aria-label="Preview of the exported sheet">
      {#each sheets as sheet}
        <!-- Built by sheet.ts, which escapes all of the text -->
        <div class="sheet">{@html sheet.text}</div>
      {/each}
    </div>

    <div class="side">
      <div class="options">
        <div>
          <div class="caption">Format</div>
          <div class="formats" role="group" aria-label="Format">
            {#each formats as format}
              <button aria-pressed={options.format === format} onclick={() => (options.format = format)}>
                {format.toUpperCase()}
              </button>
            {/each}
          </div>
        </div>

        <div>
          <div class="caption">Look</div>
          <div class="looks" role="group" aria-label="Look">
            <button aria-pressed={options.dark} onclick={() => (options.dark = true)}>
              <span style:background={theme.raised}></span>Dark
            </button>
            <button aria-pressed={!options.dark} onclick={() => (options.dark = false)}>
              <span style:background={paper.box}></span>Light for print
            </button>
          </div>
        </div>

        <div class="switches">
          <div>
            <span>
              Show output
              {#if !output.length}<small>{canRun(file) ? 'Run the file first' : 'This file has no output'}</small>{/if}
            </span>
            <Toggle
              label="Show output"
              on={options.output && !!output.length}
              disabled={!output.length}
              onchange={(on) => (options.output = on)}
            />
          </div>
          <div>
            <span>Line numbers</span>
            <Toggle label="Line numbers" on={options.numbers} onchange={(on) => (options.numbers = on)} />
          </div>
          <div>
            <span>Name and reg no header</span>
            <Toggle label="Name and reg no header" on={options.header} onchange={(on) => (options.header = on)} />
          </div>
        </div>

        {#if options.header}
          <label>
            Course
            <input bind:value={student.course} placeholder="For example, Programming Lab" autocomplete="off" />
          </label>
          <div class="pair">
            <label>
              Name
              <input bind:value={student.name} placeholder="Your name" autocomplete="off" />
            </label>
            <label>
              Reg no
              <input bind:value={student.regNo} placeholder="2025-XX-000" autocomplete="off" />
            </label>
          </div>
        {/if}
        <label>
          Task title
          <input
            value={titles[file] ?? ''}
            oninput={(e) => (titles[file] = e.currentTarget.value)}
            placeholder="For example, Task 3: Average marks"
            autocomplete="off"
          />
        </label>
      </div>

      <div class="actions">
        <button class="btn primary" disabled={busy || !ready} onclick={saveFile}>
          Save as {options.format.toUpperCase()}
        </button>
        <button class="btn" disabled={busy || !ready} onclick={copy}>Copy to clipboard</button>
        {#if message}<p class:failed role="status">{message}</p>{/if}
      </div>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(1000px, 100vw - 48px);
    height: min(712px, 100vh - 32px);
    max-width: none;
    max-height: none;
    padding: 0;
    overflow: hidden;
    border-radius: 24px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 24px 64px #0009;
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
  }
  dialog::backdrop {
    background: #000a;
  }
  header {
    height: 64px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 24px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 20px;
    line-height: 24px;
  }
  header p {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .shut {
    width: 36px;
    height: 36px;
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 10px;
    border: 1px solid var(--border-strong);
    background: transparent;
  }
  .shut:hover {
    background: var(--raised);
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .stage {
    flex: 1;
    min-width: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    /* Centred while it fits, from the top once it has to scroll */
    justify-content: safe center;
    align-items: center;
    gap: 16px;
    padding: 20px;
    background: var(--bg);
  }
  .sheet {
    width: 100%;
    max-width: 560px;
    flex: none;
    overflow: hidden;
    border-radius: 6px;
    box-shadow: 0 8px 28px #0006;
  }
  .sheet :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }
  .side {
    width: 340px;
    flex: none;
    display: flex;
    flex-direction: column;
    border-left: 1px solid var(--border);
  }
  .options {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 22px 8px;
  }
  .options > * {
    flex: none;
  }
  .caption,
  label {
    display: block;
    font-size: 12px;
    color: var(--muted);
  }
  .caption {
    margin-bottom: 8px;
  }
  .formats {
    height: 36px;
    display: flex;
    overflow: hidden;
    border-radius: 10px;
    border: 1px solid var(--border-strong);
  }
  .formats button {
    flex: 1;
    border: 0;
    background: transparent;
    font-size: 13px;
  }
  .formats button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--bg);
    font-weight: 700;
  }
  .formats button:focus-visible {
    outline-offset: -4px;
    outline-color: var(--text);
  }
  .looks {
    display: flex;
    gap: 8px;
  }
  .looks button {
    flex: 1;
    height: 56px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border-radius: 12px;
    border: 1px solid var(--border-strong);
    background: var(--editor);
    font-size: 13px;
  }
  .looks button[aria-pressed='true'] {
    border: 2px solid var(--accent);
    background: var(--raised);
    font-weight: 600;
  }
  .looks button span {
    width: 28px;
    height: 10px;
    border-radius: 3px;
  }
  .switches {
    padding: 0 14px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--editor);
  }
  .switches > div {
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
  }
  .switches > div + div {
    border-top: 1px solid var(--border);
  }
  small {
    display: block;
    font-size: 11px;
    color: var(--muted);
  }
  input {
    display: block;
    width: 100%;
    height: 34px;
    margin-top: 6px;
    padding: 0 10px;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    color: var(--text);
    font-size: 13px;
  }
  .pair {
    display: flex;
    gap: 10px;
  }
  .pair label {
    flex: 1;
    min-width: 0;
  }
  .actions {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 22px 18px;
  }
  .actions .btn {
    justify-content: center;
    height: 38px;
  }
  .actions .btn.primary {
    height: 42px;
    font-size: 14px;
  }
  .actions p {
    margin: 0;
    font-size: 12px;
    line-height: 17px;
    color: var(--soft);
    overflow-wrap: anywhere;
    user-select: text;
  }
  .actions p.failed {
    color: var(--danger);
  }
</style>
