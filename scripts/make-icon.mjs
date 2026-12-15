// Draws the app icon and the setup sidebar from the logo in src/lib/ui/mark.ts.
// From 40 px up the mark sits on a dark tile. Below that the four tiles stand
// alone, snapped to whole pixels, and the smallest sizes leave the glyphs off.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'
import { GAP, RADIUS, SIDE, STROKE, tiles } from '../src/lib/ui/mark.ts'

const BACK = '#1C1C1C'
const EDGE = '#404040'

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))

const box = (x, y, width, height, radius, colour) => ({ x, y, width, height, radius, colour: rgb(colour) })

/** One tool's tile and its glyph, `side` pixels across */
function tile({ colour, lines, boxes = [] }, x, y, side, glyph = true) {
  const unit = side / SIDE
  const back = box(x, y, side, side, RADIUS * unit, colour)
  if (!glyph) return [back]
  const move = ([px, py]) => [x + px * unit, y + py * unit]
  return [
    back,
    { lines: lines.map((line) => line.map(move)), half: Math.max(STROKE * unit, 1.1) / 2, colour: rgb('#FFFFFF') },
    ...boxes.map(([bx, by, width, height]) => box(x + bx * unit, y + by * unit, width * unit, height * unit, 0.7 * unit, '#FFFFFF')),
  ]
}

/** All four, from `origin`, `side` across with `gap` between */
const mark = (origin, side, gap, glyph) =>
  tiles.flatMap((each, i) => tile(each, origin + (i % 2) * (side + gap), origin + (i > 1) * (side + gap), side, glyph))

function shapes(size) {
  if (size < 40) {
    const margin = size <= 24 ? 0 : Math.round(size / 28)
    const side = Math.round((size - 2 * margin - size / 14) / 2)
    return mark(margin, side, size - 2 * margin - 2 * side, size >= 24)
  }
  const border = Math.max(1, size / 96)
  const unit = (size * 0.72) / (2 * SIDE + GAP)
  return [
    box(0, 0, size, size, size / 4, EDGE),
    box(border, border, size - 2 * border, size - 2 * border, size / 4 - border, BACK),
    ...mark((size - (2 * SIDE + GAP) * unit) / 2, SIDE * unit, GAP * unit),
  ]
}

/** Distance from a point to the line between a and b */
function away(px, py, [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay]
  const along = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - ax - along * dx, py - ay - along * dy)
}

/** Each stroke segment with the square it can reach, so most samples skip it */
function segments({ lines, half }) {
  return lines.flatMap((line) =>
    line.slice(1).map((b, i) => {
      const a = line[i]
      const [xs, ys] = [[a[0], b[0]], [a[1], b[1]]]
      return { a, b, left: Math.min(...xs) - half, right: Math.max(...xs) + half, top: Math.min(...ys) - half, bottom: Math.max(...ys) + half }
    }),
  )
}

function inside(shape, px, py) {
  if (shape.lines) {
    shape.segments ??= segments(shape)
    return shape.segments.some(
      (s) => px >= s.left && px <= s.right && py >= s.top && py <= s.bottom && away(px, py, s.a, s.b) <= shape.half,
    )
  }
  const { x, y, width, height, radius } = shape
  if (px < x || py < y || px > x + width || py > y + height) return false
  const dx = Math.max(x + radius - px, 0, px - (x + width - radius))
  const dy = Math.max(y + radius - py, 0, py - (y + height - radius))
  return dx * dx + dy * dy <= radius * radius
}

/** Each pixel is the average of 8 by 8 samples, which smooths the curves */
function pixels(size) {
  const layers = shapes(size).reverse()
  const data = Buffer.alloc(size * size * 4)
  const samples = 8
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0]
      let covered = 0
      for (let i = 0; i < samples * samples; i++) {
        const px = x + ((i % samples) + 0.5) / samples
        const py = y + (Math.floor(i / samples) + 0.5) / samples
        const top = layers.find((shape) => inside(shape, px, py))
        if (!top) continue
        covered++
        top.colour.forEach((value, c) => (sum[c] += value))
      }
      if (!covered) continue
      data.set([...sum.map((value) => Math.round(value / covered)), Math.round((255 * covered) / samples ** 2)], (y * size + x) * 4)
    }
  }
  return data
}

function chunk(type, body) {
  const data = Buffer.concat([Buffer.from(type), body])
  const out = Buffer.alloc(data.length + 8)
  out.writeUInt32BE(body.length, 0)
  data.copy(out, 4)
  out.writeUInt32BE(crc32(data), data.length + 4)
  return out
}

function png(size) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 6], 8) // 8 bits a channel, with alpha
  const image = pixels(size)
  // Every row starts with a filter byte, 0 for none
  const rows = Buffer.concat(Array.from({ length: size }, (_, y) => Buffer.concat([Buffer.alloc(1), image.subarray(y * size * 4, (y + 1) * size * 4)])))
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function ico(sizes) {
  const images = sizes.map(png)
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let offset = head.length
  sizes.forEach((size, i) => {
    const at = 6 + 16 * i
    head.set([size % 256, size % 256], at)
    head.writeUInt16LE(1, at + 4)
    head.writeUInt16LE(32, at + 6)
    head.writeUInt32LE(images[i].length, at + 8)
    head.writeUInt32LE(offset, at + 12)
    offset += images[i].length
  })
  return Buffer.concat([head, ...images])
}

/** The panel beside the first and last setup pages, a plain 24 bit bitmap */
function sidebar(width, height) {
  const side = width * 0.26
  const gap = side * (GAP / SIDE)
  const left = (width - 2 * side - gap) / 2
  const layers = tiles
    .flatMap((each, i) => tile(each, left + (i % 2) * (side + gap), height * 0.2 + (i > 1) * (side + gap), side))
    .reverse()
  const stride = Math.ceil((width * 3) / 4) * 4
  const file = Buffer.alloc(54 + stride * height)
  file.write('BM')
  file.writeUInt32LE(file.length, 2)
  file.writeUInt32LE(54, 10)
  file.writeUInt32LE(40, 14)
  file.writeInt32LE(width, 18)
  file.writeInt32LE(height, 22)
  file.writeUInt16LE(1, 26)
  file.writeUInt16LE(24, 28)
  const back = rgb(BACK)
  const samples = 4
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0]
      for (let i = 0; i < samples * samples; i++) {
        const px = x + ((i % samples) + 0.5) / samples
        const py = y + (Math.floor(i / samples) + 0.5) / samples
        const colour = layers.find((shape) => inside(shape, px, py))?.colour ?? back
        colour.forEach((value, c) => (sum[c] += value))
      }
      // Rows run bottom up, and each pixel is blue, green, red
      const [r, g, b] = sum.map((value) => Math.round(value / samples ** 2))
      file.set([b, g, r], 54 + (height - 1 - y) * stride + x * 3)
    }
  }
  return file
}

writeFileSync(new URL('../installer/sidebar.bmp', import.meta.url), sidebar(192, 425))

const icons = new URL('../src-tauri/icons/', import.meta.url)
// Tauri takes the window icon from the first entry, so 32 leads
writeFileSync(new URL('icon.ico', icons), ico([32, 16, 20, 24, 40, 48, 64, 128, 256]))
for (const [name, size] of [['32x32.png', 32], ['128x128.png', 128], ['128x128@2x.png', 256], ['icon.png', 512]]) {
  writeFileSync(new URL(name, icons), png(size))
}
