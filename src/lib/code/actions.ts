/** File commands used by the tree, the tabs and the keyboard. */
import { open } from '@tauri-apps/plugin-dialog'
import { api } from '../api'
import { createEntry, deleteEntry, openProject, project, renameEntry, report } from '../project.svelte'
import { ask } from '../ui/prompts.svelte'

/** Null when the name is fine, otherwise what is wrong with it. */
export function problemWith(name: string) {
  if (!name) return 'Type a name.'
  if (/[<>:"\\|?*]/.test(name)) return 'A name cannot contain < > : " \\ | ? *'
  if (name.split('/').some((part) => !part || /^\.+$|[. ]$/.test(part))) return 'That name is not allowed.'
  if (name.split('/').some((part) => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) return 'Windows keeps that name for itself. Pick another one.'
  if (name.split('/').some((part) => part.length > 120)) return 'That name is too long.'
  return null
}

const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name)

export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')

export function newEntry(folder: string, dir: boolean, suggestion = '') {
  ask({
    title: dir ? 'New folder' : 'New file',
    text: folder ? `Inside ${folder}` : undefined,
    value: suggestion,
    confirm: 'Create',
    submit: async (name) => problemWith(name) ?? (await createEntry(join(folder, name), dir)),
  })
}

export function rename(path: string) {
  const name = path.split('/').pop()!
  ask({
    title: 'Rename',
    value: name,
    confirm: 'Rename',
    submit: async (next) => {
      if (next === name) return
      return problemWith(next) ?? (await renameEntry(path, join(parentOf(path), next)))
    },
  })
}

export function remove(path: string, dir: boolean) {
  ask({
    title: dir ? 'Delete folder' : 'Delete file',
    text: `Move ${path} to the Recycle Bin?`,
    confirm: 'Delete',
    danger: true,
    submit: () => deleteEntry(path),
  })
}

export async function chooseFolder() {
  try {
    const picked = await open({ directory: true, title: 'Open a project folder' })
    if (picked) await openProject(await api.portablePath(picked))
  } catch (error) {
    report(error)
  }
}

export const hasProject = () => project.root !== ''
