/** Mermaid text from a drawing, and a drawing from Mermaid text. */
import { boxSize, boxValue, readBox } from './boxes'
import { findConnector, findShape, type Box, type DiagramType, type Row } from './catalog'
import { connectorOf, labelOf, styleOf } from './cells'

// ---- drawing to code ----

/** Mermaid labels in quotes, with what would end them escaped */
const quoted = (text: string) => `"${text.replace(/"/g, '#quot;').replace(/\n/g, '<br>')}"`

/** A name Mermaid accepts where it cannot be quoted */
const word = (text: string) => text.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'unnamed'

const byPosition = (a: any, b: any) => (a.geometry?.x ?? 0) - (b.geometry?.x ?? 0)

/** Every vertex and edge, including those inside groups */
function allCells(model: any) {
  const cells: any[] = Object.values(model.cells)
  return {
    vertices: cells.filter((cell) => cell.vertex && !model.isEdge(cell.parent)),
    edges: cells.filter((cell) => cell.edge && cell.source && cell.target),
  }
}

function flowNode(cell: any, id: string) {
  const style = styleOf(cell)
  const text = quoted(labelOf(cell) || ' ')
  if (style.shape === 'rhombus') return `${id}{${text}}`
  if (style.shape?.startsWith('cylinder')) return `${id}[(${text})]`
  if (style.shape === 'parallelogram') return `${id}[/${text}/]`
  if (style.shape === 'process') return `${id}[[${text}]]`
  if (style.shape === 'ellipse') return `${id}((${text}))`
  if (style.arcSize === '50') return `${id}([${text}])`
  return `${id}[${text}]`
}

function flowchart(model: any, direction: string) {
  const { vertices, edges } = allCells(model)
  const ids = new Map(vertices.map((cell, i) => [cell, `n${i + 1}`]))
  const lines = [`flowchart ${direction}`]
  // A box holding other boxes is a subgraph
  const isGroup = (cell: any) => childrenOf(cell).some((child) => child.vertex)
  const write = (cell: any, indent: string) => {
    if (!isGroup(cell)) {
      lines.push(indent + flowNode(cell, ids.get(cell)!))
      return
    }
    lines.push(`${indent}subgraph ${ids.get(cell)}[${quoted(labelOf(cell) || ' ')}]`)
    for (const child of childrenOf(cell)) if (ids.has(child)) write(child, `${indent}  `)
    lines.push(`${indent}end`)
  }
  for (const cell of vertices) if (!ids.has(cell.parent)) write(cell, '  ')
  for (const edge of edges) {
    const from = ids.get(edge.source)
    const to = ids.get(edge.target)
    if (!from || !to) continue
    const link = connectorOf(edge, 'flow').id
    const arrow = link === 'line' ? '---' : link === 'dashed' ? '-.->' : '-->'
    const label = labelOf(edge)
    lines.push(`  ${from} ${arrow}${label ? `|${quoted(label)}|` : ''} ${to}`)
  }
  return lines.join('\n')
}

function erDiagram(model: any) {
  const { vertices, edges } = allCells(model)
  const lines = ['erDiagram']
  const marks = { '1n': '||--o{', nm: '}o--o{', '11': '||--||' } as Record<string, string>
  for (const edge of edges) {
    const from = readBox(edge.source)
    const to = readBox(edge.target)
    if (!from || !to) continue
    const mark = marks[connectorOf(edge, 'er').id]
    lines.push(`  ${word(from.name)} ${mark} ${word(to.name)} : ${quoted(labelOf(edge))}`)
  }
  for (const cell of vertices) {
    const box = readBox(cell)
    if (!box) continue
    const rows = (box.rows ?? []).filter((row) => row.name.trim())
    if (!rows.length) {
      lines.push(`  ${word(box.name)}`)
      continue
    }
    lines.push(`  ${word(box.name)} {`)
    for (const row of rows) {
      const type = row.type.trim().replace(/[^\w()[\]-]+/g, '_') || 'any'
      const keys = [row.pk && 'PK', row.fk && 'FK'].filter(Boolean).join(', ')
      lines.push(`    ${type} ${word(row.name)}${keys ? ` ${keys}` : ''}`)
    }
    lines.push('  }')
  }
  return lines.join('\n')
}

