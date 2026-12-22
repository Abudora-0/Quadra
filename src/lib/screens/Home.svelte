<script lang="ts">
  import { chooseEngine, engineId, loadPractice } from '../data.svelte'
  import { isDiagram } from '../diagrams/catalog'
  import { showType } from '../diagrams.svelte'
  import { practices } from '../data/practice'
  import TitleBar from '../frame/TitleBar.svelte'
  import { extensionTemplates } from '../extensions.svelte'
  import { memory } from '../memory.svelte'
  import { createFromExtension, createMern, createWebsite, newFromTemplate, templateNames, templatesFor, type Template } from '../code/templates'
  import { go, setLanguage, type Screen } from '../nav.svelte'
  import { packs, readableSize } from '../packs.svelte'
  import { initProject, openFile, openProject, project, report } from '../project.svelte'
  import { exercises } from '../exercises/exercises'
  import { solvedAnywhere } from '../practice.svelte'
  import { settings, type Recent } from '../settings.svelte'
  import { languageFor, languages } from '../theme/themes'
  import { showMenu } from '../ui/contextMenu.svelte'
  import Icon from '../ui/Icon.svelte'
  import FileIcon from '../ui/FileIcon.svelte'
  import LanguageIcon from '../ui/LanguageIcon.svelte'
  import ToolTile from '../ui/ToolTile.svelte'

  /** In the order of the logo's tiles */
  const tiles: { screen: Screen; title: string; text: string }[] = [
    { screen: 'code', title: 'Code', text: 'Python, C, C++, C#, Java, JavaScript, TypeScript, PHP' },
    { screen: 'data', title: 'Data', text: 'SQLite, MySQL, MongoDB and SQL Server' },
    { screen: 'diagrams', title: 'Diagrams', text: 'Flowchart, UML class, sequence, ER, DFD, use case' },
    { screen: 'preview', title: 'Live preview', text: 'HTML, CSS, JavaScript, PHP and EJS pages as you type' },
  ]

  function when(at: number) {
    const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
    const days = Math.round((day(new Date()) - day(new Date(at))) / 86_400_000)
    if (days === 0) return 'Today'
    if (days === 1) return 'Yesterday'
    const format: Intl.DateTimeFormatOptions = days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }
    return new Date(at).toLocaleDateString('en-GB', format)
  }

  async function reopen(item: Recent) {
    const query = /\.(sql|mongodb)$/i.test(item.path)
    // A query file opens with an engine that reads it
    if (/\.mongodb$/i.test(item.path)) chooseEngine('mongodb')
    else if (query && engineId() === 'mongodb') chooseEngine('sqlite')
    go(isDiagram(item.path) ? 'diagrams' : query ? 'data' : 'code')
    try {
      await initProject()
      if (project.root !== item.root) await openProject(item.root)
      if (project.root === item.root) await openFile(item.path)
    } catch (error) {
      report(error)
    }
  }

  const packSummary = $derived.by(() => {
    const list = packs.overview?.packs ?? []
    const installed = list.filter((pack) => pack.installed)
    if (!installed.length) return list.some((pack) => pack.external) ? 'Using this PC\'s installs' : 'No packs yet'
    const size = installed.reduce((total, pack) => total + pack.disk_bytes, 0)
    return `${installed.length} ${installed.length === 1 ? 'pack' : 'packs'}, ${readableSize(size)}`
  })

  async function newErDiagram() {
    await initProject()
    await showType('er')
    go('diagrams')
  }

  function pickPractice(event: MouseEvent) {
    showMenu(
      event,
      practices.map((practice) => ({
        label: practice.name,
        run: async () => {
          chooseEngine('sqlite')
          go('data')
          await initProject()
          await loadPractice(practice)
        },
      })),
    )
  }

  async function newWebsite() {
    go('preview')
    await initProject()
    await createWebsite()
  }

  async function newMern() {
    go('code')
    await initProject()
    setLanguage('JavaScript')
    await createMern()
  }

  async function newFromExtension(name: string, files: Record<string, string>) {
    go('code')
    await initProject()
    await createFromExtension(name, files)
  }

  /** A new blank program in one click */
  async function start(language: (typeof languages)[number]) {
    go('code')
    await initProject()
    setLanguage(language.name)
    newFromTemplate(language, 'Blank script')
  }

  /** Ask which language, then make the file. */
  function pickLanguage(event: MouseEvent, template: Template) {
    showMenu(
      event,
      languages
        .filter((language) => templatesFor(language).includes(template))
        .map((language) => ({
          label: language.name,
          run: async () => {
            go('code')
            await initProject()
            setLanguage(language.name)
            newFromTemplate(language, template)
          },
        })),
    )
  }
