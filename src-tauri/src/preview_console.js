// Added by Quadra's preview server. Sends the page's console and address to the
// app. It does nothing when the page is opened in a normal browser.
;(() => {
  if (window.parent === window) return

  const send = (message) => window.parent.postMessage({ quadra: true, ...message }, '*')

  // This frame counts as another site than Quadra, where browsers drop ordinary
  // cookies. Marked this way they behave as they would in a normal tab.
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => cookie.get.call(document),
    set: (value) =>
      cookie.set.call(document, /samesite/i.test(value) ? value : `${value}; SameSite=None; Secure`),
  })

  function show(value) {
    if (typeof value === 'string') return value
    if (value instanceof Error) return `${value.name}: ${value.message}`
    if (value instanceof Element) return `<${value.tagName.toLowerCase()}${value.id ? ` id="${value.id}"` : ''}>`
    if (typeof value === 'function') return `function ${value.name}`
    try {
      return JSON.stringify(value) ?? String(value)
    } catch {
      return String(value)
    }
  }

  const log = (level, text, url = '', line = null) =>
    send({ type: 'log', level, text: text.slice(0, 2000), url, line })

  // Used for messages the server adds itself, which know their own file and line
  window.__quadra = (level, text, path, line) => {
    const file = path.split('/').map(encodeURIComponent).join('/')
    log(level, text, path ? new URL(`/${file}`, location.origin).href : '', line)
  }

  /** The page's own file and line that called console, from the stack. */
  function caller() {
    const frame = (new Error().stack ?? '').split('\n').find((row, i) => i > 0 && !row.includes('/__quadra/'))
    const match = frame?.match(/(https?:\/\/.+):(\d+):\d+/)
    return match ? [match[1], Number(match[2])] : []
  }

  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[level]
    console[level] = (...values) => {
      log(level, values.map(show).join(' '), ...caller())
      original.apply(console, values)
    }
  }

  // Capture phase, because a file that fails to load does not bubble
  window.addEventListener(
    'error',
    (event) => {
      const element = event.target
      if (element instanceof Element) {
        log('error', `Could not load ${element.getAttribute('src') ?? element.getAttribute('href')}`)
      } else {
        log('error', event.message, event.filename, event.lineno)
      }
    },
    true,
  )
  window.addEventListener('unhandledrejection', (event) => {
    log('error', `Unhandled promise rejection: ${show(event.reason)}`)
  })

  const address = () => send({ type: 'address', path: location.pathname + location.search + location.hash })
  send({ type: 'page' })
  address()
  window.addEventListener('hashchange', address)
  window.addEventListener('popstate', address)

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.quadra !== 'reload') return
    // Without this answer Quadra would swap in a new frame and lose the scroll position
    send({ type: 'reloading' })
    location.reload()
  })

  // F5 here would otherwise reload the whole of Quadra
  window.addEventListener('keydown', (event) => {
    if (event.key === 'F5' || (event.ctrlKey && event.key.toLowerCase() === 'r')) {
      event.preventDefault()
      location.reload()
    }
  })

  // The preview can only show this project, so other links are left to the browser
  window.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!link || event.defaultPrevented) return
    if (link.protocol.startsWith('http') && link.origin !== location.origin) {
      event.preventDefault()
      log('info', `${link.href} is outside this project. Use Open in browser to follow it.`)
    } else if (link.target === '_blank') {
      event.preventDefault()
      location.href = link.href
    }
  })
})()
