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
import App from './App.svelte'
import { watchMemory } from './lib/memory.svelte'
import { behaveLikeNativeApp } from './lib/native'

behaveLikeNativeApp()
mount(App, { target: document.getElementById('app')! })
watchMemory()

// The window starts hidden so the user never sees a blank frame
if (isTauri()) {
  document.fonts.ready.then(() => getCurrentWindow().show())
}
