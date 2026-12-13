/** Switch off browser habits that would make the app feel like a web page. */
export function behaveLikeNativeApp() {
  document.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement
    if (!target.closest('input, textarea, [contenteditable="true"]')) e.preventDefault()
  })

  if (import.meta.env.DEV) return

  // Reload, find, print, caret browsing and page zoom
  // Runs after the editor has seen the key, so its own Ctrl+F and friends still work
  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase()
    const ctrlBlocked = e.ctrlKey && ['r', 'f', 'g', 'p', 'u', 'j', '+', '-', '=', '0'].includes(key)
    if (ctrlBlocked || key === 'f5' || key === 'f7' || key === 'f3') e.preventDefault()
  })
  window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false })
}
