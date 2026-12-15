// Renders an EJS page in the preview frame, which is its own origin and cannot reach the app.
// Values come from a .json file of the same name beside the template.
;(() => {
  const { template, path, console: tag } = JSON.parse(document.getElementById('__quadra_ejs').textContent)

  // Part by part, as a file name may hold characters such as # and ?
  const encode = (file) => file.split('/').map(encodeURIComponent).join('/')
  /** Where `name`, written in `file`, points */
  const resolve = (name, file) => decodeURIComponent(new URL(name, `http://page${encode(file)}`).pathname)
  const read = (file) => {
    const request = new XMLHttpRequest()
    request.open('GET', encode(file), false)
    request.send()
    return request.status === 200 ? request.responseText : null
  }
  const show = (html) => {
    document.open()
    document.write(html)
    document.close()
  }
  const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

  // ejs looks on disk for relative includes, which a browser does not have. Absolute
  // ones it leaves alone, so each template has its include paths made absolute first.
  const absolute = (source, file) =>
    source.replace(/<%[\s\S]*?%>/g, (code) =>
      code.replace(/\binclude\s*\(\s*(['"])([^'"]+)\1/g, (_, quote, name) => {
        return `include(${quote}${resolve(name, file)}${quote}`
      }),
    )

  try {
    const data = read(path.replace(/\.ejs$/i, '.json'))
    const html = ejs.render(absolute(template, path), data === null ? {} : JSON.parse(data), {
      root: '/',
      // A path built from a variable arrives as written, so it counts from the page
      includer: (written, resolved) => {
        const file = resolved ?? resolve(/\.\w+$/.test(written) ? written : `${written}.ejs`, path)
        const included = read(file)
        if (included === null) throw new Error(`Cannot include ${file.slice(1)}`)
        return { template: absolute(included, file) }
      },
    })
    // The console script goes back in, after the doctype so the page stays in standards mode
    const start = /<head[^>]*>|<html[^>]*>|<!doctype[^>]*>/i.exec(html)
    const at = start ? start.index + start[0].length : 0
    show(html.slice(0, at) + tag + html.slice(at))
  } catch (error) {
    const message = JSON.stringify(String(error.message)).replace(/</g, '\\u003c')
    show(
      `<!doctype html>${tag}<meta charset="utf-8"><title>Preview</title>` +
        `<pre style="font:13px Consolas,monospace;white-space:pre-wrap;padding:24px;color:#b3261e">${escape(error.message)}</pre>` +
        `<script>console.error(${message})<\/script>`,
    )
  }
})()
