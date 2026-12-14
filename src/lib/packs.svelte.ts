/** Packs: what is installed, what is on this PC, and changing either. */
import { isTauri } from '@tauri-apps/api/core'
import { api, type Found, type InstallProgress, type PackOverview } from './api'
import { ask } from './ui/prompts.svelte'

export const packs = $state({
  overview: null as PackOverview | null,
  /** Installs detected on this PC, by pack id */
  found: {} as Record<string, Found>,
  /** True while this PC is being searched */
  detecting: false,
  installing: null as string | null,
  progress: null as InstallProgress | null,
  /** Why the last action on a pack failed, by pack id */
  errors: {} as Record<string, string>,
})

export const megabytes = (bytes: number) => Math.round(bytes / 1_000_000)

/** For totals, which pass 1000 MB after a few packs. */
export const sizeParts = (bytes: number): [number: string, unit: string] =>
  megabytes(bytes) < 1000 ? [String(megabytes(bytes)), 'MB'] : [(bytes / 1_000_000_000).toFixed(1), 'GB']
export const readableSize = (bytes: number) => sizeParts(bytes).join(' ')

export const packStatus = (id: string) => packs.overview?.packs.find((pack) => pack.id === id)

/** Names as the Packs screen shows them, and where each download comes from. */
export const packInfo: Record<string, { name: string; source: string }> = {
  python: { name: 'Python 3.14', source: 'python.org' },
  gcc: { name: 'GCC 13', source: 'the winlibs release on GitHub' },
  dotnet: { name: '.NET 10 SDK', source: 'Microsoft' },
  jdk: { name: 'JDK 21', source: 'Eclipse Temurin' },
  node: { name: 'Node 26', source: 'nodejs.org' },
  typescript: { name: 'TypeScript 7', source: 'npm' },
  php: { name: 'PHP 8.3', source: 'php.net' },
  mariadb: { name: 'MariaDB 11.8', source: 'archive.mariadb.org' },
  mongodb: { name: 'MongoDB 8.0', source: 'mongodb.org' },
}

export function packReady(id: string) {
  const pack = packStatus(id)
  return !!(pack?.installed || pack?.external)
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
  if (!isTauri()) return
  packs.detecting = true
  try {
    packs.found = await api.detectInstalls()
  } finally {
    packs.detecting = false
  }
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
  const warning = packStatus(id)?.warning
  const anyway =
    !warning ||
    (await ask({ title: `Install ${packInfo[id].name} anyway?`, text: warning, confirm: 'Install anyway', danger: true }))
  if (!anyway || packs.installing) return false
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
