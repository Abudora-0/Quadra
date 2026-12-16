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

/** DFD and use case have no Mermaid kind of their own, so flowchart shapes stand for theirs */
function flowNode(cell: any, id: string, type: DiagramType) {
  const style = styleOf(cell)
  const text = quoted(labelOf(cell) || ' ')
  if (type === 'dfd') {
    if (style.shape === 'ellipse') return `${id}((${text}))`
    if (style.shape === 'partialRectangle') return `${id}[(${text})]`
    return style.rounded === '1' ? `${id}(${text})` : `${id}[${text}]`
  }
  if (type === 'ucd') {
    if (style.shape === 'umlActor') return `${id}{{${text}}}`
    return style.shape === 'ellipse' ? `${id}([${text}])` : `${id}[${text}]`
  }
  if (style.shape === 'rhombus') return `${id}{${text}}`
  if (style.shape?.startsWith('cylinder')) return `${id}[(${text})]`
  if (style.shape === 'parallelogram') return `${id}[/${text}/]`
  if (style.shape === 'process') return `${id}[[${text}]]`
  if (style.shape === 'ellipse') return `${id}((${text}))`
  if (style.arcSize === '50') return `${id}([${text}])`
  return `${id}[${text}]`
}

/** Whether the middle of one box lies within another */
function inside(cell: any, frame: any) {
  const [a, b] = [cell.geometry, frame.geometry]
  const x = a.x + a.width / 2
  const y = a.y + a.height / 2
  return x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height
}

const ARROWS: Partial<Record<string, string>> = {
  line: '---',
  dashed: '-.->',
  uses: '---',
  include: '-.->',
  extend: '-.->',
}

