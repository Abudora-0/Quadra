// Draws the app icon and the setup sidebar from the four-tile logo.
// From 40 px up the mark sits on a dark tile, below that the four tiles stand
// alone and are snapped to whole pixels so they stay sharp.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const COLOURS = ['#C8F25A', '#7CC4FF', '#9FE3D6', '#E4EEE9']
/** A radius of half the side makes a circle: Data and Diagrams are round */
const ROUND = [false, true, true, false]

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))

const square = (x, y, side, radius, colour) => ({ x, y, side, radius, colour: rgb(colour) })

/** The four tiles, starting at `origin`, two of `tile` with `gap` between */
const mark = (origin, tile, gap) =>
  COLOURS.map((colour, i) =>
    square(origin + (i % 2) * (tile + gap), origin + (i > 1) * (tile + gap), tile, ROUND[i] ? tile / 2 : tile / 3, colour),
  )

function shapes(size) {
  if (size < 40) {
    const margin = Math.max(1, Math.round(size / 28))
    const tile = Math.round((size - 2 * margin - size / 14) / 2)
    const tiles = mark(margin, tile, size - 2 * margin - 2 * tile)
    // A fine edge, or the pale tile is lost on a light taskbar
    const pale = tiles[3]
    const radius = pale.radius - 1
    return [...tiles.slice(0, 3), { ...pale, colour: rgb('#A3BAB4') }, square(pale.x + 1, pale.y + 1, pale.side - 2, radius, COLOURS[3])]
  }
  const border = Math.max(1, size / 96)
  const unit = (size * 0.65) / 28
  return [
    square(0, 0, size, size / 4, '#2B6A70'),
    square(border, border, size - 2 * border, size / 4 - border, '#0A1F21'),
    ...mark((size - 26 * unit) / 2, 12 * unit, 2 * unit),
  ]
}

function inside({ x, y, side, radius }, px, py) {
  if (px < x || py < y || px > x + side || py > y + side) return false
  const dx = Math.max(x + radius - px, 0, px - (x + side - radius))
  const dy = Math.max(y + radius - py, 0, py - (y + side - radius))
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
  const unit = (width * 0.5) / 28
  const layers = mark((width - 26 * unit) / 2, 12 * unit, 2 * unit).map((shape) => ({ ...shape, y: shape.y + height * 0.12 }))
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
  const back = rgb('#0A1F21')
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
