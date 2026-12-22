<script lang="ts">
  import { onMount } from 'svelte'
  import ToolFrame from '../frame/ToolFrame.svelte'
  import Diff from '../git/Diff.svelte'
  import ConflictView from '../git/ConflictView.svelte'
  import { abortMerge, cloneRepository, commit, createRepository, discard, dropStash, git, mergeBranch, newBranch, openConflict, refresh, restoreStash, saveConflict, select, selectCommit, show, stage, staged, stashChanges, switchTo, sync, unstaged } from '../git.svelte'
  import { api, type Change } from '../api'
  import { initProject, project, projectName } from '../project.svelte'
  import { showMenu } from '../ui/contextMenu.svelte'
  import Icon from '../ui/Icon.svelte'

  const status = $derived(git.status)
  const ready = $derived(staged())
  const pending = $derived(unstaged())
  const words: Record<string, string> = { M: 'Changed', A: 'Added', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type changed', U: 'Conflict', '?': 'New' }

  onMount(() => {
    initProject().then(refresh)
  })

  const branchNames = () =>
    api.gitBranches(status!.repo!).catch((error) => {
      git.error = String(error)
      return [] as string[]
    })

  async function branches(event: MouseEvent) {
    const button = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const names = await branchNames()
    showMenu(new MouseEvent('click', { clientX: button.left, clientY: button.bottom + 6 }), [
      ...names.map((name) => ({ label: name, hint: name === status!.branch ? 'Current' : '', run: () => switchTo(name) })),
      { label: 'New branch…', run: newBranch },
    ])
  }

  function more(event: MouseEvent) {
    const button = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const at = new MouseEvent('click', { clientX: button.left, clientY: button.bottom + 6 })
    showMenu(at, [
      ...(status?.repo
        ? [
            { label: 'Stash changes…', run: stashChanges },
            { label: `Merge a branch into ${status.branch}…`, run: () => mergeFrom(at) },
            ...(status.merging ? [{ label: 'Abort the merge', run: abortMerge }] : []),
          ]
        : []),
      { label: 'Clone a repository…', run: cloneRepository },
    ])
  }

  async function mergeFrom(at: MouseEvent) {
    const names = (await branchNames()).filter((name) => name !== status!.branch)
    if (!names.length) {
      git.error = 'There is no other branch to merge in.'
      return
    }
    showMenu(at, names.map((name) => ({ label: name, run: () => mergeBranch(name) })))
  }

  function keys(e: KeyboardEvent) {
    if (e.ctrlKey && e.key === 'Enter') commit()
  }

  const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
  const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
  const summary = $derived(status?.repo ? `${ready.length} staged · ${pending.length} not staged` : '')
</script>

<svelte:window onfocus={refresh} />

<ToolFrame statusLeft={status?.repo ?? project.root} statusCenter={summary}>
  {#snippet center()}
    {#if status?.repo}
      <button class="btn branch" aria-haspopup="menu" title="Switch or create a branch" onclick={branches}>
        <Icon name="branch" size={15} />
        {status.branch}
        <span class="chevron"><Icon name="chevron" size={11} /></span>
      </button>
      {#if status.ahead || status.behind}
        <span class="counts" title="Commits to push and to pull">↑ {status.ahead} ↓ {status.behind}</span>
      {/if}
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if status?.repo}
      {@const off = !status.remote || !!git.busy}
      <button class="btn" disabled={off} title={status.remote ? 'Get new commits' : 'No remote is set up'} onclick={() => sync(false)}>
        {git.busy === 'pull' ? 'Pulling…' : 'Pull'}
      </button>
      <button class="btn primary" disabled={off} title={status.remote ? 'Send your commits' : 'No remote is set up'} onclick={() => sync(true)}>
        {git.busy === 'push' ? 'Pushing…' : 'Push'}
      </button>
    {/if}
    <button class="btn" aria-haspopup="menu" title="Stash, merge and clone" onclick={more}>More</button>
  {/snippet}

  {#if !status}
    <main></main>
  {:else if !status.installed || !status.repo}
    <main class="empty">
      <Icon name="branch" size={34} />
      {#if !status.installed}
        <h1>Git was not found</h1>
        <p>Quadra uses the Git already on this PC. Install Git for Windows, then open this screen again.</p>
      {:else}
        <h1>{projectName()} is not a repository yet</h1>
        <p>Git keeps a history of your files, so you can see what changed and go back.</p>
        <button class="btn primary" onclick={createRepository}>Create repository</button>
      {/if}
      {#if git.busy === 'clone'}<p role="status">Cloning, this can take a minute…</p>{/if}
      {#if git.error}<p class="error" role="alert">{git.error}</p>{/if}
    </main>
  {:else}
    <aside aria-label="Git">
      <div class="views" role="group" aria-label="Show">
        <button aria-pressed={git.view === 'changes'} onclick={() => show('changes')}>Changes</button>
        <button aria-pressed={git.view === 'history'} onclick={() => show('history')}>History</button>
      </div>

      {#if status.merging}
        <div class="notice" role="status">
          A merge is in progress. Settle the files marked U, then commit.
          <button onclick={abortMerge}>Abort the merge</button>
        </div>
      {:else if git.notice}
        <div class="notice" role="status">
          {git.notice}
          <button onclick={() => (git.notice = '')}>Dismiss</button>
        </div>
      {/if}

      {#if !status.own}
        <div class="notice">
          This folder is part of a bigger repository, and commits belong to it.
          <button onclick={createRepository}>Give this folder its own</button>
        </div>
      {/if}

      {#if git.view === 'changes'}
        <div class="list">
          {@render group('Staged', ready, true)}
          {@render group('Changes', pending, false)}
          {#if status.more}<p class="none">{status.more} more files not shown</p>{/if}
          {#if git.stashes.length}
            <div class="label">Stashes <span>{git.stashes.length}</span></div>
            {#each git.stashes as stash (stash.index)}
              <div class="row">
                <span class="name stash" title={stash.message}><span class="file">{stash.message}</span></span>
                <button class="act" aria-label="Bring back {stash.message}" title="Bring these changes back and remove the stash" onclick={() => restoreStash(stash.index)}>
                  <Icon name="redo" size={14} />
                </button>
                <button class="act" aria-label="Delete {stash.message}" title="Delete the stash" onclick={() => dropStash(stash)}>
                  <Icon name="close" size={12} />
                </button>
              </div>
            {/each}
          {/if}
          {#if !status.changes.length}<p class="none">Nothing to commit, everything is saved in history.</p>{/if}
        </div>
        <div class="commit">
          <textarea bind:value={git.message} onkeydown={keys} placeholder="What did you change?" aria-label="Commit message" spellcheck="true"></textarea>
          <button class="btn primary" disabled={!ready.length || !git.message.trim() || !!git.busy} title="Ctrl+Enter" onclick={commit}>
            Commit to {status.branch}
          </button>
        </div>
      {:else}
        <div class="list">
          {#each git.commits as item (item.hash)}
            <button class="entry" aria-current={item.hash === git.commit || undefined} onclick={() => selectCommit(item.hash)}>
              <span class="subject">{item.subject}</span>
              <span class="meta">{item.author} · {item.when} · {item.hash}</span>
              {#if item.refs}<span class="refs">{item.refs.replace('HEAD -> ', '')}</span>{/if}
            </button>
          {:else}
            <p class="none">No commits yet.</p>
          {/each}
        </div>
      {/if}
    </aside>

    <main>
      {#if git.error}<pre class="error bar" role="alert">{git.error}</pre>{/if}
      <div class="head">
        {#if git.conflict}
          {git.conflict.path}
          <span>settling clashes</span>
        {:else if git.view === 'history'}
          {git.commit ? `Commit ${git.commit}` : 'History'}
        {:else if git.selected}
          {git.selected.path}
          <span>{git.selected.staged ? 'staged' : 'not staged'}</span>
        {:else}
          No changes
        {/if}
      </div>
      {#if git.conflict}
        {#key git.conflict.path}
          <ConflictView path={git.conflict.path} text={git.conflict.text} onsave={saveConflict} onclose={() => (git.conflict = null)} />
        {/key}
      {:else}
        <Diff text={git.diff} />
      {/if}
    </main>
  {/if}
</ToolFrame>

{#snippet group(title: string, changes: Change[], side: boolean)}
  {#if changes.length}
    <div class="label">
      {title} <span>{changes.length}</span>
      <button onclick={() => stage(changes, !side)}>{side ? 'Unstage all' : 'Stage all'}</button>
    </div>
    {#each changes as change (change.path)}
      {@const letter = (side ? change.staged : change.unstaged)!}
      <div class="row" class:current={git.selected?.path === change.path && git.selected.staged === side}>
        <button class="name" title="{words[letter]}: {change.path}" onclick={() => (letter === 'U' ? openConflict(change.path) : select(change.path, side))}>
          <span class="badge {letter === '?' ? 'A' : letter}">{letter === '?' ? 'N' : letter}</span>
          <span class="file">{nameOf(change.path)}</span>
          <span class="folder">{folderOf(change.path)}</span>
        </button>
        {#if !side && letter !== 'U'}
          <button class="act" aria-label="Discard changes to {change.path}" title="Discard" onclick={() => discard(change)}>
            <Icon name="undo" size={14} />
          </button>
        {/if}
        {#if letter === 'U'}
          <button class="act" aria-label="Settle the clashes in {change.path}" title="Settle the clashes" onclick={() => openConflict(change.path)}>
            <Icon name="align" size={14} />
          </button>
        {:else}
          <button class="act" aria-label="{side ? 'Unstage' : 'Stage'} {change.path}" title={side ? 'Unstage' : 'Stage'} onclick={() => stage([change], !side)}>
            <Icon name={side ? 'minus' : 'plus'} size={14} />
          </button>
        {/if}
      </div>
    {/each}
  {/if}
{/snippet}

<style>
  .branch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  .chevron {
    display: flex;
    transform: rotate(90deg);
    color: var(--muted);
  }
  .counts {
    font: 12px var(--mono);
    color: var(--muted);
  }
  aside {
    width: 320px;
    flex: none;
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-right: 1px solid var(--border);
  }
  .views {
    display: flex;
    gap: 2px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
  }
  .views button {
    flex: 1;
    height: 30px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 13px;
    color: var(--soft);
  }
  .views button[aria-pressed='true'] {
    background: var(--raised);
    color: var(--text);
    font-weight: 600;
  }
  .notice {
    margin: 10px 10px 0;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    font-size: 12px;
    color: var(--soft);
  }
  .notice button,
  .label button {
    border: 0;
    padding: 0;
    background: transparent;
    font-size: 12px;
    color: var(--accent);
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 6px 8px;
  }
  .label {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 10px 6px 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--soft);
  }
  .label span {
    color: var(--muted);
    font-weight: 400;
  }
  .label button {
    margin-left: auto;
    font-weight: 400;
  }
  .row {
    display: flex;
    align-items: center;
    border-radius: 8px;
  }
  .row:hover,
  .row.current {
    background: var(--panel);
  }
  .row.current {
    background: var(--raised);
  }
  .name {
    flex: 1;
    min-width: 0;
    height: 30px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px;
    border: 0;
    background: transparent;
    font-size: 13px;
    text-align: left;
    white-space: nowrap;
  }
  .file {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .folder {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 11px;
    color: var(--muted);
  }
  .badge {
    width: 16px;
    flex: none;
    text-align: center;
    font: 600 11px var(--mono);
    color: var(--syn-number);
  }
  .badge.A {
    color: var(--syn-string);
  }
  .badge.D,
  .badge.U {
    color: var(--danger);
  }
  .badge.R {
    color: var(--syn-function);
  }
  .act {
    width: 26px;
    height: 26px;
    flex: none;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--soft);
    opacity: 0;
  }
  .row:hover .act,
  .row.current .act,
  .act:focus-visible {
    opacity: 1;
  }
  .act:hover {
    background: var(--border);
    color: var(--text);
  }
  .stash {
    cursor: default;
  }
  .none {
    margin: 0;
    padding: 12px 6px;
    font-size: 13px;
    color: var(--muted);
  }
  .commit {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-top: 1px solid var(--border);
  }
  textarea {
    height: 76px;
    resize: none;
    padding: 9px 11px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--editor);
    font: inherit;
    font-size: 13px;
    line-height: 19px;
    color: var(--text);
  }
  textarea:focus {
    outline: none;
    border-color: var(--accent);
  }
  .entry {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    text-align: left;
  }
  .entry:hover {
    background: var(--panel);
  }
  .entry[aria-current] {
    background: var(--raised);
  }
  .subject {
    font-size: 13px;
    font-weight: 600;
  }
  .meta {
    font-size: 11px;
    color: var(--muted);
  }
  .refs {
    font: 11px var(--mono);
    color: var(--accent);
  }
  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--editor);
  }
  .head {
    height: 40px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
  }
  .head span {
    font-size: 11px;
    color: var(--muted);
  }
  .empty {
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 40px;
    text-align: center;
    color: var(--muted);
  }
  .empty h1 {
    margin: 8px 0 0;
    font-size: 22px;
    color: var(--text);
  }
  .empty p {
    max-width: 420px;
    margin: 0 0 12px;
    font-size: 14px;
  }
  .error {
    color: var(--danger);
    user-select: text;
  }
  .bar {
    max-height: 120px;
    flex: none;
    overflow: auto;
    margin: 0;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    font: 12px/18px var(--mono);
    white-space: pre-wrap;
  }
</style>
