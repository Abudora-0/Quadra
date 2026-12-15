/** The exported sheet: a header, the code and its output, drawn as SVG. The preview and every file format use it. */
import semibold from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-600-normal.woff2?inline'
import bold from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-700-normal.woff2?inline'
import regular from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-400-normal.woff2?inline'
import mono from '@fontsource/spline-sans-mono/files/spline-sans-mono-latin-400-normal.woff2?inline'
import type { Span, Syntax } from '../editor/setup'
import type { Segment } from '../run.svelte'
import type { Palette } from '../theme/themes'
import { pdf } from './pdf'
import { fontFace, png, rasterise, type Picture } from './raster'

export interface Content {
  course: string
  name: string
  regNo: string
  title: string
  file: string
  code: Span[][]
  /** Null leaves the output off the sheet */
  output: Segment[] | null
  numbers: boolean
  tab: number
}

export interface Colors {
  page: string
  box: string
  text: string
  label: string
  meta: string
  faint: string
  rule: string
  out: string
  outText: string
  outCommand: string
  outError: string
  outInput: string
  syntax: Record<Syntax, string>
}

/** Light, for print */
export const paper: Colors = {
  page: '#FFFFFF',
  box: '#F4F4F5',
  text: '#1F2023',
  label: '#5F6368',
  meta: '#4B4F55',
  faint: '#5F6368',
  rule: '#E1E2E5',
  out: '#1E1E1E',
  outText: '#ECECEC',
  outCommand: '#A3A3A3',
  outError: '#FF9AB3',
  outInput: '#FFD28A',
  syntax: {
    keyword: '#C2185B',
    type: '#00796B',
    function: '#1565C0',
    string: '#2E7D32',
    number: '#B84300',
    comment: '#546E7A',
  },
}

/** The editor's look, in the colours of the file's language */
export const onScreen = (theme: Palette): Colors => ({
  page: theme.editor,
  box: theme.bg,
  text: '#ECECEC',
  label: '#A3A3A3',
  meta: '#CCCCCC',
  faint: '#86909A',
  rule: theme.border,
  out: theme.raised,
  outText: '#ECECEC',
  outCommand: '#A3A3A3',
  outError: '#FF9AB3',
  outInput: '#FFD28A',
  syntax: {
    keyword: '#FF9AB3',
    type: '#9FE3D6',
    function: '#7CC4FF',
    string: '#BFE59A',
    number: '#FFD28A',
    comment: '#86909A',
  },
})

const WIDTH = 680
/** An A4 page, at this width */
const PAGE_HEIGHT = Math.round((WIDTH * 297) / 210)
const A4_POINTS = { width: 595.28, height: 841.89 }
const MARGIN = 40
const TOP = 36
const FOOTER = 46
/** Space inside a code or output box, above and below the text */
const PAD = 12
const LINE = 20
const UI = `'Familjen Grotesk', 'Segoe UI', sans-serif`
const MONO = `'Spline Sans Mono', Consolas, monospace`
const MAX_CODE_ROWS = 2000
const MAX_OUTPUT_ROWS = 500
// Below the browser's limit of 32767 px for one side of a canvas
const LARGEST = 30000

const fontFaces = [
  fontFace('Familjen Grotesk', 400, regular),
  fontFace('Familjen Grotesk', 600, semibold),
  fontFace('Familjen Grotesk', 700, bold),
  fontFace('Spline Sans Mono', 400, mono),
].join('')

/** Text is measured to wrap it, so the fonts must be there first */
export const loadFonts = () =>
  Promise.all([`400 12px ${UI}`, `700 20px ${UI}`, `400 12px ${MONO}`].map((font) => document.fonts.load(font)))

const ruler = document.createElement('canvas').getContext('2d')!

function textWidth(text: string, font: string) {
  ruler.font = font
  return ruler.measureText(text).width
}

// A program can print any byte, but XML cannot hold control characters
const clean = (text: string) => text.replace(/[^\t\n\x20-\u{d7ff}\u{e000}-\u{fffd}\u{10000}-\u{10ffff}]/gu, '')

