/** Whether a newer release is known about. Set by the Settings button or the start-up check. */
import { isTauri } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import { api } from './api'
import { prefs } from './prefs.svelte'

export const update = $state({ latest: '' })

/** Runs only when the user turned "check when Quadra starts" on. Failures are quiet. */
export async function checkOnStart() {
  if (!isTauri() || !prefs.updates) return
  try {
    const found = await api.checkUpdate(await getVersion())
    if (found.newer) update.latest = found.latest
  } catch {
    // Offline is normal
  }
}
