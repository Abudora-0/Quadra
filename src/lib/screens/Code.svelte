<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { onMount } from 'svelte'
  import { chooseFolder, hasProject, newEntry, parentOf } from '../code/actions'
  import CodeEditor from '../code/CodeEditor.svelte'
  import DebugPanel from '../code/DebugPanel.svelte'
  import { canDebug } from '../editor/breakpoints'
  import ExportDialog from '../code/ExportDialog.svelte'
  import FileTree from '../code/FileTree.svelte'
  import FindDialog from '../code/FindDialog.svelte'
  import { terminal } from '../terminal.svelte'
  import { finder, openFinder } from '../code/finder.svelte'
  import OutputPanel from '../code/OutputPanel.svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { app, go, setLanguage } from '../nav.svelte'
  import { megabytes, packInfo, packStatus } from '../packs.svelte'
  import { allFiles, closeTab, flushAll, initProject, openFile, project } from '../project.svelte'
  import { canRun, run, start, step as debugStep, stop } from '../run.svelte'
  import { newFromTemplate, templatesFor } from '../code/templates'
  import { languageFor, languages, type Language } from '../theme/themes'
  import { dialog } from '../ui/prompts.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
  import Icon from '../ui/Icon.svelte'
  import { reveal } from '../ui/reveal'
  import LanguageIcon from '../ui/LanguageIcon.svelte'

  /** The file being exported as an image, while the dialog is open */
  let exporting = $state<string | null>(null)

  const language = $derived(app.language)
  const runnable = $derived(canRun(project.active))
  // A web page is not run, it is shown in the live preview
  const webPage = $derived(/\.(html?|ejs|css)$/i.test(project.active ?? ''))
  // SQL runs against a database, which lives on the Data screen
  const query = $derived(/\.sql$/i.test(project.active ?? ''))
  const play = () => (webPage ? go('preview') : query ? go('data') : start())
  const debuggable = $derived(canDebug(project.active))
  const debug = () => debuggable && start(project.active, true)

  function describe(id: string) {
    const pack = packStatus(id)
    const { name } = packInfo[id]
    if (!pack) return `${name} pack`
    if (pack.external) return `${name.split(' ')[0]} ${pack.external.version} on this PC`
    return pack.installed ? `${name} pack, ${megabytes(pack.disk_bytes)} MB` : `${name} pack, not installed`
  }
  const packLabel = $derived(language.packs.map(describe).join('  ·  ') || 'No pack needed')

  onMount(() => {
    if (isTauri()) initProject()
  })

  const speaks = (path: string, item: Language) => languageFor(path)?.name === item.name

  /** Retint, and show a file in that language if the project has one. */
  function chooseLanguage(item: Language) {
    setLanguage(item.name)
    const path =
      (project.active && speaks(project.active, item) ? project.active : undefined) ??
      project.tabs.find((tab) => speaks(tab, item)) ??
      allFiles().find((file) => speaks(file.path, item))?.path
    if (path) openFile(path)
    else project.active = null
  }

  const newFile = () => newEntry(project.active ? parentOf(project.active) : '', false)

  function step(by: number) {
    const count = project.tabs.length
    if (!count) return
    const index = project.active ? project.tabs.indexOf(project.active) : 0
    openFile(project.tabs[(index + by + count) % count])
  }

  function shortcuts(e: KeyboardEvent) {
    if (dialog.question || exporting || finder.mode) return
    const key = e.key.toLowerCase()
    if (e.key === 'F5') {
      if (e.shiftKey) stop()
      else if (run.paused) debugStep('continue')
      else play()
    } else if (e.key === 'F6') debug()
    else if (e.key === 'F10' && run.paused) debugStep('over')
    else if (e.key === 'F11' && run.paused) debugStep(e.shiftKey ? 'out' : 'into')
    else if (!e.ctrlKey || e.altKey) return
    else if (key === 'tab') step(e.shiftKey ? -1 : 1)
    else if (key === 's') flushAll()
    else if (key === '`') terminal.wake++
    else if (key === 'p' && !e.shiftKey && hasProject()) openFinder('files')
    else if (key === 'f' && e.shiftKey && hasProject()) openFinder('search')
    else if (key === 'n' && hasProject()) newFile()
    else if (key === 'o') chooseFolder()
    else if (key === 'w' && project.active) closeTab(project.active)
    else return
    e.preventDefault()
  }
</script>

<!-- Capture phase, so the editor does not use these keys first -->
<svelte:window onkeydowncapture={shortcuts} />

<ToolFrame
  statusLeft={packLabel}
  statusCenter={project.active ? `Ln ${project.cursor.line}, Col ${project.cursor.column}  ·  UTF-8` : ''}
