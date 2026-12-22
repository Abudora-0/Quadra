<script lang="ts">
  import { tick } from 'svelte'
  import type { QueryResult } from '../api'
  import { deleteRow, editTargetFor, updateCell } from '../data.svelte'
  import { lockedBecause } from './edit'
  import { showMenu } from '../ui/contextMenu.svelte'
  import { ask } from '../ui/prompts.svelte'

  let { result }: { result: QueryResult } = $props()

  // Set when the rows are one table's and have a primary key, so they can be changed here
  const target = $derived(editTargetFor(result))

  let editing = $state<{ row: number; column: number } | null>(null)
  let draft = $state('')
  let problem = $state('')
  let box = $state<HTMLInputElement>()

  async function begin(row: number, column: number) {
    if (!target) return
    problem = lockedBecause(target, result.rows[row], column) ?? ''
    if (problem) return
    editing = { row, column }
    draft = result.rows[row][column] ?? ''
    await tick()
    box?.focus()
    box?.select()
  }

  async function save(value: string | null) {
    if (!editing) return
    const { row, column } = editing
    const before = result.rows[row][column]
    // Clearing a cell that was NULL, or a number, leaves it NULL
    if (value === '' && (before === null || result.columns[column].numeric)) value = null
    if (value === before) {
      editing = null
      return
    }
    const failed = await updateCell(result, target!, row, column, value)
    if (failed) problem = failed
    else editing = null
  }

  function keys(e: KeyboardEvent) {
    if (e.key === 'Enter') save(draft)
    else if (e.key === 'Escape') {
      editing = null
      problem = ''
    }
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  function cellKeys(e: KeyboardEvent, row: number, column: number) {
    if (e.key === 'F2' || e.key === 'Enter') {
      begin(row, column)
      e.preventDefault()
    }
  }

  function menu(e: MouseEvent, row: number, column: number) {
    const cell = result.rows[row][column]
    showMenu(e, [
      ...(target
        ? [
            { label: 'Edit cell', hint: 'F2', run: () => begin(row, column) },
            { label: 'Set to NULL', run: () => ((editing = { row, column }), save(null)) },
          ]
        : []),
      { label: 'Copy value', run: () => navigator.clipboard.writeText(cell ?? '') },
      ...(target ? [{ label: 'Delete row', run: () => remove(row) }] : []),
    ])
  }

  async function remove(row: number) {
    const keyed = target!.keys.map((at) => `${target!.columns[at].name} ${result.rows[row][at]}`).join(', ')
    const yes = await ask({
      title: 'Delete this row?',
      text: `The row with ${keyed} is removed from ${target!.table.name}. This cannot be undone.`,
      confirm: 'Delete',
      danger: true,
    })
    if (!yes) return
    problem = (await deleteRow(result, target!, row)) ?? ''
  }
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        <th class="number">#</th>
        {#each result.columns as column}
          <th class:number={column.numeric}>{column.name}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each result.rows as row, i}
        <tr>
          <td class="number index">{i + 1}</td>
          {#each row as cell, at}
            {#if editing?.row === i && editing.column === at}
              <td class="editing" class:number={result.columns[at].numeric}>
                <input
                  bind:this={box}
                  bind:value={draft}
                  onkeydown={keys}
                  onblur={() => !problem && (editing = null)}
                  aria-label="Edit {result.columns[at].name}"
                  spellcheck="false"
                />
              </td>
            {:else}
              <td
                class:null={cell === null}
                class:number={result.columns[at].numeric}
                class:editable={!!target}
                title={cell !== null && cell.length > 40 ? cell : undefined}
                tabindex={target ? 0 : undefined}
                ondblclick={() => begin(i, at)}
                onkeydown={(e) => cellKeys(e, i, at)}
                oncontextmenu={(e) => menu(e, i, at)}
              >{cell === null ? 'NULL' : cell}</td>
            {/if}
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
  {#if !result.rows.length}
    <p>The query ran and returned no rows.</p>
  {:else if result.total > result.rows.length}
    <p>
      Showing the first {result.rows.length} of {result.truncated ? 'more than ' : ''}{result.total} rows. Export CSV saves
      {result.truncated ? `the first ${result.total}` : 'them all'}.
    </p>
  {/if}
  {#if target}
    <p>Double-click a cell to change it, right-click for more. Changes go straight into {target.table.name}.</p>
  {/if}
</div>

<style>
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    user-select: text;
  }
  table {
    min-width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13px;
  }
  th,
  td {
    max-width: 360px;
    padding: 7px 14px;
    border-bottom: 1px solid var(--border);
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  th {
    position: sticky;
    top: 0;
    background: var(--raised);
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 1px;
  }
  tbody tr:hover {
    background: var(--panel);
  }
  .number {
    text-align: right;
  }
  td.number {
    font-family: var(--mono);
  }
  .index {
    width: 1%;
    color: var(--muted);
    user-select: none;
  }
  .null {
    font-style: italic;
    color: var(--syn-comment);
  }
  td.editable:hover {
    background: var(--raised);
  }
  td.editable:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  td.editing {
    padding: 0;
    overflow: visible;
  }
  td.editing input {
    width: 100%;
    min-width: 120px;
    height: 100%;
    padding: 7px 14px;
    border: 2px solid var(--accent);
    background: var(--bg);
    font: inherit;
    color: var(--text);
  }
  td.editing.number input {
    font-family: var(--mono);
    text-align: right;
  }
  .problem {
    color: var(--danger);
  }
  p {
    margin: 0;
    padding: 10px 14px;
    font-size: 12px;
    color: var(--muted);
  }
</style>
