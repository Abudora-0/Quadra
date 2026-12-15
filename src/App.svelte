<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { onMount } from 'svelte'
  import { refreshExtensions } from './lib/extensions.svelte'
  import { app, currentPalette, go, tools } from './lib/nav.svelte'
  import { refresh } from './lib/project.svelte'
  import Dialog from './lib/ui/Dialog.svelte'
  import Menu from './lib/ui/Menu.svelte'
  import Code from './lib/screens/Code.svelte'
  import Data from './lib/screens/Data.svelte'
  import Diagrams from './lib/screens/Diagrams.svelte'
  import Git from './lib/screens/Git.svelte'
  import Home from './lib/screens/Home.svelte'
  import Packs from './lib/screens/Packs.svelte'
  import Preview from './lib/screens/Preview.svelte'
  import { applyPalette } from './lib/theme/themes'

  const screens = { home: Home, code: Code, data: Data, diagrams: Diagrams, preview: Preview, git: Git, packs: Packs }
  const Current = $derived(screens[app.screen])

  $effect.pre(() => applyPalette(currentPalette()))

  onMount(() => {
    if (isTauri()) refreshExtensions()
  })

  function shortcut(e: KeyboardEvent) {
    if (!e.ctrlKey || e.altKey || e.shiftKey) return
    const tool = tools[Number(e.key) - 1]
    if (e.key === '0') go('home')
    else if (tool) go(tool.screen)
    else return
    e.preventDefault()
  }
</script>

<svelte:window onkeydown={shortcut} onfocus={refresh} />

<Current />
<Menu />
<Dialog />
