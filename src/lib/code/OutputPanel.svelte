<script lang="ts">
  import Icon from '../ui/Icon.svelte'
  import { linkify, projectFiles, type Piece } from './links'
  import { cancelInstall, megabytes, packInfo, packs, packStatus } from '../packs.svelte'
  import { openFile, project } from '../project.svelte'
  import { clearOutput, endInput, installAndRun, missingPacks, output, useFoundAndRun, outputText, run, send } from '../run.svelte'
  import { projectState, saveSettings } from '../settings.svelte'
  import { ask } from '../ui/prompts.svelte'
  import { clearTerminal, terminal, transcript, transcriptText } from '../terminal.svelte'
  import TerminalPanel from './TerminalPanel.svelte'

  let { onexport }: { onexport: () => void } = $props()

  let tab = $state<'output' | 'input' | 'problems' | 'terminal'>('output')
  let line = $state('')
  let copied = $state(false)
  let box = $state<HTMLDivElement>()
  let stdin = $state<HTMLInputElement>()
  let follow = true
  let wasRunning = false

  const segments = $derived(output())
  const files = $derived(projectFiles(project.tree))
  // Only a segment that changed is looked at again
  const cache = new WeakMap<object, { files: string[]; pieces: Piece[] }>()
  function pieces(segment: { kind: string; text: string }): Piece[] {
    if (segment.kind !== 'err' && segment.kind !== 'out') return [{ text: segment.text }]
    const known = cache.get(segment)
    if (known?.files === files) return known.pieces
    const made = linkify(segment.text, files)
    cache.set(segment, { files, pieces: made })
    return made
  }
  const saved = $derived(project.active ? (projectState(project.root).inputs[project.active] ?? '') : '')
  const named = $derived(project.active ? (projectState(project.root).namedInputs?.[project.active] ?? []) : [])
  const progress = $derived(packs.progress)
  const missing = $derived(run.waitingFor ? missingPacks(run.waitingFor) : [])
  const installing = $derived(packs.installing ? packInfo[packs.installing].name : null)
  const names = $derived(missing.map((id) => packInfo[id].name).join(' and '))
  const sources = $derived(missing.map((id) => packInfo[id].source).join(' and '))
  const download = $derived(missing.reduce((total, id) => total + (packStatus(id)?.download_bytes ?? 0), 0))
  const failure = $derived(missing.map((id) => packs.errors[id]).find(Boolean))
  /** The first missing pack that this PC already has */
  const found = $derived.by(() => {
    const id = missing.find((id) => packs.found[id])
    return id ? { ...packs.found[id], name: packInfo[id].name.split(' ')[0] } : null
  })

  // Stay at the bottom unless the user scrolled up to read
  $effect(() => {
    segments
    if (box && follow) box.scrollTop = box.scrollHeight
  })

  // Ctrl+` asks for the terminal, once each time
  $effect(() => {
    if (!terminal.wake) return
    terminal.wake = 0
    tab = 'terminal'
  })

  $effect(() => {
    if (run.running || run.waitingFor) tab = 'output'
    if (run.running) {
      follow = true
      // Wait for the box to become enabled
      queueMicrotask(() => stdin?.focus())
    } else if (wasRunning && (document.activeElement === stdin || document.activeElement === document.body)) {
      // Give the keyboard back to the editor
      document.querySelector<HTMLElement>('.cm-content')?.focus()
    }
    wasRunning = run.running
  })

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (!run.running) return
    send(line)
    line = ''
    follow = true
  }

  function stdinKeys(e: KeyboardEvent) {
    if (e.ctrlKey && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      endInput()
    }
  }

  function saveInput(value: string) {
    if (!project.active) return
    projectState(project.root).inputs[project.active] = value
    saveSettings()
  }

  function setNamed(file: string, list: { name: string; text: string }[]) {
    const state = projectState(project.root)
    state.namedInputs = { ...state.namedInputs, [file]: list }
    saveSettings()
  }

  function keepInput() {
    const file = project.active
    if (!file) return
    const text = saved
    ask({
      title: 'Save this input',
      text: 'Give it a name to switch back to it later. A name already used is replaced.',
      value: `Input ${named.length + 1}`,
      confirm: 'Save',
      submit: async (value) => {
        const name = value.trim()
        if (!name) return 'Type a name.'
        const at = named.findIndex((item) => item.name === name)
        setNamed(file, at < 0 ? [...named, { name, text }] : named.map((item, i) => (i === at ? { name, text } : item)))
      },
    })
  }

  // Clear and Copy act on the panel that is showing
  const inTerminal = $derived(tab === 'terminal')
  const empty = $derived(inTerminal ? !transcript().length : !segments.length)

  async function copy() {
    await navigator.clipboard.writeText(inTerminal ? transcriptText() : outputText())
    copied = true
    setTimeout(() => (copied = false), 1200)
  }
  // A web page is shown in the live preview, not run
  const webPage = $derived(/\.(html?|ejs|css)$/i.test(project.active ?? ''))
