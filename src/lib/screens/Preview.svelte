<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { onMount, untrack } from 'svelte'
  import { api } from '../api'
  import { chooseFolder, hasProject, newEntry, parentOf } from '../code/actions'
  import CodeEditor from '../code/CodeEditor.svelte'
  import { createWebsite } from '../code/templates'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { detectInstalls, packReady, packs, refreshPacks } from '../packs.svelte'
  import Console from '../preview/Console.svelte'
  import PackCard from '../ui/PackCard.svelte'
  import {
    addLog,
    arrived,
    back,
    chooseFirstPage,
    filePath,
    forProject,
    isPage,
    isWebFile,
    preview,
    show,
    sizes,
    urlPath,
    type Size,
  } from '../preview.svelte'
  import { allFiles, flushAll, initProject, openFile, project, report } from '../project.svelte'
  import { dialog } from '../ui/prompts.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
  import Icon from '../ui/Icon.svelte'
  import { reveal } from '../ui/reveal'

  let ready = $state(false)
  let frame = $state<HTMLIFrameElement>()
  let stageWidth = $state(0)
  let stageHeight = $state(0)
  let reloadTimer: ReturnType<typeof setTimeout> | undefined
  let reloading = false
  // Saved again while reloading, so one more reload is due
  let stale = false

  // The home page first, then the rest of the top folder, then subfolders
  const rank = (path: string) => (/^index\./.test(path) ? 0 : path.includes('/') ? 2 : 1)
  const files = $derived(
    allFiles()
      .filter((file) => isWebFile(file.path))
      .sort((a, b) => rank(a.path) - rank(b.path)),
  )
  const editing = $derived(project.active && isWebFile(project.active) ? project.active : null)
  const needsPhp = $derived(
    /\.php$/i.test(filePath(preview.address)) && !!packs.overview && !packReady('php'),
  )
  const origin = $derived(`http://localhost:${preview.port}`)

  // Desktop is at least 1024 wide, so desktop layouts apply even in a small window.
  // Wider than the space for it, the page is shrunk to fit.
  const width = $derived(preview.size === 'Desktop' ? Math.max(stageWidth, sizes.Desktop) : sizes[preview.size])
  const scale = $derived(stageWidth ? Math.min(1, stageWidth / width) : 1)
  const height = $derived(Math.round(stageHeight / scale))

  onMount(() => {
    if (!isTauri()) return
    // Coming back to this screen, carry on from the page that was showing
    preview.src = preview.address
    initProject().then(() => (ready = true))
    refreshPacks()
    detectInstalls()
    return () => clearTimeout(reloadTimer)
  })

  // Serve whichever project is open
  $effect(() => {
    const root = project.root
    if (!ready || !root) return
    untrack(async () => {
      forProject(root)
      try {
        preview.port = await api.startPreview(root)
      } catch (error) {
        report(error)
        return
      }
      chooseFirstPage()
      const active = project.active
      // Show the page's own source beside it, rather than a file the preview cannot use
      if (!active || !isWebFile(active)) {
        const page = filePath(preview.src)
        if (page) openFile(page)
      }
    })
  })

  // Opening a page in the editor shows it
  $effect(() => {
    const active = project.active
    if (!preview.port || !active) return
    untrack(() => {
      if (active === preview.followed) return
      preview.followed = active
      if (isPage(active) && filePath(preview.address) !== active) show(urlPath(active))
    })
  })

  // Reload after every save
  let seen = `${project.saves} ${project.version}`
  $effect(() => {
    const now = `${project.saves} ${project.version}`
    if (now === seen) return
    seen = now
    untrack(() => (preview.src ? reload() : chooseFirstPage()))
  })

  /** Ask the page to reload itself, which keeps the scroll position. */
  function reload() {
    if (reloading) {
      stale = true
      return
    }
    clearTimeout(reloadTimer)
    frame?.contentWindow?.postMessage({ quadra: 'reload' }, origin)
    // Something like an image has no script to answer, so it gets a fresh frame
    reloadTimer = setTimeout(() => show(preview.address), 300)
  }

  /** The reload has arrived, or is not going to. */
  function reloaded() {
    if (!reloading) return
    reloading = false
    clearTimeout(reloadTimer)
    if (stale) {
      stale = false
      reload()
    }
  }

  function message(e: MessageEvent) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== origin || !e.data?.quadra) return
    const { type, path, level, text, url, line } = e.data
    if (type === 'reloading') {
      reloading = true
      clearTimeout(reloadTimer)
      // A slow page is waited for. PHP is stopped after 30 s.
      reloadTimer = setTimeout(reloaded, 35_000)
    } else if (type === 'page') {
      clearTimeout(reloadTimer)
      preview.logs = []
      reloaded()
    } else if (type === 'address') arrived(String(path))
    else if (type === 'log') addLog(level, String(text), String(url), line)
  }

  function openInBrowser() {
    api.openInBrowser(preview.address).catch(report)
  }

  const newFile = () => newEntry(project.active ? parentOf(project.active) : '', false)

  function step(by: number) {
    if (!files.length) return
    const index = files.findIndex((file) => file.path === project.active)
    openFile(files[(index + by + files.length) % files.length].path)
  }

  function shortcuts(e: KeyboardEvent) {
    if (dialog.question) return
    const key = e.key.toLowerCase()
    // Always taken here, or WebView2 would reload the whole app
    if (e.key === 'F5' || (e.ctrlKey && key === 'r')) {
      if (preview.src) reload()
    } else if (!e.ctrlKey || e.altKey) return
    else if (key === 'tab') step(e.shiftKey ? -1 : 1)
    else if (key === 's') flushAll()
    else if (key === 'n' && hasProject()) newFile()
    else if (key === 'o') chooseFolder()
    else return
    e.preventDefault()
  }
