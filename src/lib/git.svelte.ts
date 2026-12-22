/** What the Git screen shows, and everything it can do. */
import { api, type Change, type Commit, type GitStatus, type Stash } from './api'
import { flushAll, openProject, project, refresh as reloadFiles } from './project.svelte'
import { ask } from './ui/prompts.svelte'

export const git = $state({
  status: null as GitStatus | null,
  view: 'changes' as 'changes' | 'history',
  /** The changed file whose lines are shown */
  selected: null as { path: string; staged: boolean } | null,
  commit: null as string | null,
  commits: [] as Commit[],
  stashes: [] as Stash[],
  /** A file with clashes being settled */
  conflict: null as { path: string; text: string } | null,
  /** Plain news that is not an error, such as a merge that stopped */
  notice: '',
  diff: '',
  message: '',
  /** What is being waited for, such as a push */
  busy: '',
  error: '',
})

export const staged = () => git.status?.changes.filter((change) => change.staged) ?? []
export const unstaged = () => git.status?.changes.filter((change) => change.unstaged) ?? []

/** A rename is two paths to Git, and both have to move together */
const pathsOf = (change: Change) => (change.from ? [change.from, change.path] : [change.path])

let latest = 0
/** The error on screen came from looking, not from something the user did */
let failedToLook = false

export async function refresh() {
  if (!project.root) return
  const asked = ++latest
  // What is still unsaved in the editor belongs in the list
  await flushAll()
  try {
    const status = await api.gitStatus(project.root)
    if (asked !== latest) return
    // Another folder has its own message and selection
    if (git.status?.repo !== status.repo) Object.assign(git, { selected: null, commit: null, commits: [], message: '', diff: '' })
    git.status = status
    git.stashes = status.repo ? await api.gitStashList(status.repo) : []
    // A merge needs a message, so offer the usual one
    if (status.merging && !git.message) git.message = 'Merge branch'
    if (!status.merging) git.conflict = null
    if (git.view === 'history' && status.repo) git.commits = await api.gitLog(status.repo)
    await showDiff()
    if (failedToLook) git.error = ''
    failedToLook = false
  } catch (error) {
    git.error = String(error)
    failedToLook = true
  }
}

async function showDiff() {
  const repo = git.status?.repo
  if (!repo) return
  if (git.view === 'history') {
    if (!git.commits.some((commit) => commit.hash === git.commit)) git.commit = git.commits[0]?.hash ?? null
    git.diff = git.commit ? await api.gitShow(repo, git.commit) : ''
    return
  }
  const listed = (side: boolean) => (side ? staged() : unstaged())
  let now = git.selected
  if (now && !listed(now.staged).some((change) => change.path === now!.path)) {
    // Staging moves a file to the other list, follow it there
    now = listed(!now.staged).some((change) => change.path === now!.path) ? { path: now.path, staged: !now.staged } : null
  }
  if (!now) {
    const first = unstaged()[0] ?? staged()[0]
    now = first ? { path: first.path, staged: !unstaged()[0] } : null
  }
  git.selected = now
  if (!now) {
    git.diff = ''
    return
  }
  const change = listed(now.staged).find((change) => change.path === now.path)!
  const text = await api.gitDiff(repo, now.path, now.staged, !now.staged && change.unstaged === '?')
  if (git.selected?.path === now.path && git.selected.staged === now.staged) git.diff = text
}

const report = (error: unknown) => (git.error = String(error))

export function select(path: string, side: boolean) {
  git.selected = { path, staged: side }
  showDiff().catch(report)
}

export function selectCommit(hash: string) {
  git.commit = hash
  showDiff().catch(report)
}

export function show(view: 'changes' | 'history') {
  git.view = view
  git.diff = ''
  refresh()
}

/** Run one Git action, then show how things stand now. */
async function act(task: (repo: string) => Promise<unknown>, busy = '', touchesFiles = false) {
  const repo = git.status?.repo
  if (!repo || git.busy) return
  git.busy = busy || 'working'
  git.error = ''
  git.notice = ''
  failedToLook = false
  try {
    if (!(await flushAll())) return
    await task(repo)
    if (touchesFiles) await reloadFiles()
  } catch (error) {
    git.error = String(error)
  } finally {
    git.busy = ''
    await refresh()
  }
}

export const stage = (changes: Change[], on: boolean) => act((repo) => api.gitStage(repo, changes.flatMap(pathsOf), on))