</script>

<TitleBar>
  {#snippet actions()}
    <button class="btn" onclick={() => go('git')}><Icon name="branch" size={16} />Git</button>
    <button class="btn" onclick={() => go('packs')}><Icon name="box" size={16} />Packs</button>
    <button class="btn" onclick={() => go('settings')} aria-label="Settings" title="Settings (Ctrl+,)">
      <Icon name="sliders" size={16} />
    </button>
  {/snippet}
</TitleBar>

<main>
  <div class="layout">
    <section>
      <h1>What are you working on?</h1>
      <p class="lead">Pick a tool, or jump back into a recent project.</p>
      <div class="tiles">
        {#each tiles as tile, i}
          <button class="tile" onclick={() => go(tile.screen)}>
            <ToolTile index={i} size={56} />
            <span>
              <span class="tile-title">{tile.title}</span>
              <span class="tile-text">{tile.text}</span>
            </span>
          </button>
        {/each}
      </div>

      <div class="label start-label">Start a new program</div>
      <div class="starts" role="group" aria-label="Start a new program">
        {#each languages as language}
          <button class="start" style:--tone={language.theme.accent} onclick={() => start(language)}>
            <LanguageIcon name={language.name} size={22} />
            <span>{language.name}</span>
          </button>
        {/each}
      </div>

      <button class="learn" onclick={() => go('practice')}>
        <span class="learn-icon"><Icon name="practice" size={24} /></span>
        <span class="learn-text">
          <span class="learn-title">Learn by doing</span>
          <span class="learn-sub">{exercises.length} small exercises in eight languages. {solvedAnywhere()} solved so far.</span>
        </span>
        <span class="link">Practice</span>
      </button>
    </section>

    <section class="side">
      <div class="card recent">
        <div class="label">Recent</div>
        {#each settings.recent as item (item.root + item.path)}
          <button class="item" onclick={() => reopen(item)}>
            <span class="kind"><FileIcon path={item.path} size={20} /></span>
            <span class="what">
              <span class="file">{item.path.split('/').pop()}</span>
              <span class="meta">{languageFor(item.path)?.name ?? 'File'}, {item.root.split(/[\\/]/).pop()}</span>
            </span>
            <span class="meta">{when(item.at)}</span>
          </button>
        {:else}
          <p>Files you open will show up here.</p>
        {/each}
      </div>

      <div class="card">
        <div class="label">Start from a template</div>
        <div class="templates">
          {#each templateNames as name}
            <button onclick={(e) => pickLanguage(e, name)}>{name}</button>
          {/each}
          <button onclick={newWebsite}>Static website</button>
          <button onclick={newMern}>MERN app</button>
          {#each extensionTemplates() as template}
            <button onclick={() => newFromExtension(template.name, template.files)}>{template.name}</button>
          {/each}
          <button onclick={pickPractice}>SQL practice database</button>
          <button onclick={newErDiagram}>ER diagram</button>
        </div>
      </div>

      <button class="card pc" onclick={() => go('packs')}>
        <span>
          <span class="pc-title">On this PC</span>
          <span class="pc-text">
            {packSummary}{#if memory.mb !== null}&nbsp; · &nbsp;RAM {memory.mb} MB{/if}
          </span>
        </span>
        <span class="link">Manage packs</span>
      </button>
    </section>
  </div>
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 36px 56px 32px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 700px) minmax(320px, 1fr);
    gap: 32px;
    max-width: 1280px;
    margin: 0 auto;
  }
  h1 {
    margin: 0;
    font-size: 48px;
    line-height: 52px;
    letter-spacing: -0.6px;
  }
  .lead {
    margin: 10px 0 24px;
    font-size: 16px;
    color: var(--muted);
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .tile {
    height: 104px;
    padding: 16px 20px;
    border-radius: 22px;
    border: 1px solid var(--border);
    background: var(--panel);
    text-align: left;
    display: flex;
    align-items: center;
    gap: 18px;
    transition:
      background-color 0.15s,
      border-color 0.15s,
      transform 0.15s;
  }
  .tile:hover {
    background: var(--raised);
    border-color: var(--border-strong);
    transform: translateY(-2px);
  }
  .tile:active {
    transform: translateY(0);
  }
  .tile-title {
    display: block;
    font-size: 20px;
    font-weight: 700;
  }
  .tile-text {
    display: block;
    margin-top: 4px;
    font-size: 13px;
    line-height: 19px;
    color: var(--muted);
  }

  .start-label {
    margin: 28px 0 12px;
  }
  .starts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
    gap: 10px;
  }
  .start {
    height: 46px;
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 0 14px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--panel);
    font-size: 14px;
    font-weight: 600;
    color: var(--soft);
    transition:
      background-color 0.12s,
      border-color 0.12s,
      color 0.12s;
  }
  .start :global(.glyph) {
    color: var(--tone);
  }
  :global(:root[data-theme='light']) .start :global(.glyph) {
    color: color-mix(in srgb, var(--tone) 50%, #000);
  }
  .start:hover {
    background: var(--raised);
    border-color: var(--border-strong);
    color: var(--text);
  }
  .learn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 16px;
    margin-top: 16px;
    padding: 16px 20px;
    border: 1px solid color-mix(in srgb, var(--tool-practice, #7be08a) 40%, var(--border));
    border-radius: 20px;
    background: color-mix(in srgb, #7be08a 8%, var(--panel));
    text-align: left;
    transition: filter 0.15s;
  }
  .learn:hover {
    filter: brightness(1.1);
  }
  .learn-icon {
    width: 46px;
    height: 46px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 14px;
    background: #7be08a;
    color: #14301b;
  }
  .learn-text {
    flex: 1;
    min-width: 0;
  }
  .learn-title {
    display: block;
    font-size: 16px;
    font-weight: 700;
  }
  .learn-sub {
    display: block;
    margin-top: 2px;
    font-size: 13px;
    color: var(--muted);
  }

  .side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .card {
    padding: 20px;
    border-radius: 28px;
    border: 1px solid var(--border);
    background: var(--panel);
  }
  .recent {
    min-height: 196px;
    display: flex;
    flex-direction: column;
  }
  .recent p {
    flex: 1;
    display: grid;
    place-items: center;
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }
  .item {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 52px;
    margin: 0 -8px;
    padding: 0 8px;
    border: 0;
    border-radius: 16px;
    background: transparent;
    text-align: left;
  }
  .item:hover {
    background: var(--raised);
  }
  .item:first-of-type {
    margin-top: 8px;
  }
  .kind {
    width: 20px;
    flex: none;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .what {
    flex: 1;
    min-width: 0;
  }
  .file {
    display: block;
    font-size: 15px;
    font-weight: 600;
  }
  .what .meta {
    display: block;
  }
  .meta {
    font-size: 12px;
    color: var(--muted);
  }
  .templates {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .templates button:hover:enabled {
    border-color: var(--accent);
  }
  .templates button {
    height: 34px;
    padding: 0 14px;
    border-radius: 17px;
    border: 1px solid var(--border-strong);
    background: var(--raised);
    font-size: 13px;
    font-weight: 500;
  }
  .pc {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    text-align: left;
    background: var(--raised);
    border-color: var(--border-strong);
    transition: filter 0.15s;
  }
  .pc:hover {
    filter: brightness(1.12);
  }
  .pc-title {
    display: block;
    font-size: 15px;
    font-weight: 600;
  }
  .pc-text {
    display: block;
    margin-top: 2px;
    font-size: 12px;
    color: var(--muted);
  }
  .link {
    font-size: 13px;
    font-weight: 600;
    color: var(--accent);
  }

  /* 768px laptop screens: tighten so Home fits without scrolling */
  @media (max-height: 760px) {
    main {
      padding: 24px 40px;
    }
    h1 {
      font-size: 38px;
      line-height: 44px;
    }
    .lead {
      margin: 6px 0 18px;
    }
    .tile {
      height: 88px;
    }
    .tile :global(svg) {
      width: 44px;
      height: 44px;
    }
    .recent {
      min-height: 140px;
    }
    .item {
      height: 44px;
    }
  }
  @media (max-height: 680px) {
    .start-label {
      margin-top: 16px;
    }
    .learn {
      margin-top: 10px;
      padding: 10px 16px;
    }
  }
</style>