</script>

<section aria-label="Output">
  <div class="bar">
    <div role="tablist">
      <button role="tab" aria-selected={tab === 'output'} onclick={() => (tab = 'output')}>Output</button>
      <button role="tab" aria-selected={tab === 'input'} onclick={() => (tab = 'input')}>
        Input{#if saved}<span class="marker" title="This file has saved input"></span>{/if}
      </button>
      <button role="tab" aria-selected={tab === 'problems'} onclick={() => (tab = 'problems')}>
        Problems {run.problems.length}
      </button>
      <button role="tab" aria-selected={tab === 'terminal'} onclick={() => (tab = 'terminal')}>Terminal</button>
    </div>
    <div class="tools">
      <button disabled={empty || (inTerminal ? terminal.running : run.running)} onclick={inTerminal ? clearTerminal : clearOutput}>Clear</button>
      <button disabled={empty} onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      <button disabled={!project.active} title="Code and output as PNG, PDF or SVG" onclick={onexport}>Export as image</button>
    </div>
  </div>

  {#if tab === 'output'}
    <!-- A log, so screen readers hear new output -->
    <div
      class="console"
      role="log"
      aria-label="Program output"
      bind:this={box}
      onscroll={() => (follow = !!box && box.scrollHeight - box.scrollTop - box.clientHeight < 24)}
    >
      {#if run.waitingFor}
        <div class="install">
          {#if installing}
            <strong>
              {progress?.stage === 'verify'
                ? 'Checking the download'
                : progress?.stage === 'unpack'
                  ? `Unpacking ${installing}`
                  : `Downloading ${installing}`}
            </strong>
            <div
              class="meter"
              role="progressbar"
              aria-label="Download progress"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={progress ? Math.round((progress.done / progress.total) * 100) : 0}
            >
              <span style:width="{progress ? (progress.done / progress.total) * 100 : 0}%"></span>
            </div>
            <div class="row">
              <span>{megabytes(progress?.done ?? 0)} of {megabytes(progress?.total ?? download)} MB</span>
              {#if !progress || progress.stage === 'download'}
                <button class="btn" onclick={cancelInstall}>Cancel</button>
              {/if}
            </div>
          {:else if packs.detecting}
            <!-- The offer depends on what is found, so it waits rather than changing under the pointer -->
            <p>Checking this PC for {names}</p>
          {:else}
            {#if found}
              <strong>{found.name} {found.version} is already on this PC</strong>
              <p title={found.path}>Use it with no download, or get Quadra's own copy, {megabytes(download)} MB.</p>
            {:else}
              <strong>{names} {missing.length > 1 ? 'are' : 'is'} not installed yet</strong>
              <p>A {megabytes(download)} MB download from {sources}. It goes into Quadra's pack folder.</p>
            {/if}
            {#if failure}<p class="error" role="alert">{failure}</p>{/if}
            <div class="row">
              {#if found}
                <button class="btn primary" onclick={useFoundAndRun}>Use it and run</button>
              {/if}
              <button class="btn" class:primary={!found} onclick={installAndRun}>
                {failure ? 'Try again' : found ? 'Download and run' : 'Install and run'}
              </button>
              <button class="btn" onclick={() => (run.waitingFor = null)}>Not now</button>
            </div>
          {/if}
        </div>
      {:else if segments.length}
        <pre>{#each segments as segment (segment.id)}<span class={segment.kind}>{#each pieces(segment) as piece}{#if piece.path}<button class="link" title="Open {piece.path}, line {piece.line}" onclick={() => openFile(piece.path!, piece.line)}>{piece.text}</button>{:else}{piece.text}{/if}{/each}</span>{/each}</pre>
      {:else}
        <p class="hint">
          {webPage
            ? 'Press F5 to see the page in Live preview.'
            : /\.(sql|mongodb)$/i.test(project.active ?? '')
              ? 'Press F5 to run this on the Data screen.'
            : 'Press F5 to run the open file. Its output appears here.'}
        </p>
      {/if}
    </div>
  {:else if tab === 'input'}
    <div class="console">
      {#if project.active}
        <div class="inputs">
          {#each named as item (item.name)}
            <span class="kept" class:current={item.text === saved}>
              <button aria-pressed={item.text === saved} onclick={() => saveInput(item.text)}>{item.name}</button>
              <button
                aria-label="Delete {item.name}"
                title="Delete"
                onclick={() => setNamed(project.active!, named.filter((other) => other.name !== item.name))}
              >
                <Icon name="close" size={10} />
              </button>
            </span>
          {/each}
          <button class="keep" disabled={!saved} onclick={keepInput}>Save input as</button>
        </div>
        <textarea
          aria-label="Input for the program"
          placeholder={'Text typed into the program when it starts, one line for each input().\nIt is saved with this file.'}
          spellcheck="false"
          value={saved}
          oninput={(e) => saveInput(e.currentTarget.value)}
        ></textarea>
      {:else}
        <p class="hint">Open a file to save input for it.</p>
      {/if}
    </div>
  {:else if tab === 'terminal'}
    <TerminalPanel />
  {:else}
    <div class="console">
      {#each run.problems as problem}
        <button class="problem" onclick={() => openFile(problem.path, problem.line)}>
          <span class="error">{problem.message}</span>
          <span class="where">{problem.path}, line {problem.line}</span>
        </button>
      {:else}
        <p class="hint">No problems found in the last run.</p>
      {/each}
    </div>
  {/if}

  {#if tab !== 'terminal'}
  <form onsubmit={submit}>
    <label for="stdin">STDIN</label>
    <input
      id="stdin"
      bind:this={stdin}
      bind:value={line}
      onkeydown={stdinKeys}
      disabled={!run.running}
      autocomplete="off"
      spellcheck="false"
      placeholder={run.running ? 'Type input for the program and press Enter' : 'Run the program to type input'}
    />
    <button type="button" disabled={!run.running} onclick={endInput} title="Tell the program there is no more input (Ctrl+Z)">
      End input
    </button>
  </form>
  {/if}
</section>

<style>
  section {
    height: 228px;
    flex: none;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border-top: 1px solid var(--border);
  }
  .bar {
    height: 40px;
    flex: none;
    display: flex;
    align-items: stretch;
    justify-content: space-between;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
  }
  [role='tablist'] {
    display: flex;
    gap: 18px;
  }
  [role='tab'] {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
  }
  [role='tab'][aria-selected='true'] {
    color: var(--text);
    font-weight: 600;
  }
  .marker {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-left: 5px;
    border-radius: 50%;
    background: var(--accent);
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .tools button,
  form button {
    height: 26px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--border-strong);
    background: transparent;
    color: var(--soft);
    font-size: 12px;
    white-space: nowrap;
  }
  .tools button:hover:enabled,
  form button:hover:enabled {
    background: var(--raised);
  }
  .console {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    padding: 10px 16px;
    font: 13px/22px var(--mono);
  }
  pre {
    margin: 0;
    font: inherit;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
    cursor: text;
  }
  .command,
  .note {
    color: var(--muted);
  }
  .in {
    color: var(--syn-number);
  }
  .err,
  .fail,
  .error {
    color: var(--danger);
  }
  .ok {
    color: var(--syn-string);
  }
  .hint {
    margin: 0;
    font-family: var(--ui);
    color: var(--muted);
  }
  .inputs {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
    font-family: var(--ui);
    font-size: 12px;
  }
  .kept,
  .keep {
    height: 24px;
    border-radius: 7px;
    border: 1px solid var(--border-strong);
    background: transparent;
  }
  .kept {
    display: flex;
    overflow: hidden;
  }
  .kept.current {
    border-color: var(--accent);
  }
  .kept button {
    display: grid;
    place-items: center;
    padding: 0 8px;
    border: 0;
    background: transparent;
  }
  .kept button + button {
    padding: 0 6px;
    color: var(--muted);
  }
  .kept button:hover,
  .keep:hover:enabled {
    background: var(--raised);
  }
  .keep {
    padding: 0 10px;
    color: var(--soft);
  }
  textarea {
    flex: 1;
    min-height: 0;
    resize: none;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
  }
  textarea:focus-visible {
    outline: 1px solid var(--border-strong);
    outline-offset: 4px;
  }
  .where {
    flex: none;
  }
  .problem {
    flex: none;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 6px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    text-align: left;
    color: var(--muted);
  }
  .problem:hover {
    background: var(--raised);
  }
  .install {
    max-width: 420px;
    margin: auto;
    font-family: var(--ui);
    text-align: center;
  }
  .install strong {
    font-size: 15px;
  }
  .install p {
    margin: 4px 0 10px;
    line-height: 19px;
    color: var(--muted);
  }
  .install p.error {
    color: var(--danger);
  }
  .row {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 12px;
    color: var(--muted);
  }
  .meter {
    width: 320px;
    height: 6px;
    margin: 12px auto;
    border-radius: 3px;
    background: var(--border);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  form {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  input {
    flex: 1;
    height: 28px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    font: 13px var(--mono);
  }
  /* A file and line in the output opens in the editor */
  .link {
    all: unset;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
    text-underline-offset: 3px;
  }
  .link:hover {
    color: var(--accent);
    text-decoration-color: var(--accent);
  }
  .link:focus-visible {
    outline: 2px solid var(--accent);
    border-radius: 3px;
  }
</style>
