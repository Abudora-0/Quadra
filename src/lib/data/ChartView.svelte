<script lang="ts">
  import type { QueryResult } from '../api'

  let { result }: { result: QueryResult } = $props()

  type Kind = 'bar' | 'line' | 'pie'
  const KINDS: { id: Kind; name: string }[] = [
    { id: 'bar', name: 'Bars' },
    { id: 'line', name: 'Line' },
    { id: 'pie', name: 'Pie' },
  ]
  const MAX = 30

  const numbers = $derived(result.columns.map((column, at) => ({ column, at })).filter((one) => one.column.numeric))
  const labels = $derived(result.columns.map((column, at) => ({ column, at })).filter((one) => !one.column.numeric))

  let kind = $state<Kind>('bar')
  let valueAt = $state<number | null>(null)
  let labelAt = $state<number | null>(null)

  // The first number column, and the first text column (or row numbers when there is none)
  const value = $derived(valueAt !== null && numbers.some((one) => one.at === valueAt) ? valueAt : numbers[0].at)
  const label = $derived(labelAt !== null && labels.some((one) => one.at === labelAt) ? labelAt : (labels[0]?.at ?? -1))

  const points = $derived(
    result.rows
      .slice(0, MAX)
      .map((row, i) => ({ name: label < 0 ? String(i + 1) : (row[label] ?? 'NULL'), value: Number.parseFloat(row[value] ?? '') }))
      .filter((point) => Number.isFinite(point.value)),
  )

  const W = 760
  const H = 300
  const PAD = { top: 16, right: 16, bottom: 64, left: 56 }
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom

  const low = $derived(Math.min(0, ...points.map((p) => p.value)))
  const high = $derived(Math.max(0, ...points.map((p) => p.value)) || 1)
  const y = (v: number) => PAD.top + plotH - ((v - low) / (high - low || 1)) * plotH
  const x = (i: number) => PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW)
  const slot = $derived(plotW / Math.max(points.length, 1))

  /** Round steps up the side, such as 0, 50, 100 */
  const ticks = $derived.by(() => {
    const span = high - low || 1
    const raw = span / 4
    const power = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!
    const out: number[] = []
    for (let t = Math.ceil(low / step) * step; t <= high + step / 1e6; t += step) out.push(Number(t.toPrecision(12)))
    return out
  })

  const format = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString('en', { maximumFractionDigits: 1 }) : String(Number(n.toPrecision(6))))
  const short = (text: string) => (text.length > 12 ? `${text.slice(0, 11)}...` : text)

  // Pie: a slice for each positive value
  const total = $derived(points.reduce((sum, p) => sum + Math.max(0, p.value), 0))
  const slices = $derived.by(() => {
    let from = -Math.PI / 2
    return points
      .filter((p) => p.value > 0)
      .map((p, i) => {
        const angle = (p.value / total) * Math.PI * 2
        const to = from + angle
        const [cx, cy, r] = [190, 150, 120]
        const at = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`
        const path = points.filter((q) => q.value > 0).length === 1
          ? `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
          : `M${cx} ${cy}L${at(from)}A${r} ${r} 0 ${angle > Math.PI ? 1 : 0} 1 ${at(to)}z`
        from = to
        return { path, point: p, share: p.value / total, shade: i }
      })
  })

  // Shades of the accent, so the chart follows the theme
  const shade = (i: number) => `color-mix(in srgb, var(--accent) ${Math.max(30, 100 - i * 11)}%, var(--panel))`
</script>

