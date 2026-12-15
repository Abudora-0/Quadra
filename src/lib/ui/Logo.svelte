<script lang="ts">
  import { GAP, RADIUS, SIDE, STROKE, tiles, type Tile } from './mark'

  /** `only` draws a single tool's tile, as on the Home screen */
  let { size = 28, only }: { size?: number; only?: number } = $props()

  const step = SIDE + GAP
  const shown = $derived(only === undefined ? tiles : [tiles[only]])
  const width = $derived(only === undefined ? step + SIDE : SIDE)
  const path = (tile: Tile) => tile.lines.map((line) => `M${line.join('L')}`).join('')
</script>

<svg width={size} height={size} viewBox="0 0 {width} {width}" aria-hidden="true">
  {#each shown as tile, i}
    <g transform="translate({(i % 2) * step} {Math.floor(i / 2) * step})">
      <rect width={SIDE} height={SIDE} rx={RADIUS} fill={tile.colour} />
      <path d={path(tile)} fill="none" stroke="#fff" stroke-width={STROKE} stroke-linecap="round" stroke-linejoin="round" />
      {#each tile.boxes ?? [] as [x, y, width, height]}
        <rect {x} {y} {width} {height} rx="0.7" fill="#fff" />
      {/each}
    </g>
  {/each}
</svg>