function classDiagram(model: any) {
  const { vertices, edges } = allCells(model)
  const lines = ['classDiagram']
  for (const cell of vertices) {
    const box = readBox(cell)
    if (!box) continue
    const members = [...(box.attributes ?? []), ...(box.methods ?? [])].filter((text) => text.trim())
    if (box.stereotype) members.unshift(`<<${box.stereotype}>>`)
    if (!members.length) lines.push(`  class ${word(box.name)}`)
    else lines.push(`  class ${word(box.name)} {`, ...members.map((text) => `    ${text.replace(/[{}]/g, '')}`), '  }')
  }
  const arrows: Record<string, string> = {
    association: '--',
    directed: '-->',
    inheritance: '--|>',
    implementation: '..|>',
    aggregation: 'o--',
    composition: '*--',
    dependency: '..>',
  }
  for (const edge of edges) {
    const from = readBox(edge.source)
    const to = readBox(edge.target)
    if (!from || !to) continue
    const label = labelOf(edge).replace(/\n/g, ' ')
    lines.push(`  ${word(from.name)} ${arrows[connectorOf(edge, 'class').id]} ${word(to.name)}${label ? ` : ${label}` : ''}`)
  }
  return lines.join('\n')
}

const isLifeline = (cell: any) => styleOf(cell).shape === 'umlLifeline'

/** The lifeline a message end belongs to, which may be an activation bar on it */
function lifelineOf(cell: any) {
  while (cell && !isLifeline(cell)) cell = cell.parent
  return cell
}

function sequence(model: any, height: (edge: any) => number) {
  const { vertices, edges } = allCells(model)
  const lifelines = vertices.filter(isLifeline).sort(byPosition)
  const ids = new Map(lifelines.map((cell, i) => [cell, `p${i + 1}`]))
  const lines = ['sequenceDiagram']
  for (const cell of lifelines) {
    const kind = /actor/i.test(styleOf(cell).participant ?? '') ? 'actor' : 'participant'
    const name = labelOf(cell).replace(/\n/g, ' ').replace(/^:/, '') || ids.get(cell)!
    lines.push(`  ${kind} ${ids.get(cell)} as ${name}`)
  }
  const arrows: Record<string, string> = { message: '->>', async: '-)', reply: '-->>' }
  for (const edge of [...edges].sort((a, b) => height(a) - height(b))) {
    const from = ids.get(lifelineOf(edge.source))
    const to = ids.get(lifelineOf(edge.target))
    if (!from || !to) continue
    const text = labelOf(edge).replace(/\n/g, ' ') || 'message'
    lines.push(`  ${from}${arrows[connectorOf(edge, 'seq').id]}${to}: ${text}`)
  }
  return lines.join('\n')
}

export function toMermaid(model: any, type: DiagramType, direction: string, height: (edge: any) => number) {
  if (type === 'flow') return flowchart(model, direction)
  if (type === 'er') return erDiagram(model)
  if (type === 'class') return classDiagram(model)
  if (type === 'seq') return sequence(model, height)
  return null
}

// ---- code to drawing ----

const openings: Partial<Record<DiagramType, { pattern: RegExp; example: string }>> = {
  flow: { pattern: /^(flowchart|graph)\b/, example: 'flowchart TD' },
  er: { pattern: /^erDiagram\b/, example: 'erDiagram' },
  class: { pattern: /^classDiagram(-v2)?\b/, example: 'classDiagram' },
  seq: { pattern: /^sequenceDiagram\b/, example: 'sequenceDiagram' },
}

const THEMED = ['fillColor', 'strokeColor', 'fontColor', 'fontFamily', 'fontSize', 'swimlaneFillColor', 'labelBackgroundColor', 'lifelineColor']

/** Drop the converter's colours and fonts, so the drawing follows the theme */
function themed(style: string) {
  return style
    .split(';')
    .filter((part) => {
      const [key, value] = part.split('=')
      return !THEMED.includes(key) || value === 'none'
    })
    .join(';')
}

const childrenOf = (cell: any): any[] => cell.children ?? []