const escape = (text: string) =>
  clean(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

// Spaces have to be kept on each text element, SVG collapses them otherwise
const write = (x: number, y: number, content: string, size: number, fill: string, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" xml:space="preserve"${extra}>${content}</text>`

interface Run {
  text: string
  color: string
}

/** Break one line of coloured text so it fits in this many character cells */
function wrap(line: Run[], columns: number, tab: number, cell: number): Run[][] {
  const chars: { char: string; color: string; size: number }[] = []
  let column = 0
  for (const { text, color } of line) {
    for (const char of clean(text)) {
      if (char === '\t') {
        do chars.push({ char: ' ', color, size: 1 })
        while (++column % tab)
        continue
      }
      // Chinese characters and emoji take more than one cell
      const size = char < '\x7f' ? 1 : Math.max(1, Math.ceil(textWidth(char, `12px ${MONO}`) / cell - 0.1))
      chars.push({ char, color, size })
      column += size
    }
  }

  const rows: Run[][] = []
  let start = 0
  do {
    let end = start
    for (let used = 0; end < chars.length && used + chars[end].size <= columns; end++) used += chars[end].size
    if (end < chars.length) {
      // Break after a space when there is one in the second half
      let space = end - 1
      while (space > (start + end) / 2 && chars[space].char !== ' ') space--
      if (chars[space].char === ' ') end = space + 1
    }
    const row: Run[] = []
    for (const { char, color } of chars.slice(start, end)) {
      if (row.at(-1)?.color === color) row.at(-1)!.text += char
      else row.push({ text: char, color })
    }
    rows.push(row)
    start = end
  } while (start < chars.length)
  return rows
}

const monoLine = (x: number, y: number, runs: Run[]) =>
  write(
    x,
    y,
    runs.map((run) => `<tspan fill="${run.color}">${escape(run.text)}</tspan>`).join(''),
    12,
    'none',
    ` font-family="${MONO}"`,
  )

/** One line of the sheet. Rows in a box get its background behind them. */
interface Row {
  height: number
  /** Space above, dropped at the top of a page */
  gap: number
  box?: 'code' | 'output'
  /** Do not leave it alone at the bottom of a page */
  keep?: boolean
  draw: (y: number) => string
}

function header(content: Content, colors: Colors): Row[] {
  const rows: Row[] = []
  if (content.course) {
    const course = escape(content.course.toUpperCase())
    rows.push({
      height: 16,
      gap: 0,
      draw: (y) => write(MARGIN, y + 11, course, 11, colors.label, ' font-weight="600" letter-spacing="1.4"'),
    })
  }
  if (content.title) {
    // Words move to the next line when the title is too long for one
    const lines = ['']
    for (const word of content.title.split(/\s+/)) {
      const last = lines.at(-1)!
      const longer = last ? `${last} ${word}` : word
      if (last && textWidth(longer, `700 20px ${UI}`) > WIDTH - 2 * MARGIN) lines.push(word)
      else lines[lines.length - 1] = longer
    }
    lines.forEach((line, i) =>
      rows.push({
        height: 26,
        gap: i ? 0 : 2,
        draw: (y) => write(MARGIN, y + 19, escape(line), 20, colors.text, ' font-weight="700"'),
      }),
    )
  }
  const who = [content.name && `Name: ${content.name}`, content.regNo && `Reg no: ${content.regNo}`].filter(Boolean)
  if (who.length) {
    const spans = who.map((part, i) => `<tspan${i ? ' dx="24"' : ''}>${escape(part)}</tspan>`).join('')
    rows.push({ height: 18, gap: rows.length ? 8 : 0, draw: (y) => write(MARGIN, y + 13, spans, 12, colors.meta) })
  }
  if (rows.length) {
    rows.push({
      height: 1,
      gap: 12,
      draw: (y) => `<rect x="${MARGIN}" y="${y}" width="${WIDTH - 2 * MARGIN}" height="1" fill="${colors.rule}"/>`,
    })
  }
  return rows
}

const label = (text: string, gap: number, colors: Colors): Row => ({
  height: 17,
  gap,
  keep: true,
  draw: (y) => write(MARGIN, y + 12, escape(text), 11, colors.label),
})

const note = (box: 'code' | 'output', hidden: number, color: string): Row => ({
  height: LINE,
  gap: 0,
  box,
  draw: (y) => write(MARGIN + 14, y + 14, `${hidden} more lines not shown`, 11, color),
})

function codeRows(content: Content, colors: Colors): Row[] {
  const cell = textWidth('0', `12px ${MONO}`)
  const gutter = content.numbers ? Math.max(32, String(content.code.length).length * cell + 18) : 14
  const columns = Math.floor((WIDTH - 2 * MARGIN - gutter - 12) / cell)

  const rows: Row[] = []
  let line = 0
  for (; line < content.code.length && rows.length < MAX_CODE_ROWS; line++) {
    const runs = content.code[line].map((span) => ({
      text: span.text,
      color: span.syntax ? colors.syntax[span.syntax] : colors.text,
    }))
    const number = line + 1
    wrap(runs, columns, content.tab, cell).forEach((part, i) =>
      rows.push({
        height: LINE,
        gap: rows.length ? 0 : 6,
        box: 'code',
        draw: (y) =>
          (content.numbers && !i
            ? write(MARGIN + gutter - 10, y + 14, `${number}`, 12, colors.faint, ` text-anchor="end" font-family="${MONO}"`)
            : '') + monoLine(MARGIN + gutter, y + 14, part),
      }),
    )
  }
  if (line < content.code.length) rows.push(note('code', content.code.length - line, colors.label))
  return rows
}

function outputRows(segments: Segment[], content: Content, colors: Colors): Row[] {
  const tints: Partial<Record<Segment['kind'], string>> = {
    command: colors.outCommand,
    err: colors.outError,
    in: colors.outInput,
  }
  const lines: Run[][] = [[]]
  for (const segment of segments) {
    const color = tints[segment.kind] ?? colors.outText
    // Without the colour codes some programs print
    const text = segment.text.replace(/\r\n?/g, '\n').replace(/\x1b\[[\d;]*m/g, '')
    text.split('\n').forEach((part, i) => {
      if (i) lines.push([])
      if (part) lines.at(-1)!.push({ text: part, color })
    })
  }
  while (lines.length && !lines.at(-1)!.length) lines.pop()

  const cell = textWidth('0', `12px ${MONO}`)
  const columns = Math.floor((WIDTH - 2 * MARGIN - 28) / cell)
  const rows: Row[] = []
  let line = 0
  for (; line < lines.length && rows.length < MAX_OUTPUT_ROWS; line++) {
    for (const part of wrap(lines[line], columns, 8, cell)) {
      rows.push({
        height: LINE,
        gap: rows.length ? 0 : 6,
        box: 'output',
        draw: (y) => monoLine(MARGIN + 14, y + 14, part),
      })
    }
  }
  if (line < lines.length) rows.push(note('output', lines.length - line, colors.outCommand))
  return rows
}

interface Placed {
  row: Row
  y: number
}

/** Share the rows out over pages no taller than `limit` */
function paginate(rows: Row[], limit: number) {
  const pages: { placed: Placed[]; end: number }[] = []
  let placed: Placed[] = []
  let y = TOP
  rows.forEach((row, i) => {
    const previous = rows[i - 1]
    const next = rows[i + 1]
    const inside = row.box ? PAD : 0
    const together = row.keep && next ? next.gap + next.height + 2 * PAD : 0
    if (placed.length && y + row.gap + inside + row.height + inside + together > limit) {
      pages.push({ placed, end: y })
      placed = []
      y = TOP
    }
    const first = !placed.length
    if (!first) y += row.gap
    if (row.box && (first || previous.box !== row.box)) y += PAD
    placed.push({ row, y })
    y += row.height
    if (row.box && next?.box !== row.box) y += PAD
  })
  pages.push({ placed, end: y })
  return pages
}

/** The boxes behind each run of code or output rows on one page */
function boxes(placed: Placed[], colors: Colors) {
  let drawn = ''
  for (let i = 0; i < placed.length; i++) {
    const { row, y } = placed[i]
    if (!row.box) continue
    let last = i
    while (placed[last + 1]?.row.box === row.box) last++
    const height = placed[last].y + placed[last].row.height - y + 2 * PAD
    const fill = row.box === 'code' ? colors.box : colors.out
    drawn += `<rect x="${MARGIN}" y="${y - PAD}" width="${WIDTH - 2 * MARGIN}" height="${height}" rx="8" fill="${fill}"/>`
    i = last
  }
  return drawn
}

/** One tall sheet, or A4 pages when `paged` */
export function drawSheet(content: Content, colors: Colors, paged: boolean): Picture[] {
  const top = header(content, colors)
  const rows = [
    ...top,
    label(content.file, top.length ? 14 : 0, colors),
    ...codeRows(content, colors),
    ...(content.output ? [label('Output', 14, colors), ...outputRows(content.output, content, colors)] : []),
  ]
  const pages = paginate(rows, paged ? PAGE_HEIGHT - FOOTER : Infinity)

  return pages.map(({ placed, end }, i) => {
    const height = paged ? PAGE_HEIGHT : Math.ceil(end + FOOTER)
    const footer =
      write(MARGIN, height - 20, 'Made with Quadra', 10, colors.faint) +
      write(WIDTH - MARGIN, height - 20, `Page ${i + 1} of ${pages.length}`, 10, colors.faint, ' text-anchor="end"')
    const text =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" ` +
      `font-family="${UI}">` +
      `<rect width="${WIDTH}" height="${height}" fill="${colors.page}"/>` +
      boxes(placed, colors) +
      placed.map(({ row, y }) => row.draw(y)).join('') +
      footer +
      `</svg>`
    return { text, width: WIDTH, height }
  })
}

// The preview uses the app's own fonts, a saved picture has to carry them
const withFonts = (picture: Picture) => ({ ...picture, text: picture.text.replace('>', `><style>${fontFaces}</style>`) })

export async function sheetFile(content: Content, colors: Colors, format: 'png' | 'pdf' | 'svg') {
  const sheets = drawSheet(content, colors, format === 'pdf').map(withFonts)
  if (format === 'svg') return new TextEncoder().encode(sheets[0].text)
  if (format === 'png') return png(await rasterise(sheets[0], LARGEST))
  // One page at a time, so a long file does not hold every page in memory
  return pdf(sheets.map((sheet) => ({ ...A4_POINTS, canvas: () => rasterise(sheet, LARGEST) })))
}
