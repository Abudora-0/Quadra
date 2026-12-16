// Runs a script under Node's own inspector. A worker thread drives it, so it can
// still talk to Quadra while the program's thread is paused.
const path = require('node:path')
const { isMainThread, parentPort, Worker, workerData } = require('node:worker_threads')

// TypeScript runs as compiled JavaScript with source maps. These turn a line of the
// compiled code into the line of the .ts file, and back.
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** For each line of the compiled file, where its first piece of code came from */
function readMap(mapFile) {
  const map = JSON.parse(require('node:fs').readFileSync(mapFile, 'utf8'))
  const folder = path.dirname(mapFile)
  const sources = map.sources.map((each) => path.resolve(folder, map.sourceRoot ?? '', each))
  let source = 0
  let line = 0
  let column = 0
  return map.mappings.split(';').map((row) => {
    let generated = 0
    const pieces = []
    for (const segment of row.split(',')) {
      if (!segment) continue
      const numbers = []
      let shift = 0
      let value = 0
      for (const character of segment) {
        const digit = BASE64.indexOf(character)
        value += (digit & 31) << shift
        if (digit & 32) {
          shift += 5
        } else {
          numbers.push(value & 1 ? -(value >> 1) : value >> 1)
          value = 0
          shift = 0
        }
      }
      generated += numbers[0]
      if (numbers.length >= 4) {
        source += numbers[1]
        line += numbers[2]
        column += numbers[3]
        pieces.push({ source: sources[source], line: line + 1 })
      }
    }
    return pieces[0]
  })
}

/** Every compiled .js that has a .js.map beside it, below `folder` */
function findMaps(folder, found = []) {
  const fs = require('node:fs')
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') findMaps(full, found)
    } else if (entry.name.endsWith('.js.map')) found.push(full)
  }
  return found
}

if (isMainThread) {
  const [port, token] = process.env.QUADRA_DEBUG.split(':')
  const root = process.env.QUADRA_ROOT
  delete process.env.QUADRA_DEBUG
  delete process.env.QUADRA_ROOT

  const script = path.resolve(process.argv[2])
  const worker = new Worker(__filename, { workerData: { port: Number(port), token, root, script }, execArgv: [] })
  worker.once('message', () => {
    // From here the worker must not keep a finished program alive
    worker.unref()
    process.argv.splice(1, 2, script)
    // Outside this listener, so that an uncaught error really is uncaught
    setImmediate(() => require('node:module').runMain())
  })
} else {
  debug(workerData)
}

