<script lang="ts">
  import Glyph from './Glyph.svelte'
  import { kindOf } from './glyphs'

  /** The icon of a file or folder, in the colour of its kind. */
  let { path, dir = false, open = false, size = 16 }: { path: string; dir?: boolean; open?: boolean; size?: number } = $props()

  const kind = $derived(dir ? { glyph: open ? '_folder_open' : '_folder', tone: '' } : kindOf(path))
</script>

<span class="icon" class:folder={dir} style:--tone={kind.tone || undefined}>
  <Glyph name={kind.glyph} {size} />
</span>

<style>
  .icon {
    flex: none;
    display: inline-grid;
    color: var(--tone, var(--muted));
  }
  .icon.folder {
    color: var(--soft);
  }
  /* Bright tones need to calm down on a white window */
  :global(:root[data-theme='light']) .icon:not(.folder) {
    filter: brightness(0.72) saturate(1.3);
  }
</style>
