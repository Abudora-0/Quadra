/** Packs: what is installed, what is on this PC, and changing either. */
import { isTauri } from '@tauri-apps/api/core'
import { api, type Found, type InstallProgress, type PackOverview } from './api'

export const packs = $state({
  overview: null as PackOverview | null,
  /** Installs detected on this PC, by pack id */
  found: {} as Record<string, Found>,
  installing: null as string | null,
  progress: null as InstallProgress | null,
  /** Why the last action on a pack failed, by pack id */
  errors: {} as Record<string, string>,
})

export const megabytes = (bytes: number) => Math.round(bytes / 1_000_000)

export const packStatus = (id: string) => packs.overview?.packs.find((pack) => pack.id === id)

export function pythonReady() {
  const python = packStatus('python')
  return !!(python?.installed || python?.external)
}

/** The folder of the Python in use, so its own files are not blamed for errors. */
export function pythonHome() {
  const external = packStatus('python')?.external
  if (external) return external.path.replace(/[\\/][^\\/]+$/, '')
  return `${packs.overview?.dir ?? ''}\\python`
}

export async function refreshPacks() {
  if (isTauri()) packs.overview = await api.packOverview()
}

export async function detectInstalls() {
  if (isTauri()) packs.found = await api.detectInstalls()
}

/** Run one pack action, keeping its error next to the pack. */
async function attempt(id: string, action: () => Promise<void>) {
  delete packs.errors[id]
  try {
    await action()
    return true
  } catch (error) {
    packs.errors[id] = String(error)
    return false
  } finally {
    await refreshPacks()
  }
}

export async function installPack(id: string) {
  if (packs.installing) return false
  packs.installing = id
  packs.progress = null
  const done = await attempt(id, () => api.installPack(id, (progress) => (packs.progress = progress)))
  packs.installing = null
  return done
}

export const cancelInstall = () => api.cancelInstall()
export const useExisting = (id: string) => attempt(id, () => api.useExistingInstall(id))
export const stopUsing = (id: string) => attempt(id, () => api.forgetExistingInstall(id))

export async function removePack(id: string) {
  delete packs.errors[id]
  await api.removePack(id)
  await refreshPacks()
}

export async function setPackOptions(useExisting: boolean, portable: boolean) {
  await api.setPackOptions(useExisting, portable)
  await refreshPacks()
  await detectInstalls()
}

/** Null moves the packs back into the app folder. */
export async function setPacksDir(path: string | null) {
  try {
    await api.setPacksDir(path)
  } finally {
    await refreshPacks()
  }
}
