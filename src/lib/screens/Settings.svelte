<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { getVersion } from '@tauri-apps/api/app'
  import { onMount } from 'svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { FONT_SIZES, prefs, resetPrefs, setPref, type ThemeChoice } from '../prefs.svelte'
  import { api } from '../api'
  import Icon from '../ui/Icon.svelte'
  import { ask } from '../ui/prompts.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import UpdateCheck from '../ui/UpdateCheck.svelte'

  let version = $state('')
  onMount(async () => {
    if (isTauri()) version = await getVersion()
  })

  const themes: { id: ThemeChoice; title: string; text: string }[] = [
    { id: 'dark', title: 'Matte black', text: 'Easy on the eyes' },
    { id: 'light', title: 'Light', text: 'Bright rooms' },
    { id: 'system', title: 'Same as Windows', text: 'Follows your setting' },
  ]

  const shortcuts: { group: string; keys: [string, string][] }[] = [
    {
      group: 'Anywhere',
      keys: [
        ['Ctrl+0', 'Home'],
        ['Ctrl+1 to Ctrl+7', 'Code, Databases, Diagrams, Live preview, Git, Packs, Practice'],
        ['Ctrl+,', 'Settings'],
      ],
    },
    {
      group: 'Code',
      keys: [
        ['F5', 'Run, or continue when paused'],
        ['F6', 'Debug'],
        ['F9', 'Set or clear a breakpoint'],
        ['F10, F11, Shift+F11', 'Step over, into, out'],
        ['Ctrl+S', 'Save now (and tidy the file if that is on)'],
        ['Shift+Alt+F', 'Tidy the file'],
        ['Ctrl+P', 'Open a file by name'],
        ['Ctrl+Shift+F', 'Search in every file'],
        ['Ctrl+F', 'Find in this file'],
        ['Ctrl+Shift+[ and ]', 'Fold and unfold code'],
        ['Ctrl+`', 'Go to the terminal'],
      ],
    },
  ]

  let problem = $state('')

  /** A new issue on GitHub with the questions filled in. Nothing is sent until the user posts it there. */
  async function reportProblem() {
    const body = `**What I did**\n\n\n**What happened**\n\n\n**What I expected**\n\n\nQuadra ${version}`
    problem = ''
    try {
      await api.openReleasePage(`https://github.com/Abudora-0/Quadra/issues/new?body=${encodeURIComponent(body)}`)
    } catch (error) {
      problem = String(error)
    }
  }

  async function reset() {
    const yes = await ask({
      title: 'Reset all settings?',
      text: 'Theme, text size and the switches on this page go back to how they started. Your files are not touched.',
      confirm: 'Reset',
      danger: true,
    })
    if (yes) resetPrefs()
  }

  const step = (by: number) => setPref('fontSize', Math.min(FONT_SIZES.max, Math.max(FONT_SIZES.min, prefs.fontSize + by)))
</script>