async function debug({ port, token, root, script }) {
  const inspector = require('node:inspector')
  const net = require('node:net')
  const readline = require('node:readline')
  const { pathToFileURL, fileURLToPath } = require('node:url')

  const session = new inspector.Session()
  session.connectToMainThread()
  const post = (method, params) =>
    new Promise((resolve, reject) => session.post(method, params, (error, result) => (error ? reject(error) : resolve(result))))

  const socket = net.connect(port, '127.0.0.1')
  const send = (message) => socket.write(`${JSON.stringify(message)}\n`)

  // Compiled files with a source map, by their address, and where each .ts line landed
  const compiled = new Map()
  const landed = new Map()
  try {
    for (const mapFile of findMaps(path.dirname(script))) {
      const url = pathToFileURL(mapFile.slice(0, -'.map'.length)).href
      const lines = readMap(mapFile)
      compiled.set(url.toLowerCase(), lines)
      lines.forEach((piece, at) => {
        const key = `${piece?.source.toLowerCase()}:${piece?.line}`
        if (piece && !landed.has(key)) landed.set(key, { url, line: at })
      })
    }
  } catch {
    // Without source maps the compiled code is what gets debugged
  }

  /** A breakpoint on a .ts line goes on the compiled line it became, or the next that did */
  function target(file, line) {
    for (let at = line; at < line + 6; at++) {
      const spot = landed.get(`${file.toLowerCase()}:${at}`)
      if (spot) return { url: spot.url, lineNumber: spot.line }
    }
    return { url: pathToFileURL(file).href, lineNumber: line - 1 }
  }

  let points = []
  async function setBreakpoints(list) {
    await Promise.all(points.map((breakpointId) => post('Debugger.removeBreakpoint', { breakpointId }).catch(() => {})))
    const set = await Promise.all(
      list.map(({ file, line }) => post('Debugger.setBreakpointByUrl', target(file, line)).catch(() => null)),
    )
    points = set.filter(Boolean).map((each) => each.breakpointId)
  }

  const home = pathToFileURL(path.join(root, path.sep)).href.toLowerCase()
  const mine = (url) => url.toLowerCase().startsWith(home) && !url.includes('/node_modules/')
  const WRAPPER = new Set(['exports', 'require', 'module', '__filename', '__dirname'])

  function primitive(property) {
    if (property.type === 'function') return 'function'
    return property.type === 'string' ? JSON.stringify(property.value) : property.value
  }

  function show(value) {
    if (value.type === 'string') return JSON.stringify(value.value)
    if (value.type === 'undefined') return 'undefined'
    if (value.subtype === 'null') return 'null'
    const preview = value.preview
    if (!preview || preview.entries) return value.description ?? String(value.value)
    const array = preview.subtype === 'array'
    const items = preview.properties.map((each) => (array ? primitive(each) : `${each.name}: ${primitive(each)}`))
    if (preview.overflow) items.push('…')
    if (array) return `[${items.join(', ')}]`
    const kind = preview.description === 'Object' ? '' : `${preview.description} `
    return `${kind}{${items.join(', ')}}`
  }

  // A paused frame only names its script by number
  const scripts = new Map()
  session.on('Debugger.scriptParsed', ({ params }) => scripts.set(params.scriptId, params.url))

  /** The user's file and line for a place in running code, or null for library code */
  function locate(url, zeroBased) {
    const lines = compiled.get(url.toLowerCase())
    if (lines) {
      for (let at = zeroBased; at >= Math.max(0, zeroBased - 3); at--) {
        const piece = lines[at]
        if (piece && piece.source.toLowerCase().startsWith(root.toLowerCase())) return { file: piece.source, line: piece.line }
      }
      return null
    }
    return mine(url) ? { file: fileURLToPath(url), line: zeroBased + 1 } : null
  }

  async function variables(frame) {
    const found = []
    for (const scope of frame.scopeChain) {
      if (!['local', 'block', 'catch', 'module'].includes(scope.type)) continue
      const { result } = await post('Runtime.getProperties', { objectId: scope.object.objectId, ownProperties: true, generatePreview: true })
      for (const { name, value } of result) {
        if (value && value.type !== 'function' && !WRAPPER.has(name)) found.push({ name, value: show(value) })
      }
    }
    return found.slice(0, 100)
  }

  session.on('Debugger.paused', async ({ params }) => {
    const frames = []
    for (const frame of params.callFrames) {
      const where = locate(scripts.get(frame.location.scriptId) ?? '', frame.location.lineNumber)
      if (!where) continue
      frames.push({
        name: frame.functionName || '(top level)',
        file: where.file,
        line: where.line,
        locals: await variables(frame),
      })
    }
    const thrown = params.reason === 'exception' || params.reason === 'promiseRejection'
    // Stopped somewhere that is not the user's code, carry on
    if (!frames.length) return post(thrown ? 'Debugger.resume' : 'Debugger.stepOut')
    const message = thrown ? (params.data?.description ?? '').split('\n')[0] : ''
    send({ event: 'paused', reason: thrown ? 'exception' : params.hitBreakpoints?.length ? 'breakpoint' : 'step', message, frames })
  })

  const steps = { continue: 'Debugger.resume', over: 'Debugger.stepOver', into: 'Debugger.stepInto', out: 'Debugger.stepOut' }

  socket.once('connect', async () => {
    send({ token })
    await post('Debugger.enable')
    await post('Debugger.setBlackboxPatterns', { patterns: ['^node:', '/node_modules/'] })
    await post('Debugger.setPauseOnExceptions', { state: 'uncaught' })

    let started = false
    for await (const line of readline.createInterface({ input: socket })) {
      const message = JSON.parse(line)
      if (message.cmd === 'breakpoints') {
        await setBreakpoints(message.list)
        // The first message is always the breakpoints, the program can start
        if (!started) parentPort.postMessage('ready')
        started = true
      } else await post(steps[message.cmd]).catch(() => {})
    }
  })
}
