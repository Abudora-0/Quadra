<script lang="ts">
  // Icons from Devicon 2.18.0, MIT licence, see languages/LICENSE
  import c from './languages/c-original.svg'
  import cpp from './languages/cplusplus-original.svg'
  import csharp from './languages/csharp-original.svg'
  import html from './languages/html5-original.svg'
  import java from './languages/java-original.svg'
  import javascript from './languages/javascript-original.svg'
  import php from './languages/php-original.svg'
  import python from './languages/python-original.svg'
  import typescript from './languages/typescript-original.svg'

  const icons: Record<string, string> = {
    Python: python,
    C: c,
    'C++': cpp,
    'C#': csharp,
    Java: java,
    JavaScript: javascript,
    TypeScript: typescript,
    PHP: php,
    HTML: html,
  }

  let { name, size = 16 }: { name: string; size?: number } = $props()
</script>

<img src={icons[name]} width={size} height={size} alt="" draggable="false" />

<style>
  img {
    flex: none;
  }
</style>