function asBox(cell: any, box: Box) {
  const template = box.kind === 'entity' ? findShape('entity')! : findShape('class')!
  const { x, y, width } = cell.geometry
  const size = boxSize(box)
  cell.style = template.style
  cell.value = boxValue(box)
  cell.children = null
  cell.geometry = new mxGeometry(x + Math.max(0, (width - size.width) / 2), y, size.width, size.height)
}

function entity(table: any): Box {
  const rows: Row[] = childrenOf(table).map((row) => {
    const [type = '', name = '', keys = ''] = childrenOf(row).map(labelOf)
    return { type, name, pk: /PK/.test(keys), fk: /FK/.test(keys) }
  })
  return { kind: 'entity', name: labelOf(table), rows }
}

function umlClass(lane: any): Box {
  const box: Box = { kind: 'class', name: labelOf(lane), attributes: [], methods: [] }
  let past = false
  for (const child of childrenOf(lane)) {
    if (styleOf(child).shape === 'line') {
      past = true
      continue
    }
    const text = labelOf(child)
    if (/^«.*»$/.test(text)) box.stereotype = text.slice(1, -1)
    else if (text) (past ? box.methods! : box.attributes!).push(text)
  }
  return box
}

/** Which of our connectors an imported edge is, and whether its ends are the other way round */
function importedLink(style: Record<string, string>, type: DiagramType): [id: string, swap: boolean] {
  const start = style.startArrow ?? 'none'
  const end = style.endArrow ?? 'classic'
  const dashed = style.dashed === '1'
  if (type === 'er') {
    const many = (mark: string) => /Many/i.test(mark)
    if (many(start) && many(end)) return ['nm', false]
    if (many(start)) return ['1n', true]
    return many(end) ? ['1n', false] : ['11', false]
  }
  if (type === 'class') {
    // Mermaid draws the mark on whichever side the code put it, we keep it on one
    if (/Extension/.test(start)) return [dashed ? 'implementation' : 'inheritance', true]
    if (/Extension/.test(end)) return [dashed ? 'implementation' : 'inheritance', false]
    const diamond = (mark: string) => /Composition|diamond/i.test(mark)
    const kind = (fill?: string) => (fill === '0' ? 'aggregation' : 'composition')
    if (diamond(start)) return [kind(style.startFill), false]
    if (diamond(end)) return [kind(style.endFill), true]
    if (end !== 'none') return [dashed ? 'dependency' : 'directed', false]
    if (start !== 'none') return [dashed ? 'dependency' : 'directed', true]
    return ['association', false]
  }
  if (end === 'none') return ['line', false]
  return [dashed ? 'dashed' : 'arrow', false]
}

const KEPT = ['exitX', 'exitY', 'entryX', 'entryY', 'exitDx', 'exitDy', 'entryDx', 'entryDy']

function relink(edge: any, type: DiagramType) {
  const style = styleOf(edge)
  const [id, swap] = importedLink(style, type)
  const connector = findConnector(id)!
  const geometry = edge.geometry.clone()
  let kept = ''
  if (swap) {
    ;[edge.source, edge.target] = [edge.target, edge.source]
    geometry.points?.reverse()
  } else {
    kept = KEPT.filter((key) => style[key] !== undefined)
      .map((key) => `${key}=${style[key]};`)
      .join('')
  }
  edge.geometry = geometry
  edge.style = connector.style + kept
  edge.value = mxUtils.htmlEntities(labelOf(edge))
}

/** Which of our flowchart shapes an imported node is */
function flowShape(style: Record<string, string>) {
  if (style.shape === 'rhombus') return 'decision'
  if (style.shape?.startsWith('cylinder')) return 'database'
  if (style.shape === 'parallelogram') return 'io'
  if (style.shape === 'process') return 'subprocess'
  if (style.shape === 'ellipse') return 'junction'
  if (style.arcSize === '50') return 'terminator'
  return null
}

const GAP = 48