<ToolFrame statusLeft="Everything stays on this PC. No accounts, no tracking.">
  <main>
    <div class="page">
      <h1>Settings</h1>
      <p class="intro">Changes apply straight away and are remembered.</p>

      <section aria-labelledby="look">
        <h2 id="look" class="label">Look</h2>
        <div class="themes" role="radiogroup" aria-label="Theme">
          {#each themes as theme}
            <button
              class="theme"
              role="radio"
              aria-checked={prefs.theme === theme.id}
              onclick={() => setPref('theme', theme.id)}
            >
              <span class="swatch {theme.id}" aria-hidden="true">
                <i></i><i></i><i></i>
              </span>
              <span class="name">{theme.title}</span>
              <span class="hint">{theme.text}</span>
            </button>
          {/each}
        </div>

        <div class="row">
          <div class="what">
            <strong>Editor text size</strong>
            <span>Applies to every file you open</span>
          </div>
          <div class="stepper" role="group" aria-label="Editor text size">
            <button aria-label="Smaller" disabled={prefs.fontSize <= FONT_SIZES.min} onclick={() => step(-1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" /></svg>
            </button>
            <output aria-live="polite">{prefs.fontSize} px</output>
            <button aria-label="Larger" disabled={prefs.fontSize >= FONT_SIZES.max} onclick={() => step(1)}>
              <Icon name="plus" />
            </button>
          </div>
        </div>
        <pre class="sample" style:font-size="{prefs.fontSize}px"><span class="kw">def</span> <span class="fn">hello</span>(name):
    <span class="kw">return</span> <span class="str">f"Hi, {'{'}name{'}'}"</span>  <span class="cm"># try the size</span></pre>
      </section>

      <section aria-labelledby="editing">
        <h2 id="editing" class="label">Editing</h2>
        <div class="row">
          <div class="what">
            <strong>Save as I type</strong>
            <span>Off means Ctrl+S saves. Running a file always saves first.</span>
          </div>
          <Toggle label="Save as I type" on={prefs.autosave} onchange={(on) => setPref('autosave', on)} />
        </div>
        <div class="row">
          <div class="what">
            <strong>Tidy the file when saving with Ctrl+S</strong>
            <span>Fixes indents and trailing spaces. Shift+Alt+F does it any time.</span>
          </div>
          <Toggle label="Tidy on save" on={prefs.formatOnSave} onchange={(on) => setPref('formatOnSave', on)} />
        </div>
        <div class="row">
          <div class="what">
            <strong>Underline mistakes while typing</strong>
            <span>Red marks on a missing bracket or quote, for Python, JavaScript, TypeScript, C, PHP, HTML and CSS</span>
          </div>
          <Toggle label="Underline mistakes" on={prefs.lint} onchange={(on) => setPref('lint', on)} />
        </div>
        <div class="row">
          <div class="what">
            <strong>Wrap long lines</strong>
            <span>Keeps text inside the editor instead of scrolling sideways</span>
          </div>
          <Toggle label="Wrap long lines" on={prefs.wrap} onchange={(on) => setPref('wrap', on)} />
        </div>
      </section>

      <section aria-labelledby="updates">
        <h2 id="updates" class="label">Updates</h2>
        <UpdateCheck {version} />
      </section>

      <section aria-labelledby="keys">
        <h2 id="keys" class="label">Keyboard shortcuts</h2>
        {#each shortcuts as set}
          <h3>{set.group}</h3>
          <dl>
            {#each set.keys as [keys, what]}
              <div>
                <dt>{keys}</dt>
                <dd>{what}</dd>
              </div>
            {/each}
          </dl>
        {/each}
      </section>

      <section aria-labelledby="about">
        <h2 id="about" class="label">About</h2>
        <p class="about">
          Quadra {version}. Code, databases, diagrams and live preview in one light window. Free and open source under the
          MIT licence. Quadra has no accounts, no telemetry and no ads, and everything it saves stays in its own folder.
        </p>
        <div class="buttons">
          <button class="btn" onclick={reportProblem} title="Opens a new issue on GitHub in your browser">Report a problem</button>
          <button class="btn" onclick={reset}>Reset settings</button>
        </div>
        {#if problem}<p class="error" role="alert">{problem}</p>{/if}
      </section>
    </div>
  </main>
</ToolFrame>

<style>
  main {
    flex: 1;
    min-width: 0;
    overflow: auto;
    padding: 22px 32px 40px;
  }
  .page {
    max-width: 760px;
  }
  h1 {
    margin: 0;
    font-size: 30px;
    line-height: 36px;
  }
  .buttons {
    display: flex;
    gap: 8px;
  }
  .error {
    margin: 10px 0 0;
    color: var(--danger);
  }
  .intro {
    margin: 4px 0 8px;
    font-size: 13px;
    color: var(--muted);
  }
  section {
    margin-top: 22px;
  }
  h2 {
    margin: 0 0 10px;
  }
  h3 {
    margin: 14px 0 4px;
    font-size: 13px;
    color: var(--soft);
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 8px;
  }
  .theme {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 10px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--panel);
    text-align: left;
    transition: border-color 0.1s;
  }
  .theme:hover {
    border-color: var(--border-strong);
  }
  .theme[aria-checked='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .name {
    font-weight: 700;
    margin-top: 8px;
  }
  .hint {
    font-size: 12px;
    color: var(--muted);
  }
  /* A tiny window in each theme's colours */
  .swatch {
    width: 100%;
    height: 64px;
    border-radius: 9px;
    border: 1px solid #8884;
    display: grid;
    grid-template-columns: 22% 1fr;
    grid-template-rows: 1fr 1fr;
    gap: 5px;
    padding: 7px;
  }
  .swatch i {
    border-radius: 4px;
  }
  .swatch i:first-child {
    grid-row: 1 / 3;
  }
  .swatch.dark {
    background: #181818;
  }
  .swatch.dark i {
    background: #2c2c2c;
  }
  .swatch.dark i:last-child {
    background: #60cdff;
  }
  .swatch.light {
    background: #f3f3f3;
  }
  .swatch.light i {
    background: #dcdcdc;
  }
  .swatch.light i:last-child {
    background: #0b6b99;
  }
  .swatch.system {
    background: linear-gradient(115deg, #181818 50%, #f3f3f3 50%);
  }
  .swatch.system i {
    background: #8888;
  }
  .swatch.system i:last-child {
    background: #0b84b8;
  }
  .row {
    min-height: 54px;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 8px 4px;
    border-top: 1px solid var(--border);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .what span {
    font-size: 12px;
    color: var(--muted);
  }
  .stepper {
    display: flex;
    align-items: center;
    border: 1px solid var(--border-strong);
    border-radius: 9px;
    overflow: hidden;
  }
  .stepper button {
    width: 34px;
    height: 32px;
    border: 0;
    background: transparent;
    display: grid;
    place-items: center;
  }
  .stepper button:hover:enabled {
    background: var(--raised);
  }
  .stepper :global(svg),
  .stepper svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }
  output {
    min-width: 56px;
    text-align: center;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    border-inline: 1px solid var(--border);
    line-height: 32px;
  }
  .sample {
    margin: 4px 0 6px;
    padding: 12px 14px;
    border-radius: 11px;
    background: var(--editor);
    border: 1px solid var(--border);
    font-family: var(--mono);
    line-height: 1.7;
    overflow: auto;
    user-select: text;
  }
  .kw {
    color: var(--syn-keyword);
  }
  .fn {
    color: var(--syn-function);
  }
  .str {
    color: var(--syn-string);
  }
  .cm {
    color: var(--syn-comment);
  }
  dl {
    margin: 0;
  }
  dl div {
    display: flex;
    gap: 16px;
    padding: 6px 4px;
    border-top: 1px solid var(--border);
    font-size: 13px;
  }
  dt {
    flex: 0 0 210px;
    font-family: var(--mono);
    font-size: 12px;
    color: var(--text);
  }
  dd {
    margin: 0;
    color: var(--soft);
  }
  .about {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 1.55;
    color: var(--soft);
    max-width: 640px;
  }
</style>
