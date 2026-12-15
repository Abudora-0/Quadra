/** What the extensions folder adds: snippets, templates and run commands. */
import { api, type Extension } from './api'
import { snippetsFrom } from './editor/complete'

export const extensions = $state({ folder: '', items: [] as Extension[], error: '' })

const enabled = () => extensions.items.filter((item) => item.enabled)

export const extensionTemplates = () => enabled().flatMap((item) => item.templates)

export function runnerFor(path: string | null) {
  const extension = path?.split('.').pop()?.toLowerCase()
  return enabled()
    .flatMap((item) => item.runners)
    .find((runner) => runner.extensions.some((each) => each.toLowerCase() === extension))
}

snippetsFrom((extension) => enabled().flatMap((item) => item.snippets[extension] ?? []))

export async function refreshExtensions() {
  try {
    Object.assign(extensions, await api.listExtensions(), { error: '' })
  } catch (error) {
    extensions.error = String(error)
  }
}

export async function setExtension(id: string, on: boolean) {
  try {
    await api.setExtension(id, on)
  } catch (error) {
    extensions.error = String(error)
    return
  }
  await refreshExtensions()
}

export async function openExtensions(example: boolean) {
  try {
    await api.openExtensions(example)
  } catch (error) {
    extensions.error = String(error)
    return
  }
  await refreshExtensions()
}