function flowchart(model: any, direction: string, type: DiagramType) {
  const { vertices, edges } = allCells(model)
  const ids = new Map(vertices.map((cell, i) => [cell, `n${i + 1}`]))
  const lines = [`flowchart ${direction}`]
  // A box holding other boxes is a subgraph. A use case system holds what lies on it.
  const membersOf = (group: any) =>
    styleOf(group).kind === 'system'
      ? vertices.filter((cell) => cell !== group && (cell.parent === group || (cell.parent === group.parent && inside(cell, group))))
      : childrenOf(group).filter((child) => ids.has(child))
  const grouped = new Set(vertices.flatMap(membersOf))
  const write = (cell: any, indent: string) => {
    const members = membersOf(cell)
    if (!members.length) {
      lines.push(indent + flowNode(cell, ids.get(cell)!, type))
      return
    }
    lines.push(`${indent}subgraph ${ids.get(cell)}[${quoted(labelOf(cell) || ' ')}]`)
    for (const member of members) write(member, `${indent}  `)
    lines.push(`${indent}end`)
  }
  for (const cell of vertices) if (!grouped.has(cell) && !ids.has(cell.parent)) write(cell, '  ')
  for (const edge of edges) {
    const from = ids.get(edge.source)
    const to = ids.get(edge.target)
    if (!from || !to) continue
    const link = connectorOf(edge, type).id
    const arrow = ARROWS[link] ?? '-->'
    const label = link === 'include' || link === 'extend' ? link : labelOf(edge)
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

function stateDiagram(model: any) {
  const { vertices, edges } = allCells(model)
  const ids = new Map(vertices.map((cell, i) => [cell, `s${i + 1}`]))
  const kindOf = (cell: any) => styleOf(cell).kind
  const lines = ['stateDiagram-v2']
  for (const cell of vertices) {
    const id = ids.get(cell)!
    const kind = kindOf(cell)
    if (kind === 'choice' || kind === 'fork') lines.push(`  state ${id} <<${kind}>>`)
    else if (kind !== 'initial' && kind !== 'final') lines.push(`  state ${quoted(labelOf(cell) || ' ')} as ${id}`)
  }
  // Start and end are drawn in Mermaid as [*], whichever way the arrow runs
  const end = (cell: any) => (['initial', 'final'].includes(kindOf(cell)) ? '[*]' : ids.get(cell))
  for (const edge of edges) {
    const from = end(edge.source)
    const to = end(edge.target)
    if (!from || !to) continue
    const label = labelOf(edge).replace(/\n/g, ' ')
    lines.push(`  ${from} --> ${to}${label ? ` : ${label}` : ''}`)
  }
  return lines.join('\n')
}

/** What mind map text may hold: Mermaid reads brackets and quotes in it as shapes */
const topic = (text: string) => text.replace(/\s+/g, ' ').replace(/[()[\]{}"]/g, ' ').trim() || 'Topic'

function mindMap(model: any) {
  const { vertices, edges } = allCells(model)
  const children = new Map<any, any[]>(vertices.map((cell) => [cell, []]))
  const hasParent = new Set<any>()
  for (const edge of edges) {
    if (!children.has(edge.source) || !children.has(edge.target) || hasParent.has(edge.target)) continue
    children.get(edge.source)!.push(edge.target)
    hasParent.add(edge.target)
  }
  // Mermaid allows one root, so any further ones hang from the first
  const roots = vertices.filter((cell) => !hasParent.has(cell)).sort(byPosition)
  if (!roots.length) return 'mindmap'
  const lines = ['mindmap']
  const seen = new Set<any>()
  const write = (cell: any, depth: number) => {
    if (seen.has(cell)) return
    seen.add(cell)
    const text = topic(labelOf(cell))
    lines.push(`${'  '.repeat(depth + 1)}${depth === 0 ? `root((${text}))` : text}`)
    for (const child of children.get(cell)!.sort((a, b) => a.geometry.y - b.geometry.y)) write(child, depth + 1)
  }
  write(roots[0], 0)
  for (const other of roots.slice(1)) write(other, 1)
  return lines.join('\n')
}

export function toMermaid(model: any, type: DiagramType, direction: string, height: (edge: any) => number) {
  if (type === 'state') return stateDiagram(model)
  if (type === 'mind') return mindMap(model)
  if (type === 'flow' || type === 'dfd' || type === 'ucd') return flowchart(model, direction, type)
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
  dfd: { pattern: /^(flowchart|graph)\b/, example: 'flowchart LR' },
  ucd: { pattern: /^(flowchart|graph)\b/, example: 'flowchart LR' },
  state: { pattern: /^stateDiagram(-v2)?\b/, example: 'stateDiagram-v2' },
  mind: { pattern: /^mindmap\b/, example: 'mindmap' },
  gantt: { pattern: /^gantt\b/, example: 'gantt' },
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
function importedLink(style: Record<string, string>, type: DiagramType, label: string): [id: string, swap: boolean] {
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
  if (type === 'dfd') return ['data', false]
  if (type === 'state') return ['transition', false]
  if (type === 'mind') return ['branch', false]
  if (type === 'ucd') {
    if (end === 'none') return ['uses', false]
    if (!dashed) return ['general', false]
    return [/extend/i.test(label) ? 'extend' : 'include', false]
  }
  if (end === 'none') return ['line', false]
  return [dashed ? 'dashed' : 'arrow', false]
}

const KEPT = ['exitX', 'exitY', 'entryX', 'entryY', 'exitDx', 'exitDy', 'entryDx', 'entryDy']

function relink(edge: any, type: DiagramType) {
  const style = styleOf(edge)
  const [id, swap] = importedLink(style, type, labelOf(edge))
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
  edge.value = mxUtils.htmlEntities(id === 'include' || id === 'extend' ? connector.label! : labelOf(edge))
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

function dfdShape(style: Record<string, string>) {
  if (style.shape === 'ellipse') return 'function'
  if (style.shape?.startsWith('cylinder')) return 'store'
  return style.rounded === '1' ? 'rounded' : 'external'
}

function useCaseShape(cell: any, style: Record<string, string>) {
  if (childrenOf(cell).some((child) => child.vertex)) return 'system'
  if (style.shape === 'hexagon') return 'person'
  return style.shape === 'ellipse' || style.arcSize === '50' ? 'usecase' : 'remark'
}

/** Our shape for an imported node, at our size and where the converter centred it */
function restyle(cell: any, id: string) {
  const shape = findShape(id)!
  cell.style = shape.style
  if (id === 'system') return
  const { x, y, width, height } = cell.geometry
  cell.geometry = new mxGeometry(x + (width - shape.width) / 2, y + (height - shape.height) / 2, shape.width, shape.height)
}

const PAD = 20

/** Our ovals are wider than the converter's, so a system box grows to hold them */
function enclose(frame: any) {
  const members = childrenOf(frame).filter((cell) => cell.vertex)
  if (!members.length) return
  const boxes = members.map((cell) => cell.geometry)
  const left = Math.max(0, PAD - Math.min(...boxes.map((box) => box.x)))
  const right = Math.max(...boxes.map((box) => box.x + box.width)) + PAD
  const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + PAD
  const { x, y, width, height } = frame.geometry
  frame.geometry = new mxGeometry(x - left, y, left + Math.max(width, right), Math.max(height, bottom))
  // Members are placed from the box's corner, so they stay put by moving the other way
  for (const cell of members) {
    const geometry = cell.geometry.clone()
    geometry.x += left
    cell.geometry = geometry
  }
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

/** Which of our state shapes an imported node is */
function stateShape(style: Record<string, string>, cell: any) {
  if (style.shape === 'rhombus') return 'choice'
  if (style.centerRadius) return 'final'
  if (style.shape === 'ellipse') return 'initial'
  return cell.geometry.width > cell.geometry.height * 3 && cell.geometry.height < 16 ? 'fork' : 'state'
}

/** Our mind map shape for a node, and its text without the converter's wrapper */
function topicShape(cell: any, style: Record<string, string>) {
  const text = labelOf(cell)
  restyle(cell, style.shape === 'ellipse' ? 'central' : 'topic')
  cell.value = mxUtils.htmlEntities(text)
}

/** The converter lays out tiny boxes, ours are bigger, so push the centres apart */
function scatter(model: any, across: number, down: number) {
  const layer = model.getRoot().getChildAt(0)
  for (const cell of childrenOf(layer).filter((each) => each.vertex)) {
    const g = cell.geometry.clone()
    const x = (g.x + g.width / 2) * across
    const y = (g.y + g.height / 2) * down
    g.x = x - g.width / 2
    g.y = y - g.height / 2
    cell.geometry = g
  }
}

/** The converter labels every day on the axis, which runs together. Keep the ones that fit. */
function thinDates(model: any) {
  const dates = childrenOf(model.getRoot().getChildAt(0))
    .filter((cell) => cell.vertex && /^\d{4}-\d{2}-\d{2}$/.test(labelOf(cell)))
    .sort(byPosition)
  let kept = -Infinity
  for (const cell of dates) {
    if (cell.geometry.x - kept >= 80) kept = cell.geometry.x
    else model.remove(cell)
  }
}

/** The converter writes colours as light-dark(light, dark). Pick the one for this window. */
function pickColours(style: string) {
  const light = document.documentElement.dataset.theme === 'light'
  return style
    .replace(/light-dark\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)/g, (_, a, b) => (light ? a : b))
    .replace(/fontFamily=[^;]*;?/, '')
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
    if (cell.edge && type === 'gantt') return
    if (cell.edge) {
      if (type !== 'seq') relink(cell, type)
      else {
        const reply = style.dashed === '1'
        const id = reply ? 'reply' : /open|async/.test(style.endArrow ?? '') ? 'async' : 'message'
        cell.style = `${themed(cell.style)};link=${id};`
      }
    } else if (cell.vertex) {
      if (type === 'gantt') {
        cell.style = pickColours(cell.style ?? '')
        return
      }
      if (type === 'er' && style.shape === 'table') return asBox(cell, entity(cell))
      if (type === 'class' && style.shape === 'swimlane') return asBox(cell, umlClass(cell))
      const known = type === 'flow' ? flowShape(style) : null
      if (type === 'state') {
        const id = stateShape(style, cell)
        const text = labelOf(cell).replace(/^"|"$/g, '')
        restyle(cell, id)
        cell.value = id === 'state' ? mxUtils.htmlEntities(text) : ''
      } else if (type === 'mind') topicShape(cell, style)
      else if (type === 'dfd') restyle(cell, dfdShape(style))
      else if (type === 'ucd') restyle(cell, useCaseShape(cell, style))
      else cell.style = known ? findShape(known)!.style : themed(cell.style ?? '')
      // Lifelines look like the ones dragged from the panel: one head, dashed line
      if (style.shape === 'umlLifeline') cell.style += ';lifelineMirror=0;lifelineDashed=1;'
    }
    childrenOf(cell).slice().forEach(visit)
    if (cell.vertex && styleOf(cell).kind === 'system') enclose(cell)
  }
  // The converter skips what it cannot read, so broken code comes back as nothing
  if (statements.length && !childrenOf(model.getRoot().getChildAt(0)).some((cell) => cell.vertex)) {
    throw new Error('Nothing here can be drawn yet, check the code')
  }
  childrenOf(model.getRoot()).forEach((layer) => childrenOf(layer).slice().forEach(visit))
  if (type === 'gantt') thinDates(model)
  if (type === 'state') scatter(model, 2.6, 1.7)
  if (type === 'mind') scatter(model, 2.2, 1.9)
  if (type === 'er' || type === 'class' || type === 'state' || type === 'mind') spread(model)
  if (type === 'seq') adoptLabels(model)
  return model
}

/** The direction a flowchart was written in, kept when the code is rewritten */
export const directionOf = (code: string) => /^\s*(?:flowchart|graph)\s+(TB|TD|BT|LR|RL)\b/m.exec(code)?.[1] ?? 'TD'
