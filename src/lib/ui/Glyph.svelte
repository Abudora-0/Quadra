<script lang="ts">
  import { glyph } from './glyphs'

  /** A line drawn icon. It takes the text colour, so colour it from outside. */
  let { name, size = 16, stroke = 1.1 }: { name: string; size?: number; stroke?: number } = $props()
</script>

<svg
  class="glyph"
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {@html glyph(name)}
</svg>

<style>
  .glyph {
    flex: none;
    display: block;
  }
</style>
