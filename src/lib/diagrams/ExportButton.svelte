<script lang="ts">
  import { exportDiagram } from '../diagrams.svelte'
  import type { Canvas, ExportFormat } from './catalog'

  let { canvas, disabled, open = $bindable(false) }: { canvas: Canvas | null; disabled: boolean; open?: boolean } =
    $props()

  const formats: ExportFormat[] = ['png', 'svg', 'pdf']
  let format = $state<ExportFormat>('png')
  let light = $state(true)
  let message = $state('')
  let failed = $state(false)
  let busy = $state(false)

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
      const target = await exportDiagram(canvas!, format, light)
      return target ? `Saved to ${target}` : ''
    })

  const copy = () =>
    attempt(async () => {
      // The clipboard takes the promise, so the click still counts while the picture is made
      const picture = canvas!.image('png', light).then((bytes) => new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
      return 'Copied. Paste it into your document.'
    })

  function toggle() {
    open = !open
    message = ''
  }
</script>

<svelte:window
  onkeydown={(e) => e.key === 'Escape' && (open = false)}
  onpointerdown={(e) => !(e.target as Element).closest('.export') && (open = false)}
/>

<div class="export">
  <button class="btn" {disabled} aria-haspopup="dialog" aria-expanded={open} onclick={toggle}>Export</button>

  {#if open && !disabled}
    <div class="panel" role="dialog" aria-label="Export">
      <div class="label">Format</div>
      <div class="segments">
        {#each formats as item}
          <button aria-pressed={format === item} onclick={() => (format = item)}>{item.toUpperCase()}</button>
        {/each}
      </div>
      <div class="label">Background</div>
      <div class="segments">
        <button aria-pressed={light} onclick={() => (light = true)}>Light, for print</button>
        <button aria-pressed={!light} onclick={() => (light = false)}>Dark</button>
      </div>
      <div class="buttons">
        {#if format === 'png'}
          <button class="btn" disabled={busy} onclick={copy}>Copy image</button>
        {/if}
        <button class="btn primary" disabled={busy} onclick={saveFile}>Save as</button>
      </div>
      {#if message}<p class:failed role="status">{message}</p>{/if}
    </div>
  {/if}
</div>

<style>
  .export {
    position: relative;
  }
  .panel {
    position: absolute;
    z-index: 10;
    top: 42px;
    right: 0;
    width: 260px;
    padding: 14px;
    border-radius: 12px;
    border: 1px solid var(--border-strong);
    background: var(--panel);
    box-shadow: 0 16px 40px #0008;
    text-align: left;
  }
  .label {
    margin-bottom: 6px;
  }
  .segments {
    display: flex;
    gap: 2px;
    margin-bottom: 14px;
    padding: 2px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--bg);
  }
  .segments button {
    flex: 1;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    font-size: 12px;
  }
  .segments button[aria-pressed='true'] {
    background: var(--raised);
    font-weight: 700;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  p {
    margin: 10px 0 0;
    font-size: 12px;
    line-height: 17px;
    color: var(--soft);
    overflow-wrap: anywhere;
    user-select: text;
  }
  p.failed {
    color: var(--danger);
  }
</style>
