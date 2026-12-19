<script lang="ts">
  import Glyph from './Glyph.svelte'

  /** The logo of a language, drawn in lines. It takes the colour of the text around it. */
  let { name, size = 16 }: { name: string; size?: number } = $props()

  const glyphs: Record<string, string> = {
    Python: 'python',
    C: 'c',
    'C++': 'cpp',
    'C#': 'csharp',
    Java: 'java',
    JavaScript: 'javascript',
    TypeScript: 'typescript',
    PHP: 'php',
    HTML: 'html',
  }
</script>

<Glyph name={glyphs[name] ?? '_file'} {size} />