export async function discard(change: Change) {
  const fresh = change.unstaged === '?'
  const sure = await ask({
    title: 'Discard changes?',
    text: fresh ? `${change.path} will be deleted. This cannot be undone.` : `The unstaged changes to ${change.path} will be lost. This cannot be undone.`,
    confirm: 'Discard',
    danger: true,
  })
  if (sure) await act((repo) => api.gitDiscard(repo, change.path, fresh), '', true)
}

/** Git signs every commit, so it needs a name and an email once. */
async function sign(repo: string) {
  let name = ''
  const answered = await ask({
    title: 'Who is committing?',
    text: 'Your name, saved for this repository only.',
    value: '',
    confirm: 'Next',
    submit: async (value) => {
      name = value.trim()
      if (!name) return 'Enter a name.'
    },
  })
  if (!answered) return false
  return ask({
    title: 'And your email?',
    text: 'Git records it with each commit.',
    value: '',
    confirm: 'Save',
    submit: async (value) => {
      if (!value.includes('@')) return 'Enter an email address.'
      await api.gitIdentity(repo, name, value.trim())
    },
  })
}

export async function commit() {
  const repo = git.status?.repo
  if (!repo || !git.message.trim() || !staged().length) return
  if (!git.status!.identity && !(await sign(repo))) return
  await act(async () => {
    await api.gitCommit(repo, git.message)
    git.message = ''
  })
}

export const sync = (push: boolean) => act((repo) => api.gitSync(repo, push), push ? 'push' : 'pull', !push)

export const switchTo = (branch: string, create = false) => act((repo) => api.gitSwitch(repo, branch, create), '', true)

export function newBranch() {
  ask({
    title: 'New branch',
    text: `Starts from ${git.status?.branch}, and switches to it.`,
    value: '',
    confirm: 'Create',
    submit: async (name) => {
      await switchTo(name.trim(), true)
      return git.error || undefined
    },
  })
}

export async function createRepository() {
  git.error = ''
  try {
    await api.gitInit(project.root)
  } catch (error) {
    git.error = String(error)
  }
  await refresh()
}

// ---- stash, merge, conflicts and clone ----

export function stashChanges() {
  ask({
    title: 'Stash changes',
    text: 'Puts your changes, new files too, safely aside and gives you a clean folder. Bring them back from the Stashes list.',
    value: '',
    confirm: 'Stash',
    submit: async (message) => {
      await act((repo) => api.gitStashPush(repo, message), '', true)
      return git.error || undefined
    },
  })
}

export const restoreStash = (index: number) => act((repo) => api.gitStashApply(repo, index, true), '', true)

export async function dropStash(stash: Stash) {
  const sure = await ask({
    title: 'Delete this stash?',
    text: `"${stash.message}" and the changes in it are removed. This cannot be undone.`,
    confirm: 'Delete',
    danger: true,
  })
  if (sure) await act((repo) => api.gitStashDrop(repo, stash.index))
}

export const mergeBranch = (branch: string) =>
  act(async (repo) => {
    const result = await api.gitMerge(repo, branch)
    git.notice =
      result === 'conflicts'
        ? `${branch} clashes with ${git.status?.branch}. Open each file marked U, settle the clashes, then commit.`
        : `Merged ${branch} into ${git.status?.branch}.`
  }, 'merge', true)

export async function abortMerge() {
  const sure = await ask({
    title: 'Abort the merge?',
    text: 'Goes back to how things were before the merge. Choices you made for the clashes are dropped.',
    confirm: 'Abort merge',
    danger: true,
  })
  if (sure) {
    git.conflict = null
    git.message = ''
    await act((repo) => api.gitMergeAbort(repo), '', true)
  }
}

export async function openConflict(path: string) {
  const repo = git.status?.repo
  if (!repo) return
  try {
    git.conflict = { path, text: await api.gitConflictText(repo, path) }
  } catch (error) {
    git.error = String(error)
  }
}

export async function saveConflict(text: string) {
  const path = git.conflict?.path
  if (!path) return
  git.conflict = null
  await act((repo) => api.gitResolve(repo, path, text), '', true)
}

export function cloneRepository() {
  let address = ''
  ask({
    title: 'Clone a repository',
    text: 'Paste the web address of a repository. It is copied into a new project in the projects folder.',
    value: '',
    confirm: 'Clone',
    submit: async (value) => {
      address = value.trim()
      if (!/^(https?:\/\/|ssh:\/\/|git@)\S+$/i.test(address)) return 'Paste an address that starts with https://'
    },
  }).then(async (accepted) => {
    if (!accepted) return
    Object.assign(git, { busy: 'clone', error: '', notice: '' })
    try {
      await openProject(await api.gitClone(address))
    } catch (error) {
      git.error = String(error)
    } finally {
      git.busy = ''
      await refresh()
    }
  })
}
