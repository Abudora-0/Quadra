<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { open } from '@tauri-apps/plugin-dialog'
  import { onMount } from 'svelte'
  import { chooseEngine, data, login } from '../data.svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { go } from '../nav.svelte'
  import {
    cancelInstall,
    detectInstalls,
    installPack,
    megabytes,
    packs,
    packStatus,
    readableSize,
    refreshPacks,
    removePack,
    setPackOptions,
    setPacksDir,
    sizeParts,
    stopUsing,
    useExisting,
  } from '../packs.svelte'
  import { ask } from '../ui/prompts.svelte'
  import Glyph from '../ui/Glyph.svelte'
  import LanguageIcon from '../ui/LanguageIcon.svelte'
  import ExtensionList from '../ui/ExtensionList.svelte'
  import { refreshExtensions } from '../extensions.svelte'
  import Toggle from '../ui/Toggle.svelte'

  interface Row {
    id: string
    name: string
    note: string
    dot: string
    /** Language whose logo is shown */
    icon?: string
    /** Or the name of a drawn logo */
    glyph?: string
    status?: string
    /** Comes with Quadra, nothing to download */
    included?: boolean
    /** Nothing to install, the button goes to where it is used */
    connect?: () => void
  }

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Languages',
      rows: [
        { id: 'python', icon: 'Python', name: 'Python 3.14', note: 'python.org', dot: '#7BE08A' },
        { id: 'gcc', icon: 'C++', name: 'GCC 13 (MinGW)', note: 'C and C++', dot: '#6C8CFF' },
        { id: 'dotnet', icon: 'C#', name: '.NET 10 SDK', note: 'C#', dot: '#B48CFF' },
        { id: 'jdk', icon: 'Java', name: 'JDK 21', note: 'Java', dot: '#FF7A6B' },
        { id: 'node', icon: 'JavaScript', name: 'Node 26', note: 'JavaScript', dot: '#F5D547' },
        { id: 'typescript', icon: 'TypeScript', name: 'TypeScript 7', note: 'runs on Node', dot: '#35B6F2' },
        { id: 'php', icon: 'PHP', name: 'PHP 8.3', note: 'php.net', dot: '#8E96FF' },
      ],
    },
    {
      title: 'Databases',
      rows: [
        { id: 'mariadb', name: 'MariaDB 11.8', note: 'MySQL compatible', glyph: 'mysql', dot: '#5CC8E0' },
        { id: 'mongodb', name: 'MongoDB 8.0', note: 'needs a CPU with AVX', glyph: 'mongodb', dot: '#5EDC8A' },
        { id: 'sqlite', name: 'SQLite', note: 'no pack needed', glyph: 'sqlite', dot: '#8FB4E8', status: 'Built in', included: true },
        {
          id: 'mssql',
          name: 'SQL Server',
          glyph: 'mssql',
          note: 'bring your own server',
          dot: '#FF6B6B',
          status: 'Connect only',
          connect: openSqlServer,
        },
      ],
    },
    {
      title: 'Tools',
      rows: [{ id: 'drawio', name: 'Diagram editor', note: 'draw.io, open source', glyph: 'diagram', dot: '#F5B93A', status: 'Built in', included: true }],
    },
  ]

  interface View {
    status: string
    tone?: 'good' | 'found'
    size?: string
    button: string
    primary?: boolean
    hint?: string
    action?: () => void
  }

  const overview = $derived(packs.overview)
  const installedCount = $derived(overview?.packs.filter((pack) => pack.installed).length ?? 0)
  const total = $derived((overview?.app_bytes ?? 0) + (overview?.packs_bytes ?? 0))
  // The bar is full at 1 GB, or at the total once that is bigger
  const scale = $derived(Math.max(total, 1_000_000_000))

  let problem = $state('')
  let moving = $state(false)

  function refresh() {
    refreshPacks()
    refreshExtensions()
    detectInstalls()
  }

  onMount(() => {
    if (isTauri()) refresh()
  })

  function view(row: Row): View {
    const pack = packStatus(row.id)
    const found = packs.found[row.id]

    if (row.connect) return { status: row.status ?? '', button: 'Connect', action: row.connect }

    // Comes with Quadra, or the pack list has not arrived yet
    if (!pack) {
      return {
        status: found ? `Found ${found.version} on this PC` : (row.status ?? ''),
        tone: found ? 'found' : undefined,
        button: row.included ? 'Included' : 'Install',
        hint: found?.path,
      }
    }

    const download = `${megabytes(pack.download_bytes)} MB`
    if (packs.installing === row.id) {
      const progress = packs.progress
      const downloading = !progress || progress.stage === 'download'
      const percent = progress ? Math.round((progress.done / progress.total) * 100) : 0
      return {
        status: downloading ? `Downloading ${percent}%` : progress.stage === 'verify' ? 'Checking' : 'Unpacking',
        size: download,
        button: 'Cancel',
        action: downloading ? cancelInstall : undefined,
      }
    }
    if (pack.external) {
      return {
        status: 'Using existing install',
        tone: 'good',
        size: '0 MB',
        button: 'Stop using',
        hint: pack.external.path,
        action: () => stopUsing(row.id),
      }
    }
    if (pack.installed) {
      return {
        status: 'Installed',
        tone: 'good',
        size: `${megabytes(pack.disk_bytes)} MB`,
        button: 'Remove',
        action: () => confirmRemove(row, pack.disk_bytes),
      }
    }
    if (found) {
      return {
        status: `Found ${found.version} on this PC`,
        tone: 'found',
        size: download,
        button: 'Use existing',
        hint: found.path,
        action: () => useExisting(row.id),
      }
    }
    return {
      status: 'Not installed',
      size: download,
      button: 'Install',
      primary: true,
      action: packs.installing ? undefined : () => installPack(row.id),
    }
  }

  function openSqlServer() {
    chooseEngine('mssql')
    go('data')
    login.open = !data.connected
  }

  function confirmRemove(row: Row, bytes: number) {
    ask({
      title: `Remove ${row.name}`,
      text:
        `This frees ${megabytes(bytes)} MB. ` +
        (row.id === 'mariadb'
          ? 'Your MySQL databases are kept.'
          : row.id === 'mongodb'
            ? 'Your MongoDB databases are kept.'
            : 'Your own files are not touched.'),
      confirm: 'Remove',
      danger: true,
      submit: () => removePack(row.id),
    })
  }

  async function change(action: () => Promise<void>) {
    problem = ''
    try {
      await action()
    } catch (error) {
      problem = String(error)
    }
  }

  async function move(path: string | null) {
    moving = true
    await change(() => setPacksDir(path))
    moving = false
  }

  async function chooseFolder() {
    const picked = await open({ directory: true, title: 'Choose where packs are installed' })
    if (picked) await move(picked)
  }

  async function togglePortable(on: boolean) {
    if (!overview) return
    if (on && overview.custom_dir) {
      const accepted = await ask({
        title: 'Turn on portable mode',
        text: 'Portable mode keeps packs inside the Quadra folder, so they will be moved back there.',
        confirm: 'Move and turn on',
      })
      if (!accepted) return
      await move(null)
      if (problem) return
    }
    await change(() => setPackOptions(overview.use_existing, on))
  }