>
  {#snippet center()}
    <div class="seg" role="group" aria-label="Language">
      {#each languages as item}
        <button
          class="chip"
          style:--tone={item.theme.accent}
          aria-pressed={item.name === language.name}
          title={item.name}
          onclick={() => chooseLanguage(item)}
        >
          <LanguageIcon name={item.name} size={17} /><span class="t">{item.name}</span>
        </button>
      {/each}
    </div>
  {/snippet}

  {#snippet actions()}
    <button class="btn" disabled={!run.running} onclick={stop} title="Stop (Shift+F5)">Stop</button>
    <button
      class="btn bug"
      aria-label="Debug"
      disabled={!debuggable || run.running}
      onclick={debug}
      title={debuggable ? 'Debug: run with breakpoints and step through (F6)' : 'Python, JavaScript, TypeScript, C and C++ files can be debugged'}
    >
      <Icon name="bug" size={17} />
    </button>
    <button
      class="btn primary"
      disabled={!webPage && !query && (!runnable || run.running)}
      onclick={play}
      title={webPage ? 'Open in Live preview (F5)' : query ? 'Open in Data (F5)' : runnable ? 'Run (F5)' : 'Open a code file to run it'}
    >
      <Icon name="play" size={12} />{webPage
        ? 'Preview'
        : query
          ? 'Open in Data'
          : run.compiling
            ? 'Building'
            : run.paused
              ? 'Paused'
              : run.running
              ? 'Running'
              : 'Run'}
    </button>
  {/snippet}

  <aside aria-label="Files">
    <FileTree />
    <div class="theme">
      <div class="label">Theme</div>
      <div class="theme-row">
        <span>{language.name}</span>
        <span class="swatches">
          <span style:background="var(--panel)"></span>
          <span style:background="var(--border-strong)"></span>
          <span style:background="var(--accent)"></span>
        </span>
      </div>
    </div>
  </aside>

  <main>
    <FindDialog />
    <div class="tabs" role="tablist" aria-label="Open files">
      {#each project.tabs as path (path)}
        <div class="tab" class:current={path === project.active} {@attach reveal(path === project.active)}>
          <button
            role="tab"
            aria-selected={path === project.active}
            title={path}
            onclick={() => openFile(path)}
            onauxclick={(e) => e.button === 1 && closeTab(path)}
          >
            {path.split('/').pop()}
          </button>
          <button class="close" aria-label="Close {path}" title="Close (Ctrl+W)" onclick={() => closeTab(path)}>
            <Icon name="close" size={12} />
          </button>
        </div>
      {/each}
    </div>

    {#if project.error}
      <div class="error" role="alert">
        <span>{project.error}</span>
        <button aria-label="Dismiss" onclick={() => (project.error = '')}><Icon name="close" size={12} /></button>
      </div>
    {/if}

    <div class="editor">
      {#if project.active}
        <CodeEditor />
        {#if run.debugging && run.running}
          <DebugPanel />
        {/if}
      {:else}
        <EmptyState icon="code" title="No {language.name} file open" text="Pick a file on the left, or start from a template.">
          {#each templatesFor(language) as template, index}
            <button
              class="btn"
              class:primary={index === 0}
              disabled={!hasProject()}
              onclick={() => newFromTemplate(language, template)}
            >
              {template}
            </button>
          {/each}
        </EmptyState>
      {/if}
    </div>

    <OutputPanel onexport={() => (exporting = project.active)} />
  </main>
</ToolFrame>

{#if exporting}
  <ExportDialog path={exporting} onclose={() => (exporting = null)} />
{/if}

<style>
  .bug {
    display: grid;
    place-items: center;
    padding: 0 10px;
  }
  aside {
    width: 232px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px 10px;
    background: var(--editor);
    border-right: 1px solid var(--border);
  }
  .theme {
    flex: none;
    padding: 12px 4px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--raised);
  }
  .theme .label {
    padding: 0 8px;
  }
  .theme-row {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    padding: 0 8px;
    font-size: 13px;
    font-weight: 600;
  }
  .swatches {
    display: flex;
    gap: 4px;
  }
  .swatches span {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    border: 1px solid var(--border-strong);
  }

  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--editor);
  }
  .tabs {
    height: 40px;
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    padding: 0 12px;
    overflow: auto hidden;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  .tabs::-webkit-scrollbar {
    height: 4px;
  }
  .tab {
    height: 38px;
    flex: none;
    display: flex;
    align-items: center;
    padding-right: 6px;
    border-bottom: 2px solid transparent;
    color: var(--muted);
  }
  .tab.current {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  .tab button {
    border: 0;
    background: transparent;
    font-size: 13px;
  }
  .tab [role='tab'] {
    height: 100%;
    padding: 0 6px 0 14px;
  }
  .tab [role='tab']:focus-visible {
    outline-offset: -3px;
  }
  .close,
  .error button {
    width: 20px;
    height: 20px;
    flex: none;
    padding: 0;
    border-radius: 5px;
    display: grid;
    place-items: center;
  }
  .close {
    opacity: 0;
  }
  .tab:hover .close,
  .tab.current .close,
  .close:focus-visible {
    opacity: 1;
  }
  .close:hover {
    background: var(--raised) !important;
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
    border: 0;
    background: transparent;
  }
  .editor {
    flex: 1;
    min-height: 0;
    display: flex;
  }
</style>
