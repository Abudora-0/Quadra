<script lang="ts">
  import { RADIUS, SIDE, STROKE, tiles, type Tile } from './mark'

  /** One tool's icon tile, as on the Home screen. `index` is the tool's place in `tiles`. */
  let { size = 28, index }: { size?: number; index: number } = $props()

  const tile: Tile = $derived(tiles[index])
  const path = $derived(tile.lines.map((line) => `M${line.join('L')}`).join(''))
</script>

<svg width={size} height={size} viewBox="0 0 {SIDE} {SIDE}" aria-hidden="true">
  <rect width={SIDE} height={SIDE} rx={RADIUS} fill={tile.colour} />
  <path d={path} fill="none" stroke="#fff" stroke-width={STROKE} stroke-linecap="round" stroke-linejoin="round" />
  {#each tile.boxes ?? [] as [x, y, width, height]}
    <rect {x} {y} {width} {height} rx="0.7" fill="#fff" />
  {/each}
</svg>

<style>
  /* Long text beside it must not squeeze it */
  svg {
    flex: none;
  }
</style>
