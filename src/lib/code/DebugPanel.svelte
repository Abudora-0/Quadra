<script lang="ts">
  import { breakpointList, openFile } from '../project.svelte'
  import { run, step, stop } from '../run.svelte'
  import Icon from '../ui/Icon.svelte'

  const controls = [
    { name: 'continue', icon: 'play', label: 'Continue', key: 'F5' },
    { name: 'over', icon: 'stepOver', label: 'Step over', key: 'F10' },
    { name: 'into', icon: 'stepInto', label: 'Step into', key: 'F11' },
    { name: 'out', icon: 'stepOut', label: 'Step out', key: 'Shift+F11' },
  ] as const

  const paused = $derived(run.paused)
  const frame = $derived(paused?.frames[run.frame])
  const points = $derived(breakpointList())

  function show(index: number) {
    run.frame = index
    openFile(paused!.frames[index].file)
  }
</script>

<aside aria-label="Debugger">
  <div class="controls">
    {#each controls as control}
      <button aria-label={control.label} title="{control.label} ({control.key})" disabled={!paused} onclick={() => step(control.name)}>
        <Icon name={control.icon} size={16} />
      </button>
    {/each}
    <button class="halt" aria-label="Stop" title="Stop (Shift+F5)" onclick={stop}>
      <Icon name="stop" size={16} />
    </button>
  </div>

  <div class="state" role="status" class:failed={paused?.reason === 'exception'}>
    {#if !paused}
      {run.compiling ? 'Building' : 'Running'}
    {:else if paused.reason === 'exception'}
      {paused.message || 'The program failed'}
    {:else}
      {paused.reason === 'breakpoint' ? 'Breakpoint' : 'Paused'}{frame ? ` on line ${frame.line}` : ''}
    {/if}
  </div>

  <div class="scroll">
    {#if frame}
      <h2 class="label">Variables</h2>
      {#each frame.locals as variable (variable.name)}
        <div class="variable" title="{variable.name} = {variable.value}">
          <span class="name">{variable.name}</span>
          <span class="value">{variable.value}</span>
        </div>
      {:else}
        <p>None here yet.</p>
      {/each}

      <h2 class="label">Call stack</h2>
      {#each paused!.frames as item, index (index)}
        <button class="row" aria-current={index === run.frame || undefined} onclick={() => show(index)}>
          <span>{item.name}</span>
          <span class="where">{item.file.split('/').pop()}:{item.line}</span>
        </button>
      {/each}
    {/if}

    <h2 class="label">Breakpoints</h2>
    {#each points as point (`${point.file}:${point.line}`)}
      <button class="row" onclick={() => openFile(point.file, point.line)}>
        <span>{point.file}</span>
        <span class="where">{point.line}</span>
      </button>
    {:else}
      <p>Click left of a line number, or press F9, to pause there.</p>
    {/each}
  </div>
</aside>

<style>
  aside {
    width: 280px;
    flex: none;
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-left: 1px solid var(--border);
    background: var(--bg);
  }
  .controls {
    display: flex;
    gap: 4px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
  }
  .controls button {
    width: 34px;
    height: 30px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--accent);
  }
  .controls button:hover:enabled {
    background: var(--raised);
  }
  .controls .halt {
    margin-left: auto;
    color: var(--danger);
  }
  .state {
    padding: 8px 14px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    font-weight: 600;
    overflow-wrap: anywhere;
    user-select: text;
  }
  .state.failed {
    color: var(--danger);
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 6px 12px;
  }
  h2 {
    margin: 14px 8px 6px;
  }
  p {
    margin: 0 8px;
    font-size: 12px;
    color: var(--muted);
  }
  .variable {
    display: flex;
    gap: 10px;
    padding: 3px 8px;
    font: 12px/18px var(--mono);
    white-space: nowrap;
    user-select: text;
  }
  .name {
    color: var(--syn-function);
  }
  .value {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    font-size: 12px;
    text-align: left;
    white-space: nowrap;
  }
  .row span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row:hover {
    background: var(--panel);
  }
  .row[aria-current] {
    background: var(--raised);
  }
  .where {
    color: var(--muted);
    font-family: var(--mono);
  }
</style>
