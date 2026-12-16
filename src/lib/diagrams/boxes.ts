/**
 * Entities and classes are one cell each. Their data sits in the cell's value,
 * and this shape draws the name, fields and key tags from it.
 */
import type { Box } from './catalog'
import { screen } from './theme'

/** Swapped while rendering an export for paper */
export const paint = { theme: screen }

const LINE = 22
const PADDING = 12
const INSET = 16
const FONT = "'Familjen Grotesk', 'Segoe UI', sans-serif"

const measure = document.createElement('canvas').getContext('2d')!

function textWidth(text: string, size: number, bold = false) {
  measure.font = `${bold ? '700' : '400'} ${size}px ${FONT}`
  return measure.measureText(text).width
}

export function boxValue(box: Box) {
  const node = mxUtils.createXmlDocument().createElement('object')
  node.setAttribute('label', box.name)
  node.setAttribute('box', JSON.stringify(box))
  return node
}

export function readBox(cell: any): Box | null {
  const json = cell?.value?.getAttribute?.('box')
  if (!json) return null
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

type Line =
  | { kind: 'name' | 'stereotype' | 'text'; text: string; tags: ('PK' | 'FK')[] }
  | { kind: 'rule' }

function lines(box: Box): Line[] {
  const line = (kind: 'name' | 'stereotype' | 'text', text: string, tags: ('PK' | 'FK')[] = []): Line => ({
    kind,
    text,
    tags,
  })
  const out: Line[] = []
  if (box.stereotype) out.push(line('stereotype', `«${box.stereotype}»`))
  out.push(line('name', box.name))
  if (box.kind === 'entity') {
    for (const row of box.rows ?? []) {
      const tags: ('PK' | 'FK')[] = []
      if (row.pk) tags.push('PK')
      if (row.fk) tags.push('FK')
      out.push(line('text', row.name, tags))
    }
  } else {
    const attributes = box.attributes ?? []
    const methods = box.methods ?? []
    if (attributes.length) out.push({ kind: 'rule' }, ...attributes.map((text) => line('text', text)))
    if (methods.length) out.push({ kind: 'rule' }, ...methods.map((text) => line('text', text)))
  }
  return out
}

export function boxSize(box: Box) {
  let width = 180
  let height = PADDING * 2
  for (const line of lines(box)) {
    if (line.kind === 'rule') {
      height += 9
      continue
    }
    const tags = line.tags.length * 26
    width = Math.max(width, textWidth(line.text, 14, line.kind === 'name') + tags + INSET * 2)
    height += LINE
  }
  return { width: Math.ceil(width / 10) * 10, height }
}

class QuadraBox extends (mxRectangleShape as { new (): any }) {
  paintBackground(c: any, x: number, y: number, width: number, height: number) {
    c.begin()
    c.roundrect(x, y, width, height, 12, 12)
    c.fillAndStroke()
  }

  paintForeground(c: any, x: number, y: number, width: number, height: number) {
    const box = readBox(this.state?.cell)
    if (!box) return
    const theme = paint.theme
    // A chosen swatch colours the name too
    const stroke = this.stroke && this.stroke !== 'none' ? this.stroke : theme.border
    const title = stroke.toUpperCase() === theme.border.toUpperCase() ? theme.title : stroke

    c.setShadow(false)
    if (box.weak) {
      c.setStrokeColor(stroke)
      c.roundrect(x + 4, y + 4, width - 8, height - 8, 9, 9)
      c.stroke()
    }

    c.setFontFamily(FONT)
    const write = (left: number, middle: number, text: string, size: number, color: string, style = 0) => {
      c.setFontSize(size)
      c.setFontColor(color)
      c.setFontStyle(style)
      c.text(left, middle, 0, 0, text, 'left', 'middle', false, '', 'visible', false, 0, null)
    }

    let top = y + PADDING
    for (const line of lines(box)) {
      if (top + LINE > y + height) break
      if (line.kind === 'rule') {
        c.setStrokeColor(stroke)
        c.setStrokeWidth(1)
        c.begin()
        c.moveTo(x, top + 4.5)
        c.lineTo(x + width, top + 4.5)
        c.stroke()
        top += 9
        continue
      }
      const middle = top + LINE / 2
      if (line.kind === 'name') write(x + INSET, middle, line.text, 14, title, mxConstants.FONT_BOLD)
      else if (line.kind === 'stereotype') write(x + INSET, middle, line.text, 12, theme.soft, mxConstants.FONT_ITALIC)
      else write(x + INSET, middle, line.text, 14, theme.text)

      let tag = x + INSET + textWidth(line.text, 14) + 7
      for (const name of line.tags) {
        write(tag, middle, name, 11, name === 'PK' ? theme.pk : theme.fk, mxConstants.FONT_BOLD)
        tag += textWidth(name, 11, true) + 6
      }
      top += LINE
    }
  }
}

mxCellRenderer.registerShape('quadraBox', QuadraBox)