/** Our boxes are not the size the converter laid out for, so move apart what now overlaps */
function spread(model: any) {
  const layer = model.getRoot().getChildAt(0)
  const boxes = childrenOf(layer)
    .filter((cell) => cell.vertex)
    .sort((a, b) => a.geometry.y - b.geometry.y || byPosition(a, b))
  const placed: any[] = []
  for (const cell of boxes) {
    const geometry = cell.geometry
    let hit
    while (
      (hit = placed.find(
        (other) =>
          geometry.x < other.x + other.width + GAP &&
          other.x < geometry.x + geometry.width + GAP &&
          geometry.y < other.y + other.height + GAP &&
          other.y < geometry.y + geometry.height + GAP,
      ))
    ) {
      // Sideways when the two share a row, otherwise down
      if (Math.abs(geometry.y - hit.y) < hit.height / 2) geometry.x = hit.x + hit.width + GAP
      else geometry.y = hit.y + hit.height + GAP
    }
    placed.push(geometry)
  }
  // Routes made for the old places would cross the boxes
  for (const edge of childrenOf(layer).filter((cell) => cell.edge)) {
    edge.geometry.points = null
    edge.style = edge.style.replace(/(exit|entry)(X|Y|Dx|Dy)=[^;]*;/g, '')
  }
}

/** The converter writes a message to itself as a bare loop with a loose text beside it */
function adoptLabels(model: any) {
  const cells = childrenOf(model.getRoot().getChildAt(0))
  const texts = cells.filter((cell) => cell.vertex && styleOf(cell).shape === 'text')
  for (const edge of cells.filter((cell) => cell.edge && cell.source === cell.target && !labelOf(cell))) {
    const y = edge.geometry.points?.[0]?.y
    if (y === undefined || !texts.length) continue
    const nearest = texts.reduce((a, b) => (Math.abs(a.geometry.y - y) <= Math.abs(b.geometry.y - y) ? a : b))
    edge.value = nearest.value
    model.remove(texts.splice(texts.indexOf(nearest), 1)[0])
  }
}

/** A model holding what the code describes. Throws with a readable message. */
export function fromMermaid(code: string, type: DiagramType) {
  const opening = openings[type]!
  const [first, ...statements] = code
    .replace(/^\s*---[\s\S]*?\n---/, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('%%'))
  if (!first) return new mxGraphModel()
  if (!opening.pattern.test(first)) throw new Error(`This diagram's code starts with ${opening.example}`)

  const xml = mxMermaidToDrawio.parseText(code)
  const doc = mxUtils.parseXml(xml)
  const model = new mxGraphModel()
  new mxCodec(doc).decode(doc.documentElement, model)

  const visit = (cell: any) => {
    const style = styleOf(cell)
    if (cell.edge) {
      if (type !== 'seq') relink(cell, type)
      else {
        const reply = style.dashed === '1'
        const id = reply ? 'reply' : /open|async/.test(style.endArrow ?? '') ? 'async' : 'message'
        cell.style = `${themed(cell.style)};link=${id};`
      }
    } else if (cell.vertex) {
      if (type === 'er' && style.shape === 'table') return asBox(cell, entity(cell))
      if (type === 'class' && style.shape === 'swimlane') return asBox(cell, umlClass(cell))
      const known = type === 'flow' ? flowShape(style) : null
      cell.style = known ? findShape(known)!.style : themed(cell.style ?? '')
      // Lifelines look like the ones dragged from the panel: one head, dashed line
      if (style.shape === 'umlLifeline') cell.style += ';lifelineMirror=0;lifelineDashed=1;'
    }
    childrenOf(cell).slice().forEach(visit)
  }
  // The converter skips what it cannot read, so broken code comes back as nothing
  if (statements.length && !childrenOf(model.getRoot().getChildAt(0)).some((cell) => cell.vertex)) {
    throw new Error('Nothing here can be drawn yet, check the code')
  }
  childrenOf(model.getRoot()).forEach((layer) => childrenOf(layer).slice().forEach(visit))
  if (type === 'er' || type === 'class') spread(model)
  if (type === 'seq') adoptLabels(model)
  return model
}

/** The direction a flowchart was written in, kept when the code is rewritten */
export const directionOf = (code: string) => /^\s*(?:flowchart|graph)\s+(TB|TD|BT|LR|RL)\b/m.exec(code)?.[1] ?? 'TD'
