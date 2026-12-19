/**
 * Line drawn logos and file icons on a 16 by 16 grid, one colour each.
 * Most come from the Catppuccin icon set (MIT, see glyphs/LICENSE). The database and diagram
 * ones are drawn here in the same style.
 */
const files = import.meta.glob('./glyphs/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** The drawing inside the svg tag, with every colour turned into the one the page gives it */
function inner(svg: string) {
  return svg
    .replace(/<svg[^>]*>|<\/svg>/g, '')
    .replace(/(stroke|fill)="#[0-9a-fA-F]{3,8}"/g, (_, attribute) => `${attribute}="currentColor"`)
    .replace(/\s+/g, ' ')
    .trim()
}

const drawn: Record<string, string> = {
  sqlite: '<path d="M3 14c-.3-6 3-11 10-12 .3 7-3.5 11.5-9.5 11.5M3 14l6.5-6.5M6.5 13.5c.2-2 1-3.5 2.5-5"/>',
  mongodb: '<path d="M8 1.5c2.6 2.6 4 5 4 7.5 0 2.6-1.7 4.5-4 5.5-2.3-1-4-2.9-4-5.5 0-2.5 1.4-4.9 4-7.5zM8 5.5v10"/>',
  mssql:
    '<path d="M3.5 2.5h9c.6 0 1 .4 1 1v2.5c0 .6-.4 1-1 1h-9c-.6 0-1-.4-1-1V3.5c0-.6.4-1 1-1zM3.5 9h9c.6 0 1 .4 1 1v2.5c0 .6-.4 1-1 1h-9c-.6 0-1-.4-1-1V10c0-.6.4-1 1-1zM5 4.75h.01M5 11.25h.01M8 4.75h3.5M8 11.25h3.5"/>',
  // The steaming cup of the Java logo
  java:
    '<path d="M3.5 7.5h7.2v3.2a3 3 0 01-3 3H6.5a3 3 0 01-3-3zM10.700 8.500h.8a1.600 1.600 0 010 3.200h-.8M2.500 14.500h9.400M6 2c-1.300 1 1.300 2 0 3.200M8.800 2.500c-1 .8 1 1.600 0 2.600"/>',
  diagram: '<path d="M2 2.5h4.5v3.5H2zM9.5 10H14v3.5H9.5zM6.5 4.25H8c1 0 1.5.5 1.5 1.5V10"/>',
}

const all: Record<string, string> = {}
for (const [path, svg] of Object.entries(files)) all[path.replace(/^.*\/|\.svg$/g, '')] = inner(svg)
Object.assign(all, drawn)
// MySQL has no drawing of its own, the plain database stands for it
all.mysql = all.database

export const glyphNames = Object.keys(all)
export const glyph = (name: string) => all[name] ?? all._file

/** Colours for file kinds that are not a language */
const data = '#A78BFA'
const draw = '#F5B93A'
const web = '#FF8A5C'
const quiet = '#9AA3AD'

interface Kind {
  glyph: string
  tone: string
}

/** What a file looks like in lists, by its extension or its whole name */
const byExtension: Record<string, Kind> = {
  py: { glyph: 'python', tone: '#7BE08A' },
  c: { glyph: 'c', tone: '#6EB1FF' },
  h: { glyph: 'c-header', tone: '#6EB1FF' },
  cpp: { glyph: 'cpp', tone: '#6C8CFF' },
  cc: { glyph: 'cpp', tone: '#6C8CFF' },
  cxx: { glyph: 'cpp', tone: '#6C8CFF' },
  hpp: { glyph: 'cpp-header', tone: '#6C8CFF' },
  cs: { glyph: 'csharp', tone: '#B48CFF' },
  java: { glyph: 'java', tone: '#FF7A6B' },
  class: { glyph: 'java-class', tone: '#FF7A6B' },
  js: { glyph: 'javascript', tone: '#F5D547' },
  mjs: { glyph: 'javascript', tone: '#F5D547' },
  cjs: { glyph: 'javascript', tone: '#F5D547' },
  ts: { glyph: 'typescript', tone: '#35B6F2' },
  php: { glyph: 'php', tone: '#8E96FF' },
  html: { glyph: 'html', tone: web },
  htm: { glyph: 'html', tone: web },
  ejs: { glyph: 'ejs', tone: web },
  css: { glyph: 'css', tone: '#6EB1FF' },
  svg: { glyph: 'svg', tone: web },
  json: { glyph: 'json', tone: '#F5D547' },
  md: { glyph: 'markdown', tone: '#74C7EC' },
  txt: { glyph: 'text', tone: quiet },
  log: { glyph: 'log', tone: quiet },
  csv: { glyph: 'csv', tone: '#7BE08A' },
  xml: { glyph: 'xml', tone: web },
  yaml: { glyph: 'yaml', tone: '#FF7A6B' },
  yml: { glyph: 'yaml', tone: '#FF7A6B' },
  toml: { glyph: 'toml', tone: '#FF7A6B' },
  ini: { glyph: 'properties', tone: quiet },
  conf: { glyph: 'properties', tone: quiet },
  properties: { glyph: 'properties', tone: quiet },
  env: { glyph: 'env', tone: '#F5D547' },
  sh: { glyph: 'bash', tone: '#7BE08A' },
  bash: { glyph: 'bash', tone: '#7BE08A' },
  bat: { glyph: 'batch', tone: '#7BE08A' },
  cmd: { glyph: 'batch', tone: '#7BE08A' },
  ps1: { glyph: 'powershell', tone: '#6EB1FF' },
  sql: { glyph: 'database', tone: data },
  db: { glyph: 'sqlite', tone: data },
  sqlite: { glyph: 'sqlite', tone: data },
  mongodb: { glyph: 'mongodb', tone: data },
  png: { glyph: 'image', tone: '#B48CFF' },
  jpg: { glyph: 'image', tone: '#B48CFF' },
  jpeg: { glyph: 'image', tone: '#B48CFF' },
  gif: { glyph: 'image', tone: '#B48CFF' },
  webp: { glyph: 'image', tone: '#B48CFF' },
  ico: { glyph: 'image', tone: '#B48CFF' },
  zip: { glyph: 'zip', tone: quiet },
  pdf: { glyph: 'pdf', tone: '#FF7A6B' },
  exe: { glyph: 'exe', tone: quiet },
  lock: { glyph: 'lock', tone: quiet },
  diff: { glyph: 'diff', tone: quiet },
  patch: { glyph: 'diff', tone: quiet },
  go: { glyph: 'go', tone: '#35B6F2' },
  rs: { glyph: 'rust', tone: '#FF8A5C' },
  rb: { glyph: 'ruby', tone: '#FF7A6B' },
  lua: { glyph: 'lua', tone: '#6C8CFF' },
  kt: { glyph: 'kotlin', tone: '#B48CFF' },
  swift: { glyph: 'swift', tone: '#FF8A5C' },
  dart: { glyph: 'dart', tone: '#35B6F2' },
  scala: { glyph: 'scala', tone: '#FF7A6B' },
  hs: { glyph: 'haskell', tone: '#B48CFF' },
  pl: { glyph: 'perl', tone: '#6C8CFF' },
  r: { glyph: 'r', tone: '#6EB1FF' },
  cmake: { glyph: 'cmake', tone: quiet },
  puml: { glyph: 'plantuml', tone: draw },
  plantuml: { glyph: 'plantuml', tone: draw },
  drawio: { glyph: 'drawio', tone: draw },
  mmd: { glyph: 'mermaid', tone: draw },
}
// Quadra's own diagram files
for (const extension of ['flow', 'uml', 'seq', 'erd', 'dfd', 'ucd', 'state', 'mind', 'gantt']) {
  byExtension[extension] = { glyph: 'diagram', tone: draw }
}

const byName: Record<string, Kind> = {
  'package.json': { glyph: 'package-json', tone: '#7BE08A' },
  'package-lock.json': { glyph: 'npm', tone: '#FF7A6B' },
  '.gitignore': { glyph: 'git', tone: '#FF8A5C' },
  '.gitattributes': { glyph: 'git', tone: '#FF8A5C' },
  license: { glyph: 'license', tone: quiet },
  'license.txt': { glyph: 'license', tone: quiet },
  'readme.md': { glyph: 'readme', tone: '#74C7EC' },
  makefile: { glyph: 'makefile', tone: quiet },
  dockerfile: { glyph: 'docker', tone: '#35B6F2' },
  '.env': { glyph: 'env', tone: '#F5D547' },
}

const plain: Kind = { glyph: '_file', tone: quiet }

export function kindOf(path: string): Kind {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const dot = name.lastIndexOf('.')
  return byName[name] ?? (dot >= 0 ? byExtension[name.slice(dot + 1)] : undefined) ?? plain
}