</script>

<svelte:window onkeydowncapture={shortcuts} onmessage={message} />

<ToolFrame
  statusLeft="Built-in static server, no pack needed"
  statusCenter={preview.src && stageWidth
    ? `${width} by ${height}${scale < 1 ? `, shown at ${Math.round(scale * 100)}%` : ''}`
    : ''}
>
  {#snippet center()}
    <span class="live" data-tauri-drag-region><span class="pulse"></span>Live, reloads as you type</span>
  {/snippet}

  {#snippet actions()}
    <button class="btn" disabled={!preview.src} onclick={openInBrowser}>Open in browser</button>
    <button class="btn primary" disabled={!preview.src} onclick={reload} title="Reload (F5)">Reload</button>
  {/snippet}

  <section class="source">
    <div class="tabs">
      <div class="scroller" role="tablist" aria-label="Web files">
        {#each files as file (file.path)}
          <button
              role="tab"
              aria-selected={file.path === project.active}
              title={file.path}
              onclick={() => openFile(file.path)}
              {@attach reveal(file.path === project.active)}
            >
            {file.path}
          </button>
        {/each}
      </div>
      <button class="add" aria-label="New file" title="New file (Ctrl+N)" disabled={!hasProject()} onclick={newFile}>
        <Icon name="newFile" size={16} />
      </button>
    </div>

    {#if project.error}
      <div class="error" role="alert">
        <span>{project.error}</span>
        <button aria-label="Dismiss" onclick={() => (project.error = '')}><Icon name="close" size={12} /></button>
      </div>
    {/if}

    <div class="editor">
      {#if editing}
        <CodeEditor />
      {:else}
        <EmptyState icon="code" title="No web file open" text="Pick a tab above, start a small web page, or open another folder.">
          <button class="btn primary" disabled={!hasProject()} onclick={createWebsite}>Create a web page</button>
          <button class="btn" onclick={chooseFolder}>Open folder</button>
        </EmptyState>
      {/if}
    </div>

    <div class="foot">
      <span>{project.unsaved ? 'Saving' : 'Saved'}, {files.length} {files.length === 1 ? 'file' : 'files'}</span>
      {#if preview.port}<span>Port {preview.port}</span>{/if}
    </div>
  </section>

  <section class="browser" aria-label="Preview">
    <div class="address">
      <button class="nav" aria-label="Back" title="Back" disabled={preview.trail.length < 2} onclick={back}>
        <Icon name="back" size={18} />
      </button>
      <button class="nav" aria-label="Refresh" title="Refresh" disabled={!preview.src} onclick={reload}>
        <Icon name="refresh" size={18} />
      </button>
      <div class="url" title={preview.address}>
        {#if preview.src}localhost:{preview.port}<span>{preview.address}</span>{:else}No page yet{/if}
      </div>
      <div class="sizes" role="group" aria-label="Device size">
        {#each Object.keys(sizes) as item}
          <button aria-pressed={item === preview.size} onclick={() => (preview.size = item as Size)}>{item}</button>
        {/each}
      </div>
    </div>

    <div class="stage" class:device={preview.size !== 'Desktop'} bind:clientWidth={stageWidth} bind:clientHeight={stageHeight}>
      {#if needsPhp}
        <PackCard id="php" title="PHP 8.3 is needed to show this page" />
      {:else if preview.src && preview.port}
        <div class="viewport" style:width="{width * scale}px">
          {#key `${preview.frame} ${preview.port}`}
            <!-- No top navigation or popups: a page cannot take over Quadra's window -->
            <iframe
              bind:this={frame}
              onload={reloaded}
              title="Page preview"
              src="{origin}{preview.src}"
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"
              style:width="{width}px"
              style:height="{height}px"
              style:transform="scale({scale})"
            ></iframe>
          {/key}
        </div>
      {:else}
        <p>Create or open an HTML or PHP page to see it here.</p>
      {/if}
    </div>

    <Console />
  </section>
</ToolFrame>

<style>
  .live {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: var(--soft);
    white-space: nowrap;
  }
  .pulse {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #5fd07a;
  }
  section {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .source {
    width: clamp(360px, 36%, 480px);
    flex: none;
    background: var(--editor);
    border-right: 1px solid var(--border);
  }
  .tabs {
    height: 40px;
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 4px;
    padding: 0 8px 0 12px;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  .scroller {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 2px;
    overflow: auto hidden;
  }
  .scroller::-webkit-scrollbar {
    height: 4px;
  }
  [role='tab'] {
    height: 38px;
    flex: none;
    padding: 0 14px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
  }
  [role='tab'][aria-selected='true'] {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  [role='tab']:focus-visible {
    outline-offset: -3px;
  }
  .add,
  .error button {
    width: 28px;
    height: 28px;
    flex: none;
    margin-bottom: 5px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    display: grid;
    place-items: center;
  }
  .add:hover:enabled {
    background: var(--raised);
    color: var(--text);
  }
  .error {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--raised);
    font-size: 13px;
    color: var(--danger);
    user-select: text;
  }
  .error button {
    margin: 0;
  }
  .editor {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .foot {
    height: 36px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 14px;
    border-top: 1px solid var(--border);
    background: var(--panel);
    font-size: 12px;
    color: var(--soft);
  }
  .browser {
    flex: 1;
    padding: 0 16px 16px;
    background: var(--panel);
  }
  .address {
    height: 48px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .nav {
    width: 30px;
    height: 30px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--soft);
    display: grid;
    place-items: center;
  }
  .nav:hover:enabled {
    background: var(--raised);
    color: var(--text);
  }
  .url {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 12px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--bg);
    font-size: 13px;
    line-height: 30px;
    color: var(--soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: text;
  }
  .url span {
    color: var(--text);
  }
  .sizes {
    display: flex;
    flex: none;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    overflow: hidden;
  }
  .sizes button {
    height: 30px;
    padding: 0 11px;
    border: 0;
    background: transparent;
    font-size: 12px;
  }
  .sizes button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--bg);
    font-weight: 700;
  }
  .sizes button:focus-visible {
    outline-offset: -3px;
  }
  .stage {
    flex: 1;
    min-height: 0;
    display: flex;
    justify-content: center;
    align-items: center;
    overflow: hidden;
    border-radius: 14px 14px 0 0;
    background: #f4f4f5;
  }
  /* Around a tablet or phone, so the edges of the screen are clear */
  .stage.device {
    background: #c9cacd;
  }
  .stage p {
    margin: 0;
    padding: 24px;
    font-size: 13px;
    color: #4b4f55;
    text-align: center;
  }
  .viewport {
    height: 100%;
    flex: none;
    overflow: hidden;
    background: #fff;
  }
  .device .viewport {
    box-shadow: 0 4px 24px #0004;
  }
  iframe {
    border: 0;
    transform-origin: 0 0;
    display: block;
  }
</style>
