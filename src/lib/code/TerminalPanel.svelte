<script lang="ts">
  import { openFile, project } from '../project.svelte'
  import { endInput, history, prompt, resetTerminal, stopCommand, submit, terminal, transcript } from '../terminal.svelte'
  import { linkify, projectFiles, type Piece } from './links'

  let line = $state('')
  let box = $state<HTMLDivElement>()
  let input = $state<HTMLInputElement>()
  let at = $state(-1)
  let follow = true

  const lines = $derived(transcript())
  const files = $derived(projectFiles(project.tree))
  const cache = new WeakMap<object, { files: string[]; pieces: Piece[] }>()

  function pieces(segment: { kind: string; text: string }): Piece[] {
    if (segment.kind !== 'err' && segment.kind !== 'out') return [{ text: segment.text }]
    const known = cache.get(segment)
    if (known?.files === files) return known.pieces
    const made = linkify(segment.text, files)
    cache.set(segment, { files, pieces: made })
    return made
  }

  $effect(() => {
    project.root
    resetTerminal()
  })

  // Stay at the bottom unless the user scrolled up to read
  $effect(() => {
    lines
    if (box && follow) box.scrollTop = box.scrollHeight
  })

  // Ctrl+` brings the panel forward with the cursor in it
  $effect(() => {
    terminal.wake
    queueMicrotask(() => input?.focus())
  })

  function send(e: SubmitEvent) {
    e.preventDefault()
    const text = line
    line = ''
    at = -1
    follow = true
    submit(text)
  }

  function keys(e: KeyboardEvent) {
    const key = e.key.toLowerCase()
    if (e.ctrlKey && key === 'c' && terminal.running && input?.selectionStart === input?.selectionEnd) {
      stopCommand()
    } else if (e.ctrlKey && key === 'z' && terminal.running) endInput()
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !terminal.running) {
      const past = history()
      if (!past.length) return
      at = e.key === 'ArrowUp' ? Math.min(at + 1, past.length - 1) : Math.max(at - 1, -1)
      line = at < 0 ? '' : past[past.length - 1 - at]
    } else return
    e.preventDefault()
  }
</script>

<div
  class="console"
  role="log"
  aria-label="Terminal output"
  bind:this={box}
  onscroll={() => (follow = !!box && box.scrollHeight - box.scrollTop - box.clientHeight < 24)}
>
  {#if lines.length}
    <pre>{#each lines as segment (segment.id)}<span class={segment.kind}>{#each pieces(segment) as piece}{#if piece.path}<button class="link" title="Open {piece.path}, line {piece.line}" onclick={() => openFile(piece.path!, piece.line)}>{piece.text}</button>{:else}{piece.text}{/if}{/each}</span>{/each}</pre>
  {:else}
    <p class="hint">
      Type a command to run it in your project folder, such as python main.py. Tools from Quadra's packs work without
      being installed on this PC. cd stays inside the project.
    </p>
  {/if}
</div>

<form onsubmit={send}>
  <label for="terminal-line">{terminal.running ? 'INPUT' : prompt()}</label>
  <input
    id="terminal-line"
    bind:this={input}
    bind:value={line}
    onkeydown={keys}
    autocomplete="off"
    spellcheck="false"
    placeholder={terminal.running ? 'Type input for the command, Ctrl+C stops it' : 'Type a command and press Enter'}
  />
  {#if terminal.running}
    <button type="button" onclick={stopCommand} title="Stop the command (Ctrl+C)">Stop</button>
  {/if}
</form>

<style>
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
  .err {
    color: var(--danger);
  }
  .hint {
    margin: 0;
    font-family: var(--ui);
    color: var(--muted);
  }
  form {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    border-top: 1px solid var(--border);
    font: 600 12px var(--mono);
    color: var(--muted);
  }
  label {
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  form button {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--border-strong);
    border-radius: 7px;
    background: transparent;
    color: var(--soft);
    font: 12px var(--ui);
  }
  form button:hover {
    background: var(--raised);
  }
  .link {
    all: unset;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
    text-underline-offset: 3px;
  }
  .link:hover {
    color: var(--accent);
  }
  .link:focus-visible {
    outline: 2px solid var(--accent);
    border-radius: 3px;
  }
</style>
