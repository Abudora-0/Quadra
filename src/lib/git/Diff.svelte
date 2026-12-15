<script lang="ts">
  /** A unified diff as numbered, coloured lines. */
  let { text }: { text: string } = $props()

  const MAX_ROWS = 4000

  type Row = { kind: 'file' | 'hunk' | 'note' | 'add' | 'del' | 'same'; text: string; old?: number; now?: number }

  function parse(diff: string) {
    const rows: Row[] = []
    let old = 0
    let now = 0
    // Between "diff --git" and the first "@@" there are only Git's own headers
    let section: 'before' | 'header' | 'lines' = 'before'
    for (const line of diff.replace(/\n$/, '').split('\n')) {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
      if (hunk) {
        ;[old, now, section] = [Number(hunk[1]), Number(hunk[2]), 'lines']
        rows.push({ kind: 'hunk', text: line })
      } else if (line.startsWith('diff --git ')) {
        section = 'header'
        rows.push({ kind: 'file', text: line.replace(/^diff --git a\/.* b\//, '') })
      } else if (section === 'before') rows.push({ kind: 'note', text: line })
      else if (section === 'header') {
        if (/^(Binary files|rename |new file|deleted file)/.test(line)) rows.push({ kind: 'note', text: line })
      } else if (line.startsWith('+')) rows.push({ kind: 'add', text: line.slice(1), now: now++ })
      else if (line.startsWith('-')) rows.push({ kind: 'del', text: line.slice(1), old: old++ })
      else if (line.startsWith('\\') || line.startsWith('...')) rows.push({ kind: 'note', text: line })
      else rows.push({ kind: 'same', text: line.slice(1), old: old++, now: now++ })
    }
    return rows
  }

  const rows = $derived(text ? parse(text) : [])
</script>

<div class="diff">
  <div class="lines">
    {#each rows.slice(0, MAX_ROWS) as row, i (i)}
      <div class={row.kind}>
        <span class="number">{row.old ?? ''}</span>
        <span class="number">{row.now ?? ''}</span>
        <code>{row.text}</code>
      </div>
    {/each}
    {#if rows.length > MAX_ROWS}
      <div class="note"><span></span><span></span><code>{rows.length - MAX_ROWS} more lines not shown</code></div>
    {/if}
  </div>
</div>

<style>
  .diff {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font: 13px/21px var(--mono);
    user-select: text;
  }
  /* As wide as the longest line, so the colours reach across when scrolled */
  .lines {
    min-width: max-content;
    padding: 6px 0;
  }
  .lines > div {
    display: grid;
    grid-template-columns: 48px 48px 1fr;
  }
  .number {
    padding-right: 10px;
    text-align: right;
    color: var(--muted);
    user-select: none;
  }
  code {
    padding: 0 16px 0 8px;
    font: inherit;
    white-space: pre;
    tab-size: 4;
  }
  .add {
    background: rgb(95 208 122 / 0.13);
  }
  .del {
    background: rgb(255 120 120 / 0.14);
  }
  .hunk,
  .note {
    color: var(--muted);
  }
  .hunk {
    background: var(--panel);
  }
  .file {
    margin-top: 6px;
    background: var(--raised);
    font-weight: 600;
  }
</style>
