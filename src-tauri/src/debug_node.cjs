// Runs a script under Node's own inspector. A worker thread drives it, so it can
// still talk to Quadra while the program's thread is paused.
const path = require('node:path')
const { isMainThread, parentPort, Worker, workerData } = require('node:worker_threads')

if (isMainThread) {
  const [port, token] = process.env.QUADRA_DEBUG.split(':')
  const root = process.env.QUADRA_ROOT
  delete process.env.QUADRA_DEBUG
  delete process.env.QUADRA_ROOT

  const script = path.resolve(process.argv[2])
  const worker = new Worker(__filename, { workerData: { port: Number(port), token, root }, execArgv: [] })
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

async function debug({ port, token, root }) {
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

  let points = []
  async function setBreakpoints(list) {
    await Promise.all(points.map((breakpointId) => post('Debugger.removeBreakpoint', { breakpointId }).catch(() => {})))
    const set = await Promise.all(
      list.map(({ file, line }) =>
        post('Debugger.setBreakpointByUrl', { url: pathToFileURL(file).href, lineNumber: line - 1 }).catch(() => null),
      ),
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
      const url = scripts.get(frame.location.scriptId) ?? ''
      if (!mine(url)) continue
      frames.push({
        name: frame.functionName || '(top level)',
        file: fileURLToPath(url),
        line: frame.location.lineNumber + 1,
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
