import '@fontsource/familjen-grotesk/400.css'
import '@fontsource/familjen-grotesk/500.css'
import '@fontsource/familjen-grotesk/600.css'
import '@fontsource/familjen-grotesk/700.css'
import '@fontsource/spline-sans-mono/400.css'
import '@fontsource/spline-sans-mono/500.css'
import '@fontsource/spline-sans-mono/600.css'
import './app.css'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { mount } from 'svelte'
import { flushDiagram } from './lib/diagrams.svelte'
import App from './App.svelte'
import { watchMemory } from './lib/memory.svelte'
import { behaveLikeNativeApp } from './lib/native'
import { refreshPacks } from './lib/packs.svelte'
import { flushAll } from './lib/project.svelte'
import { loadPrefs } from './lib/prefs.svelte'
import { flushSettings, loadSettings } from './lib/settings.svelte'
import { ask } from './lib/ui/prompts.svelte'

behaveLikeNativeApp()
// A damaged settings file must not stop the app from opening
await loadSettings().catch(console.error)
loadPrefs()
mount(App, { target: document.getElementById('app')! })
watchMemory()
refreshPacks()

// The window starts hidden so the user never sees a blank frame
if (isTauri()) {
  const appWindow = getCurrentWindow()
  document.fonts.ready.then(() => appWindow.show())

  // Save before closing, and ask if that is not possible
  appWindow.onCloseRequested(async (event) => {
    const saved = [await flushAll(), await flushDiagram()].every(Boolean)
    await flushSettings().catch(console.error)
    if (saved) return
    event.preventDefault()
    const close = await ask({
      title: 'Some changes are not saved',
      text: 'Quadra could not write them to disk.',
      confirm: 'Close anyway',
      danger: true,
    })
    if (close) await appWindow.destroy()
  })
}
