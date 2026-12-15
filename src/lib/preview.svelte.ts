/** The live preview's page, kept while other tools are on screen. */
import { allFiles, findNode, project } from './project.svelte'

export const sizes = { Desktop: 1024, Tablet: 768, Phone: 390 }
export type Size = keyof typeof sizes

export interface Log {
  id: number
  level: 'log' | 'info' | 'warn' | 'error' | 'debug'
  text: string
  /** Project file that wrote it, '' when unknown */
  file: string
  line: number | null
}

const MAX_LOGS = 500

export const preview = $state({
  port: 0,
  root: '',
  /** Where the frame was last sent, '' until there is a page */
  src: '',
  /** Where it is now, after any links followed inside it */
  address: '',
  /** Bumped to build a fresh frame */
  frame: 0,
  /** Addresses visited, for the Back button */
  trail: [] as string[],
  /** The editor's file when the preview last followed it */
  followed: '',
  size: 'Desktop' as Size,
  logs: [] as Log[],
})

export const isPage = (path: string) => /\.(html?|php|ejs)$/i.test(path)
export const isWebFile = (path: string) => /\.(html?|php|ejs|css|m?js|json|svg)$/i.test(path)

export const urlPath = (file: string) => `/${file.split('/').map(encodeURIComponent).join('/')}`

/** The project file an address shows. A folder address shows its index page. */
export function filePath(address: string) {
  let path = address.split(/[?#]/)[0].slice(1)
  try {
    path = decodeURIComponent(path)
  } catch {
    return path
  }
  if (path && !path.endsWith('/')) return path
  return ['index.html', 'index.htm', 'index.php', 'index.ejs'].map((name) => path + name).find((file) => findNode(file)) ?? ''
}

/** The page shown when the editor is not on one. */
export function defaultPage() {
  const pages = allFiles().filter((file) => isPage(file.path))
  const index = pages.find((file) => /^index\.(html?|php|ejs)$/i.test(file.path))
  return (index ?? pages[0])?.path
}

/** The frame is now at this address. */
export function arrived(address: string) {
  preview.address = address
  if (preview.trail.at(-1) !== address) preview.trail.push(address)
}

export function show(address: string) {
  preview.src = address
  preview.logs = []
  preview.frame++
  arrived(address)
}

export function back() {
  preview.trail.pop()
  const last = preview.trail.at(-1)
  if (last) show(last)
}

/** Start again when another project is opened. */
export function forProject(root: string) {
  if (preview.root === root) return
  Object.assign(preview, { root, src: '', address: '', trail: [], followed: '', logs: [] })
}

export function chooseFirstPage() {
  if (preview.src && findNode(filePath(preview.src))) return
  const active = project.active
  const page = active && isPage(active) ? active : defaultPage()
  if (page) show(urlPath(page))
  else preview.src = preview.address = ''
}

let nextId = 0

export function addLog(level: Log['level'], text: string, url: string, line: number | null) {
  let file = ''
  // Full addresses of this project's files become short names
  if (url.startsWith(`http://localhost:${preview.port}/`)) file = filePath(new URL(url).pathname)
  preview.logs.push({ id: nextId++, level, text, file, line: file ? line : null })
  if (preview.logs.length > MAX_LOGS) preview.logs.shift()
}