<div class="chart">
  <div class="controls">
    <div class="group" role="group" aria-label="Chart type">
      {#each KINDS as item}
        <button aria-pressed={kind === item.id} onclick={() => (kind = item.id)}>{item.name}</button>
      {/each}
    </div>
    {#if numbers.length > 1}
      <div class="group" role="group" aria-label="Values">
        <span>Values</span>
        {#each numbers as one}
          <button aria-pressed={value === one.at} onclick={() => (valueAt = one.at)}>{one.column.name}</button>
        {/each}
      </div>
    {/if}
    {#if labels.length > 1}
      <div class="group" role="group" aria-label="Labels">
        <span>Labels</span>
        {#each labels as one}
          <button aria-pressed={label === one.at} onclick={() => (labelAt = one.at)}>{one.column.name}</button>
        {/each}
      </div>
    {/if}
  </div>

  {#if !points.length}
    <p>There are no numbers to draw in {result.columns[value].name}.</p>
  {:else if kind === 'pie'}
    <svg viewBox="0 0 {W} 300" preserveAspectRatio="xMinYMid meet" role="img" aria-label="Pie chart of {result.columns[value].name}">
      {#each slices as slice}
        <path d={slice.path} fill={shade(slice.shade)} stroke="var(--editor)" stroke-width="2">
          <title>{slice.point.name}: {format(slice.point.value)} ({Math.round(slice.share * 100)}%)</title>
        </path>
      {/each}
      {#each slices as slice, i}
        <rect x="360" y={20 + i * 20} width="12" height="12" rx="3" fill={shade(slice.shade)} />
        <text x="380" y={30 + i * 20} class="legend">{short(slice.point.name)}, {format(slice.point.value)} ({Math.round(slice.share * 100)}%)</text>
      {/each}
    </svg>
  {:else}
    <svg viewBox="0 0 {W} {H}" preserveAspectRatio="xMinYMid meet" role="img" aria-label="{kind === 'bar' ? 'Bar' : 'Line'} chart of {result.columns[value].name}">
      {#each ticks as tick}
        <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} class:zero={tick === 0} />
        <text x={PAD.left - 8} y={y(tick) + 4} class="axis" text-anchor="end">{format(tick)}</text>
      {/each}
      {#if kind === 'bar'}
        {#each points as point, i}
          {@const bar = Math.min(48, slot * 0.64)}
          <rect
            x={PAD.left + slot * i + (slot - bar) / 2}
            y={Math.min(y(point.value), y(0))}
            width={bar}
            height={Math.max(1, Math.abs(y(point.value) - y(0)))}
            rx="3"
            fill="var(--accent)"
          >
            <title>{point.name}: {format(point.value)}</title>
          </rect>
        {/each}
      {:else}
        <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" />
        {#each points as point, i}
          <circle cx={x(i)} cy={y(point.value)} r="4" fill="var(--accent)" stroke="var(--editor)" stroke-width="2">
            <title>{point.name}: {format(point.value)}</title>
          </circle>
        {/each}
      {/if}
      {#each points as point, i}
        {@const at = kind === 'bar' ? PAD.left + slot * i + slot / 2 : x(i)}
        <text x={at} y={H - PAD.bottom + 16} class="axis" text-anchor="end" transform="rotate(-35 {at} {H - PAD.bottom + 16})">{short(point.name)}</text>
      {/each}
    </svg>
  {/if}
  {#if result.rows.length > MAX}
    <p>Drawing the first {MAX} rows.</p>
  {/if}
</div>

<style>
  .chart {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    padding: 12px 16px;
  }
  .controls {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 20px;
    margin-bottom: 8px;
  }
  .group {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .group span {
    margin-right: 4px;
    font-size: 12px;
    color: var(--muted);
  }
  button {
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    background: transparent;
    color: var(--soft);
    font-size: 12px;
  }
  button:hover {
    background: var(--raised);
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
  svg {
    display: block;
    /* Shrinks to the room the panel has, so the labels under the bars stay visible */
    flex: 1 1 0;
    min-height: 140px;
    width: 100%;
    max-width: 880px;
  }
  line {
    stroke: var(--border);
  }
  line.zero {
    stroke: var(--border-strong);
  }
  .axis {
    fill: var(--muted);
    font-size: 11px;
  }
  .legend {
    fill: var(--soft);
    font-size: 12px;
  }
  p {
    margin: 0;
    padding: 10px 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
