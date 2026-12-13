import { invoke, isTauri } from '@tauri-apps/api/core'

/** Live RAM figure shown on Home and in the status bar. Null until first read. */
export const memory = $state({ mb: null as number | null })

async function refresh() {
  if (!document.hidden) memory.mb = await invoke<number>('memory_mb')
}

export function watchMemory() {
  // A plain browser (Vite dev) has no Rust side to ask
  if (!isTauri()) return
  refresh()
  setInterval(refresh, 5000)
}
