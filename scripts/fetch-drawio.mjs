// Puts the parts of draw.io that Quadra uses into public/drawio, once.
// Pinned to one release and its checksum. Pass a path to use a draw.war you already have.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const VERSION = '32.8.3'
const SHA256 = '2aaaa5f736f2db4ab25c24ded49869d00a631856bc7f54bb23a22478fbf65470'
const URL = `https://github.com/jgraph/drawio/releases/download/v${VERSION}/draw.war`
const TARGET = 'public/drawio'
const STAMP = join(TARGET, 'version.txt')

if (existsSync(STAMP) && readFileSync(STAMP, 'utf8').trim() === VERSION) process.exit(0)

const work = join(tmpdir(), `quadra-drawio-${process.pid}`)
mkdirSync(work, { recursive: true })
try {
  let war = process.argv[2]
  if (!war) {
    console.log(`Downloading draw.io ${VERSION} (55 MB)`)
    const reply = await fetch(URL, { headers: { 'User-Agent': 'quadra-build' } })
    if (!reply.ok) throw new Error(`Download failed: ${reply.status}`)
    war = join(work, 'draw.war')
    writeFileSync(war, Buffer.from(await reply.arrayBuffer()))
  }
  if (createHash('sha256').update(readFileSync(war)).digest('hex') !== SHA256) {
    throw new Error('draw.war does not match the pinned checksum')
  }

  // A war is a zip, which the tar that ships with Windows can read
  const tar = join(process.env.SystemRoot, 'System32', 'tar.exe')
  const extract = (archive, ...files) => execFileSync(tar, ['-xf', archive, '-C', work, ...files])
  extract(war, 'js/app.min.js', 'js/mermaid/drawio-mermaid.min.js', 'mxgraph/images', 'WEB-INF/lib/commons-codec-1.15.jar')
  // The full Apache 2.0 text, which the download only carries inside a library
  extract(join(work, 'WEB-INF/lib/commons-codec-1.15.jar'), 'META-INF/LICENSE.txt')

  rmSync(TARGET, { recursive: true, force: true })
  mkdirSync(TARGET, { recursive: true })
  copyFileSync(join(work, 'js/app.min.js'), join(TARGET, 'app.min.js'))
  copyFileSync(join(work, 'js/mermaid/drawio-mermaid.min.js'), join(TARGET, 'mermaid.min.js'))
  cpSync(join(work, 'mxgraph/images'), join(TARGET, 'images'), { recursive: true })
  copyFileSync(join(work, 'META-INF/LICENSE.txt'), join(TARGET, 'LICENSE.txt'))
  writeFileSync(
    join(TARGET, 'NOTICE.txt'),
    `Diagram editing uses parts of draw.io ${VERSION}, Copyright JGraph Ltd and draw.io AG,\n` +
      'licensed under the Apache License 2.0 (see LICENSE.txt). The files are unmodified.\n',
  )
  writeFileSync(STAMP, `${VERSION}\n`)
  console.log(`draw.io ${VERSION} is in ${TARGET}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
