<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core'
  import { onMount, untrack } from 'svelte'
  import CodeEditor from '../code/CodeEditor.svelte'
  import { exercises, LANGS, type Exercise } from '../exercises/exercises'
  import { languages } from '../theme/themes'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import { detectInstalls, packInfo, packReady, packs, refreshPacks } from '../packs.svelte'
  import { check, chooseLanguage, current, openExercise, pathFor, practice, resetStarter, solved, solvedCount } from '../practice.svelte'
  import { flushAll, initProject, project } from '../project.svelte'
  import EmptyState from '../ui/EmptyState.svelte'
  import Icon from '../ui/Icon.svelte'
  import LanguageIcon from '../ui/LanguageIcon.svelte'
  import PackCard from '../ui/PackCard.svelte'
  import { dialog } from '../ui/prompts.svelte'

  let ready = $state(false)
  let showHint = $state(false)

  const exercise = $derived(current())
  const levels = ['Beginner', 'Easy', 'Medium'] as const
  const lang = $derived(LANGS.find((one) => one.id === practice.lang)!)
  // The first pack this language needs that is not there yet
  const lacking = $derived(packs.overview ? lang.packs.find((id) => !packReady(id)) : undefined)
  const missing = $derived(!!lacking)
  const percent = $derived(Math.round((solvedCount() / exercises.length) * 100))
  const passed = $derived(practice.results.filter((result) => result.passed).length)
  const allPassed = $derived(!!exercise && practice.checked && passed === exercise.tests.length)
  // Only a program that opens in the editor can be checked
  const editing = $derived(!!exercise && project.active === pathFor(exercise, practice.lang))

  onMount(() => {
    if (!isTauri()) return
    initProject().then(() => (ready = true))
    refreshPacks()
    // So a copy already on this PC is offered for use instead of a download
    detectInstalls()
  })

  // Start with the first exercise that is not solved yet, later go back to the one left open
  $effect(() => {
    if (!ready) return
    project.root
    untrack(() => {
      if (!editing) openExercise(practice.id || (exercises.find((one) => !solved(one.id)) ?? exercises[0]).id)
    })
  })

  $effect(() => {
    exercise
    showHint = false
  })

  const examples = (one: Exercise) => one.tests.slice(0, 2)

  function shortcuts(e: KeyboardEvent) {
    if (dialog.question) return
    if (e.key === 'F5' || (e.ctrlKey && e.key === 'Enter')) {
      e.preventDefault()
      if (!missing) check()
    } else if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault()
      flushAll()
    }
  }
</script>

<svelte:window onkeydowncapture={shortcuts} />

