<script lang="ts">
  import { brand, ringPath } from './mark'

  let { size = 28 }: { size?: number } = $props()
  const { cursor, box } = brand
</script>

<!-- The ring follows the text colour, so the mark works on dark and light themes -->
<svg width={size} height={size} viewBox="{box.x} {box.y} {box.side} {box.side}" aria-hidden="true">
  <path d={ringPath()} fill="none" stroke="currentColor" stroke-width={brand.width} />
  <rect x={cursor.x} y={cursor.y} width={cursor.width} height={cursor.height} rx={cursor.radius} fill="var(--logo-cursor, {brand.tail})" />
</svg>
