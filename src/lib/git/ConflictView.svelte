<script lang="ts">
  import { conflictsIn, parseConflicts, settle, type Choice, type Part } from './conflicts'

  let {
    path,
    text,
    onsave,
    onclose,
  }: { path: string; text: string; onsave: (text: string) => void; onclose: () => void } = $props()

  // Re-read when another file is opened, the choices belong to this text
  let parts = $state<Part[]>([])
  $effect(() => {
    parts = parseConflicts(text)
  })

  const clashes = $derived(conflictsIn(parts))
  const settled = $derived(clashes.filter((clash) => clash.choice).length)

  /** Up to three lines of the file before and after, so a clash is read in place */
  function around(index: number) {
    const before = parts[index - 1]
    const after = parts[index + 1]
    return {
      before: before?.kind === 'text' ? before.text.replace(/\n$/, '').split('\n').slice(-3).join('\n') : '',
      after: after?.kind === 'text' ? after.text.split('\n').slice(0, 3).join('\n') : '',
    }
  }

  const label = (clash: { oursLabel: string; theirsLabel: string }, side: 'ours' | 'theirs') =>
    (side === 'ours' ? clash.oursLabel : clash.theirsLabel) || (side === 'ours' ? 'current' : 'incoming')

  const choices: { id: Choice; name: string }[] = [
    { id: 'ours', name: 'Keep current' },
    { id: 'theirs', name: 'Keep incoming' },
    { id: 'both', name: 'Keep both' },
  ]
</script>

<div class="view">
  <div class="top">
    <span>{clashes.length === 0 ? 'No clashes are left in this file' : `${settled} of ${clashes.length} settled`}</span>
    <div class="buttons">
      <button class="btn" onclick={onclose}>Back</button>
      <button class="btn primary" disabled={settled < clashes.length} onclick={() => onsave(settle(parts))}>
        Save and mark resolved
      </button>
    </div>
  </div>
  <div class="scroll">
    {#each parts as part, index}
      {#if part.kind === 'conflict'}
        {@const near = around(index)}
        <section aria-label="Clash {clashes.indexOf(part) + 1} in {path}" class:done={!!part.choice}>
          <h3>Clash {clashes.indexOf(part) + 1} of {clashes.length}</h3>
          {#if near.before}<pre class="context">{near.before}</pre>{/if}
          <div class="sides">
            <div class="side" class:chosen={part.choice === 'ours' || part.choice === 'both'}>
              <h4>Current <span>{label(part, 'ours')}</span></h4>
              <pre>{part.ours || '(nothing)'}</pre>
            </div>
            <div class="side" class:chosen={part.choice === 'theirs' || part.choice === 'both'}>
              <h4>Incoming <span>{label(part, 'theirs')}</span></h4>
              <pre>{part.theirs || '(nothing)'}</pre>
            </div>
          </div>
          {#if near.after}<pre class="context">{near.after}</pre>{/if}
          <div class="choose" role="group" aria-label="How to settle clash {clashes.indexOf(part) + 1}">
            {#each choices as choice}
              <button aria-pressed={part.choice === choice.id} onclick={() => (part.choice = choice.id)}>{choice.name}</button>
            {/each}
          </div>
        </section>
      {/if}
    {/each}
  </div>
</div>

<style>
  .view {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .top {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
    color: var(--soft);
  }
  .buttons {
    display: flex;
    gap: 8px;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 12px 16px 24px;
  }
  section {
    margin-bottom: 18px;
    padding: 12px;
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    background: var(--panel);
  }
  section.done {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--border));
  }
  h3 {
    margin: 0 0 8px;
    font-size: 13px;
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .side {
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--editor);
    opacity: 0.7;
  }
  .side.chosen {
    opacity: 1;
    border-color: var(--accent);
  }
  h4 {
    margin: 0;
    padding: 6px 10px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    color: var(--soft);
  }
  h4 span {
    margin-left: 6px;
    font: 11px var(--mono);
    color: var(--muted);
  }
  pre {
    margin: 0;
    padding: 8px 10px;
    font: 12.5px/19px var(--mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
  }
  .context {
    padding: 4px 10px;
    color: var(--muted);
  }
  .choose {
    display: flex;
    gap: 6px;
    margin-top: 10px;
  }
  .choose button {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    background: transparent;
    font-size: 12px;
    color: var(--soft);
  }
  .choose button:hover {
    background: var(--raised);
  }
  .choose button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