<ToolFrame statusLeft="{solvedCount()} of {exercises.length} exercises solved in {lang.name}" statusCenter={exercise?.title ?? ''}>
  {#snippet center()}
    <div class="seg" role="group" aria-label="Language">
      {#each LANGS as one}
        <button
          class="chip"
          style:--tone={languages.find((item) => item.name === one.name)?.theme.accent}
          aria-pressed={one.id === practice.lang}
          title={one.name}
          onclick={() => chooseLanguage(one.id)}
        >
          <LanguageIcon name={one.name} size={17} /><span class="t">{one.name}</span>
        </button>
      {/each}
    </div>
  {/snippet}

  {#snippet actions()}
    <button class="btn" disabled={!exercise || practice.checking} onclick={resetStarter} title="Go back to the starting code">
      Start over
    </button>
    <button class="btn primary" disabled={!exercise || missing || practice.checking} onclick={check} title="Run the tests (F5)">
      {practice.checking ? 'Checking…' : 'Check'}
    </button>
  {/snippet}

  <aside aria-label="Exercises">
    <div class="progress">
      <div class="figures"><strong>{solvedCount()}</strong> of {exercises.length} solved in {lang.name}</div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent} aria-label="Exercises solved">
        <span style:width="{percent}%"></span>
      </div>
    </div>
    {#each levels as level}
      <div class="level">{level}</div>
      {#each exercises.filter((one) => one.level === level) as one (one.id)}
        <button class="item" aria-current={one.id === practice.id || undefined} onclick={() => openExercise(one.id)}>
          <span class="tick" class:done={solved(one.id)} aria-hidden="true">
            {#if solved(one.id)}<Icon name="check" size={11} />{/if}
          </span>
          <span class="title">{one.title}</span>
          {#if solved(one.id)}<span class="sr">solved</span>{/if}
        </button>
      {/each}
    {/each}
  </aside>

  <main>
    {#if !exercise}
      <EmptyState icon="code" title="Pick an exercise" text="Each one has a few tests. Write the program, press Check, and see what passes.">
      </EmptyState>
    {:else}
      <div class="brief">
        <h1>{exercise.title} <span class="level-tag">{exercise.level}</span></h1>
        {#each exercise.text as paragraph}<p>{paragraph}</p>{/each}
        <div class="examples">
          {#each examples(exercise) as one}
            <div class="example">
              <div><b>Input</b><pre>{one.input.trimEnd()}</pre></div>
              <div><b>Output</b><pre>{one.expected}</pre></div>
            </div>
          {/each}
        </div>
        <button class="hint-toggle" aria-expanded={showHint} onclick={() => (showHint = !showHint)}>
          {showHint ? 'Hide the hint' : 'Need a hint?'}
        </button>
        {#if showHint}<p class="hint">{exercise.hint}</p>{/if}
      </div>

      <div class="editor">
        {#if missing}
          <div class="center"><PackCard id={lacking!} title="{lang.name} needs {packInfo[lacking!].name} to check this" /></div>
        {:else if editing}
          <CodeEditor />
        {/if}
      </div>

      <section aria-label="Test results" aria-live="polite">
        {#if practice.error}
          <p class="problem" role="alert">{practice.error}</p>
        {:else if practice.checking && !practice.results.length}
          <p class="note">Running the tests…</p>
        {:else if !practice.results.length}
          <p class="note">Press Check (F5) to run {exercise.tests.length} tests on your program.</p>
        {:else}
          <div class="summary" class:good={allPassed}>
            {#if allPassed}
              All {exercise.tests.length} tests passed. Well done!
            {:else if practice.checked}
              {passed} of {exercise.tests.length} tests passed
            {:else}
              Running… {practice.results.length} of {exercise.tests.length}
            {/if}
          </div>
          <div class="results">
            {#each practice.results as result, i}
              <div class="result" class:fail={!result.passed}>
                <span class="mark" aria-label={result.passed ? 'Passed' : 'Failed'}>{result.passed ? '✓' : '✗'}</span>
                <div class="detail">
                  <span class="label">Test {i + 1}, input <code>{result.input.replace(/\n/g, ' | ')}</code></span>
                  {#if !result.passed}
                    {#if result.problem}
                      <pre class="err">{result.problem}</pre>
                    {:else}
                      <span class="cmp">Expected <pre>{result.expected}</pre></span>
                      <span class="cmp">Got <pre>{result.got || '(nothing printed)'}</pre></span>
                    {/if}
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    {/if}
  </main>
</ToolFrame>

<style>
  aside {
    width: 264px;
    flex: none;
    overflow-y: auto;
    padding: 12px;
    border-right: 1px solid var(--border);
  }
  .progress {
    padding: 12px 14px 14px;
    margin-bottom: 6px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
  }
  .figures {
    font-size: 13px;
    color: var(--soft);
  }
  .figures strong {
    font-size: 20px;
    color: var(--text);
  }
  .bar {
    height: 6px;
    margin-top: 10px;
    border-radius: 3px;
    background: var(--raised);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--accent);
    transition: width 0.3s;
  }
  .level {
    padding: 12px 8px 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: var(--muted);
  }
  .item {
    width: 100%;
    height: 36px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 8px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    text-align: left;
    font-size: 13px;
    color: var(--soft);
  }
  .item:hover {
    background: var(--panel);
  }
  .item[aria-current] {
    background: var(--raised);
    color: var(--text);
    font-weight: 600;
  }
  .tick {
    width: 16px;
    height: 16px;
    flex: none;
    display: grid;
    place-items: center;
    border: 1.5px solid var(--border-strong);
    border-radius: 50%;
    font-size: 10px;
    color: var(--bg);
  }
  .tick.done {
    border-color: var(--accent);
    background: var(--accent);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--editor);
  }
  .brief {
    flex: none;
    max-height: 38%;
    overflow-y: auto;
    padding: 14px 20px 10px;
    border-bottom: 1px solid var(--border);
    user-select: text;
  }
  h1 {
    margin: 0 0 8px;
    font-size: 19px;
  }
  .level-tag {
    margin-left: 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent);
  }
  .brief p {
    margin: 0 0 8px;
    font-size: 13.5px;
    line-height: 21px;
    color: var(--soft);
  }
  .examples {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 4px 0 8px;
  }
  .example {
    display: flex;
    gap: 14px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--panel);
    font-size: 12px;
    color: var(--muted);
  }
  pre {
    margin: 2px 0 0;
    font: 12.5px/19px var(--mono);
    color: var(--text);
    white-space: pre-wrap;
  }
  .hint-toggle {
    padding: 0;
    border: 0;
    background: transparent;
    font-size: 12px;
    color: var(--accent);
  }
  .brief .hint {
    margin: 6px 0 0;
    padding: 8px 12px;
    border-left: 3px solid var(--accent);
    background: var(--panel);
    font-size: 13px;
  }
  .editor {
    flex: 1;
    min-height: 120px;
    display: flex;
    flex-direction: column;
  }
  .center {
    flex: 1;
    display: grid;
    place-items: center;
  }
  section {
    flex: none;
    /* Short windows keep more room for the program */
    height: clamp(110px, 27vh, 190px);
    overflow-y: auto;
    padding: 10px 20px;
    border-top: 1px solid var(--border);
    background: var(--panel);
  }
  .note,
  .problem {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }
  .problem {
    color: var(--danger);
  }
  .summary {
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
  }
  .summary.good {
    color: var(--accent);
  }
  .result {
    display: flex;
    gap: 10px;
    padding: 4px 0;
    font-size: 12.5px;
  }
  .mark {
    width: 16px;
    flex: none;
    font-weight: 700;
    color: var(--accent);
  }
  .fail .mark {
    color: var(--danger);
  }
  .detail {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .label {
    color: var(--soft);
  }
  code {
    font: 12px var(--mono);
    color: var(--text);
  }
  .cmp {
    display: flex;
    gap: 8px;
    color: var(--muted);
  }
  .err {
    color: var(--danger);
  }
</style>