</script>

<svelte:window onfocus={() => isTauri() && refresh()} />

<ToolFrame
  statusLeft="Packs are checked against the publisher's checksum before use"
  statusCenter={overview ? `${installedCount} installed` : ''}
>
  <main>
    <div class="list">
      <h1>Packs</h1>
      <p class="intro">Install only what you use. Each pack comes from the official source, and nothing touches PATH or needs admin rights.</p>

      {#each groups as group}
        <h2 class="label">{group.title}</h2>
        <ul class="cards">
          {#each group.rows as row}
            {@const item = view(row)}
            <li aria-label={row.name} class:busy={packs.installing === row.id} style:--tone={row.dot}>
              <div class="top">
                <span class="logo">
                  {#if row.icon}
                    <LanguageIcon name={row.icon} size={24} />
                  {:else}
                    <Glyph name={row.glyph ?? '_file'} size={24} />
                  {/if}
                </span>
                <div class="what">
                  <span class="name">{row.name}</span>
                  <span class="about">{row.note}</span>
                </div>
                <span class="size">{item.size ?? ''}</span>
              </div>
              {#if packs.installing === row.id && packs.progress}
                <div class="progress"><span style:width="{(packs.progress.done / packs.progress.total) * 100}%"></span></div>
              {/if}
              <div class="bottom">
                <span class="status {item.tone ?? ''}" title={item.hint}>
                  {#if item.tone}<i class="light"></i>{/if}{item.status}
                </span>
                <button
                  class="btn"
                  class:primary={item.primary}
                  disabled={!item.action}
                  aria-label="{item.button} {row.name}"
                  onclick={item.action}>{item.button}</button
                >
              </div>
              {#if packs.errors[row.id]}
                <p class="error" role="alert">{packs.errors[row.id]}</p>
              {/if}
            </li>
          {/each}
        </ul>
      {/each}

      <h2 class="label">Extensions</h2>
      <ExtensionList />
    </div>

    {#if overview}
      <aside aria-label="Storage and options">
        <section>
          <div class="label">Storage used</div>
          <div class="total">{sizeParts(total)[0]}<small> {sizeParts(total)[1]}</small></div>
          <div class="bar">
            <span class="app" style:width="{(overview.app_bytes / scale) * 100}%"></span>
            <span class="packs" style:width="{(overview.packs_bytes / scale) * 100}%"></span>
          </div>
          <div class="legend">
            <span><i class="app"></i>App {readableSize(overview.app_bytes)}</span>
            <span><i class="packs"></i>Packs {readableSize(overview.packs_bytes)}</span>
          </div>
        </section>

        <section class="options">
          <div class="option">
            <div>
              <strong>Use existing installs</strong>
              <span>{overview.portable ? 'Off in portable mode' : 'Detect Java, Python and others'}</span>
            </div>
            <Toggle
              label="Use existing installs"
              on={overview.use_existing && !overview.portable}
              disabled={overview.portable}
              onchange={(on) => change(() => setPackOptions(on, overview.portable))}
            />
          </div>
          <div class="option">
            <div>
              <strong>Portable mode</strong>
              <span>Keep everything on a USB drive</span>
            </div>
            <Toggle label="Portable mode" on={overview.portable} disabled={moving} onchange={togglePortable} />
          </div>
        </section>

        <section>
          <div class="label">Install folder</div>
          <div class="path">{overview.dir}</div>
          <div class="buttons">
            <button
              class="btn"
              disabled={moving || overview.portable || !!packs.installing}
              title={overview.portable ? 'Portable mode keeps packs inside the Quadra folder' : undefined}
              onclick={chooseFolder}
            >
              {moving ? 'Moving packs...' : 'Change folder'}
            </button>
            {#if overview.custom_dir}
              <button class="btn" disabled={moving || !!packs.installing} onclick={() => move(null)}>Use default</button>
            {/if}
          </div>
          {#if problem}<p class="error" role="alert">{problem}</p>{/if}
        </section>
      </aside>
    {/if}
  </main>
</ToolFrame>

<style>
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 28px;
    padding: 0 28px 0 32px;
  }
  .list {
    flex: 1;
    min-width: 0;
    overflow: auto;
    padding: 22px 0 18px;
  }
  h1 {
    margin: 0;
    font-size: 30px;
    line-height: 36px;
  }
  .intro {
    margin: 4px 0 2px;
    font-size: 13px;
    color: var(--muted);
  }
  h2 {
    display: flex;
    align-items: center;
    margin: 26px 0 12px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
    gap: 12px;
  }
  li {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--panel);
    transition: border-color 0.12s;
  }
  li:hover {
    border-color: var(--border-strong);
  }
  li.busy {
    border-color: var(--accent);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  /* The logo sits in a tile that carries the colour of its language */
  .logo {
    width: 46px;
    height: 46px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 13px;
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) 14%, var(--raised));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 28%, transparent);
  }
  :global(:root[data-theme='light']) .logo {
    color: color-mix(in srgb, var(--tone) 45%, #000);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .name {
    font-size: 15px;
    font-weight: 600;
  }
  .about {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    color: var(--muted);
  }
  .size {
    flex: none;
    font: 12px var(--mono);
    color: var(--soft);
  }
  .bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 34px;
  }
  .status {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 7px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    color: var(--muted);
  }
  .light {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: currentColor;
  }
  .status.good {
    color: var(--syn-string);
  }
  .status.found {
    color: var(--syn-function);
  }
  li .btn {
    flex: none;
    min-width: 108px;
  }
  .progress {
    height: 4px;
    margin-top: -4px;
    border-radius: 2px;
    background: var(--raised);
    overflow: hidden;
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .error {
    margin: 0;
    font-size: 12px;
    color: var(--danger);
    user-select: text;
  }

  aside {
    width: 290px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 14px;
    overflow: auto;
    padding: 28px 0 18px;
  }
  section {
    flex: none;
    padding: 16px 18px;
    border-radius: 18px;
    border: 1px solid var(--border);
    background: var(--panel);
  }
  .total {
    margin: 4px 0 10px;
    font-size: 38px;
    line-height: 44px;
    font-weight: 700;
  }
  small {
    font-size: 16px;
    font-weight: 500;
    color: var(--muted);
  }
  .bar {
    height: 10px;
    display: flex;
    border-radius: 5px;
    background: var(--raised);
    overflow: hidden;
  }
  .app {
    background: var(--text);
  }
  .packs {
    background: var(--accent);
  }
  .legend {
    display: flex;
    justify-content: space-between;
    margin-top: 10px;
    font-size: 12px;
    color: var(--soft);
  }
  i {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 2px;
  }
  .options {
    padding-block: 2px;
  }
  .option {
    min-height: 58px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .option + .option {
    border-top: 1px solid var(--border);
  }
  .option strong {
    display: block;
    font-weight: 600;
  }
  .option div span {
    font-size: 12px;
    color: var(--muted);
  }
  .path {
    margin: 6px 0 10px;
    font: 12px/18px var(--mono);
    overflow-wrap: anywhere;
    user-select: text;
  }
  .buttons {
    display: flex;
    gap: 8px;
  }
  .buttons .btn {
    height: 32px;
  }
  section .error {
    padding: 8px 0 0;
  }
</style>
