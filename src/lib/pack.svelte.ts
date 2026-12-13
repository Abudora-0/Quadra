/** The Python pack: whether it is there, and installing it. */
import { isTauri } from '@tauri-apps/api/core'
import { api, type InstallProgress, type PackStatus } from './api'

export const python = $state({
  status: null as PackStatus | null,
  installing: false,
  progress: null as InstallProgress | null,
  error: '',
})

export const megabytes = (bytes: number) => Math.round(bytes / 1_000_000)

export async function refreshPython() {
  if (isTauri()) python.status = await api.pythonStatus()
}

export async function installPython() {
  if (python.installing) return false
  python.installing = true
  python.error = ''
  python.progress = null
  try {
    await api.installPython((progress) => (python.progress = progress))
    return true
  } catch (error) {
    python.error = String(error)
    return false
  } finally {
    python.installing = false
    await refreshPython()
  }
}

export const cancelInstall = () => api.cancelInstall()
