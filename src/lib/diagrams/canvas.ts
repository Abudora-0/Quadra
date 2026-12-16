/**
 * The drawing surface, running in its own frame (canvas.html) on draw.io's library.
 * The screen around it talks to `window.quadra`.
 */
import '@fontsource/familjen-grotesk/400.css'
import '@fontsource/familjen-grotesk/700.css'
import './canvas.css'
import { behaveLikeNativeApp } from '../native'
import { boxSize, boxValue, readBox } from './boxes'
import {
  connectors,
  findConnector,
  findShape,
  type Align,
  type Box,
  type Canvas,
  type CanvasState,
  type ConnectorKind,
  type DiagramType,
  type Selection,
} from './catalog'
import { connectorOf, labelOf, styleOf } from './cells'
import { exportImage } from './image'
import { directionOf, fromMermaid, toMermaid } from './mermaid'
import { fromPlantUml, isPlantUml, PLANTUML_TYPES, toPlantUml } from './plantuml'
import { dark, screen } from './theme'
import { applyTheme, decorate } from './setup'

behaveLikeNativeApp()
document.documentElement.dataset.theme = screen === dark ? 'dark' : 'light'
decorate(screen)

const GRID = 12
const container = document.getElementById('canvas')!
mxEvent.disableContextMenu(container)

const graph = new Graph(container)
applyTheme(graph, screen)
graph.useScrollbarsForPanning = false
graph.setPanning(false)
graph.setConnectable(true)
graph.setAllowDanglingEdges(false)
graph.setDisconnectOnMove(false)
graph.setTooltips(false)
graph.setGridSize(GRID)
graph.graphHandler.guidesEnabled = true
graph.cellEditor.blurEnabled = true
new HoverIcons(graph)

const model = graph.getModel()
const view = graph.getView()
const layer = () => graph.getDefaultParent()

let type: DiagramType = 'flow'
let current: ConnectorKind = connectors.flow[0]
/** The code as typed (Mermaid or PlantUML), and what the drawing produced for it */
let source: { code: string; baseline: string } | null = null
/** A Gantt chart is only ever drawn from its text, so the Mermaid for it is kept here */
let ganttCode = ''
const GANTT_SAMPLE = `gantt
  title Project plan
  dateFormat YYYY-MM-DD
  section Plan
  Research :done, research, 2026-01-05, 5d
  Design :active, design, after research, 6d
  section Build
  Build it :build, after design, 10d
  Test it :after build, 4d`
let grid = true
let loading = false
let undo = new mxUndoManager()

// ---- new connections ----

graph.createCurrentEdgeStyle = () => current.style
const insertEdge = graph.connectionHandler.insertEdge
graph.connectionHandler.insertEdge = function (parent: any, id: any, _value: any, from: any, to: any) {
  return insertEdge.call(this, parent, id, current.label ?? '', from, to, current.style)
}
graph.connectionHandler.createEdgeState = () => {
  const edge = graph.createEdge(null, null, null, null, null, current.style)
  return new (graph.view.createState(edge).constructor)(view, edge, graph.getCellStyle(edge))
}

// Boxes are edited in the properties panel, not in place
const startEditingAtCell = graph.startEditingAtCell
graph.startEditingAtCell = (cell: any, trigger: unknown) => {
  if (!readBox(cell ?? graph.getSelectionCell())) startEditingAtCell.call(graph, cell, trigger)
}
graph.addListener(mxEvent.DOUBLE_CLICK, (_: unknown, event: any) => {
  if (!readBox(event.getProperty('cell'))) return
  event.consume()
  quadra.onEdit()
})

// ---- what the screen is told ----

const record = (_: unknown, event: any) => undo.undoableEditHappened(event.getProperty('edit'))
model.addListener(mxEvent.UNDO, record)
view.addListener(mxEvent.UNDO, record)

model.addListener(mxEvent.CHANGE, (_: unknown, event: any) => {
  // The shape only repaints itself when its size or style changes, not its data
  for (const change of event.getProperty('edit').changes) {
    if (change instanceof mxValueChange) view.getState(change.cell)?.shape?.redraw()
  }
  if (loading) return
  quadra.onChange()
  report()
})
graph.getSelectionModel().addListener(mxEvent.CHANGE, report)

for (const event of [mxEvent.SCALE, mxEvent.TRANSLATE, mxEvent.SCALE_AND_TRANSLATE]) {
  view.addListener(event, () => {
    drawGrid()
    report()
  })
}

let pending = false
function report() {
  if (pending) return
  pending = true
  queueMicrotask(() => {
    pending = false
    quadra.onState(state())
  })
}

function messageHeight(edge: any) {
  return view.getState(edge)?.absolutePoints?.[0]?.y ?? 0
}

/** In whichever language the code panel is using */
function generate() {
  const code = source?.code ?? ''
  if (type === 'gantt') return isPlantUml(code) ? toPlantUml(ganttCode, type) : ganttCode
  const mermaid = toMermaid(model, type, directionOf(code), messageHeight)
  return mermaid !== null && isPlantUml(code) ? toPlantUml(mermaid, type) : mermaid
}

function useLanguage(plant: boolean) {
  // With no baseline the text is always written afresh from the drawing
  source = plant ? { code: '@startuml\n@enduml', baseline: '' } : null
  quadra.onChange()
  report()
}

/** The first line only names the diagram and its direction, which moving boxes can change */
const body = (code: string) => code.slice(code.indexOf('\n') + 1)

function currentCode() {
  const generated = generate()
  if (generated === null) return null
  return source && body(source.baseline) === body(generated) ? source.code : generated
}

function selection(): Selection {
  const cells = graph.getSelectionCells()
  const none: Selection = { count: 0, kind: 'none', what: '', label: '', box: null, connector: current.id, color: '' }
  if (!cells.length) return none
  if (cells.length > 1) return { ...none, count: cells.length, kind: 'many', what: `${cells.length} selected` }

  const cell = cells[0]
  const style = styleOf(cell)
  const one = { ...none, count: 1, label: labelOf(cell), color: style.strokeColor ?? '' }
  if (cell.edge) {
    const connector = connectorOf(cell, type)
    return { ...one, kind: 'edge', what: connector.name, connector: connector.id }
  }
  const box = readBox(cell)
  if (box) {
    const what = box.kind === 'entity' ? 'entity' : (box.stereotype ?? 'class')
    return { ...one, kind: 'box', what, label: box.name, box }
  }
  return { ...one, kind: 'shape', what: findShape(style.kind)?.name ?? 'Shape' }
}

function state(): CanvasState {
  const cells: any[] = Object.values(model.cells)
  return {
    selection: selection(),
    canUndo: undo.indexOfNextAdd > 0,
    canRedo: undo.indexOfNextAdd < undo.history.length,
    zoom: Math.round(view.scale * 100),
    grid,
    shapes: cells.filter((cell) => cell.vertex && !model.isEdge(cell.parent)).length,
    links: cells.filter((cell) => cell.edge).length,
    code: currentCode(),
  }
}

// ---- view ----

function drawGrid() {
  const { scale, translate } = view
  const size = GRID * 2 * scale
  container.style.backgroundSize = `${size}px ${size}px`
  container.style.backgroundPosition = `${translate.x * scale - size / 2}px ${translate.y * scale - size / 2}px`
}

/** Zoom keeping the point under (x, y) still */
function zoomAt(x: number, y: number, factor: number) {
  const scale = view.scale
  const next = Math.min(4, Math.max(0.2, Math.round(scale * factor * 100) / 100))
  const { x: tx, y: ty } = view.translate
  view.scaleAndTranslate(next, tx + x / next - x / scale, ty + y / next - y / scale)
}

function pan(dx: number, dy: number) {
  view.setTranslate(view.translate.x + dx / view.scale, view.translate.y + dy / view.scale)
}

function fit(largest = 1.5) {
  const width = container.clientWidth
  const height = container.clientHeight
  view.validate()
  const bounds = graph.getGraphBounds()
  if (!bounds.width || !bounds.height) {
    view.scaleAndTranslate(1, 0, 0)
    return
  }
  const x = bounds.x / view.scale - view.translate.x
  const y = bounds.y / view.scale - view.translate.y
  const w = bounds.width / view.scale
  const h = bounds.height / view.scale
  const scale = Math.max(0.2, Math.min(largest, (width - 80) / w, (height - 80) / h))
  view.scaleAndTranslate(scale, (width / scale - w) / 2 - x, (height / scale - h) / 2 - y)
}

function allVisible() {
  const { x, y, width, height } = graph.getGraphBounds()
  return x >= 0 && y >= 0 && x + width <= container.clientWidth && y + height <= container.clientHeight
}

container.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    if (e.ctrlKey) zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.15 : 1 / 1.15)
    else if (e.shiftKey) pan(-e.deltaY, 0)
    else pan(-e.deltaX, -e.deltaY)
  },
  { passive: false },
)

// Middle or right drag moves the canvas, a right click without moving opens the menu.
// Caught before mxGraph sees the press.
let drag: { x: number; y: number; moved: boolean; button: number } | null = null
document.addEventListener(
  'pointerdown',
  (e) => {
    quadra.onPress()
    // mxGraph swallows the press, so take the keyboard by hand
    if (!graph.isEditing()) container.focus()
    if (e.button !== 1 && e.button !== 2) return
    e.preventDefault()
    e.stopPropagation()
    drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button }
    container.setPointerCapture(e.pointerId)
  },
  true,
)
document.addEventListener(
  'pointermove',
  (e) => {
    if (!drag) return
    e.stopPropagation()
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: true }
    container.classList.add('panning')
    pan(dx, dy)
  },
  true,
)
document.addEventListener(
  'pointerup',
  (e) => {
    if (!drag) return
    e.stopPropagation()
    const { moved, button } = drag
    drag = null
    container.classList.remove('panning')
    if (moved || button !== 2) return
    const point = mxUtils.convertPoint(container, e.clientX, e.clientY)
    const cell = graph.getCellAt(point.x, point.y)
    if (!cell) graph.clearSelection()
    else if (!graph.isCellSelected(cell)) graph.setSelectionCell(cell)
    quadra.onMenu({ x: e.clientX, y: e.clientY })
  },
  true,
)

// ---- shapes dragged in from the panel ----

const SHAPE = 'text/quadra-shape'

document.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types.includes(SHAPE)) e.preventDefault()
})
document.addEventListener('drop', (e) => {
  const id = e.dataTransfer?.getData(SHAPE)
  if (!id) return
  e.preventDefault()
  add(id, { x: e.clientX, y: e.clientY })
  container.focus()
})

// ---- keys ----

const arrows: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
}

document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase()
  if (graph.isEditing()) {
    if (e.ctrlKey && /^[0-6s]$/.test(key)) quadra.onKey(e)
    return
  }
  const cells = graph.getSelectionCells()
  if (e.ctrlKey && !e.altKey) {
    if (key === 'z') e.shiftKey ? quadra.redo() : quadra.undo()
    else if (key === 'y') quadra.redo()
    else if (key === 'a') quadra.selectAll()
    else if (key === 'c') quadra.clipboard('copy')
    else if (key === 'x') quadra.clipboard('cut')
    else if (key === 'v') quadra.clipboard('paste')
    else if (key === 'd') quadra.duplicate()
    else if (key === '=' || key === '+') quadra.zoom('in')
    else if (key === '-') quadra.zoom('out')
    else quadra.onKey(e)
    e.preventDefault()
    return
  }
  if (key === 'delete' || key === 'backspace') quadra.remove()
  else if (key === 'escape') {
    graph.connectionHandler.reset()
    graph.clearSelection()
  } else if ((key === 'f2' || key === 'enter') && cells.length === 1) {
    if (readBox(cells[0])) quadra.onEdit()
    else graph.startEditingAtCell(cells[0])
  } else if (arrows[key] && cells.length) {
    const step = e.shiftKey ? GRID : 1
    graph.moveCells(cells, arrows[key][0] * step, arrows[key][1] * step)
  } else return
  e.preventDefault()
})

// ---- the file ----

function parse(xml: string) {
  const doc = mxUtils.parseXml(xml)
  const diagram = doc.getElementsByTagName('diagram')[0]
  let root = doc.getElementsByTagName('mxGraphModel')[0]
  // Files from draw.io itself may hold the model compressed
  if (!root && diagram?.textContent?.trim()) {
    root = mxUtils.parseXml(Graph.decompress(diagram.textContent.trim())).documentElement
  }
  if (!root) throw new Error('This file is not a diagram Quadra can read')
  return { root, diagram }
}

function write() {
  const doc = mxUtils.createXmlDocument()
  const file = doc.createElement('mxfile')
  file.setAttribute('host', 'Quadra')
  const diagram = doc.createElement('diagram')
  diagram.setAttribute('id', 'page-1')
  diagram.setAttribute('name', 'Page-1')
  if (source) {
    diagram.setAttribute('code', source.code)
    diagram.setAttribute('baseline', source.baseline)
  }
  if (type === 'gantt') diagram.setAttribute('gantt', ganttCode)
  diagram.appendChild(doc.importNode(new mxCodec().encode(model), true))
  file.appendChild(diagram)
  doc.appendChild(file)
  return mxUtils.getPrettyXml(file)
}

function load(xml: string | null, kind: DiagramType) {
  const parsed = xml?.trim() ? parse(xml) : null
  loading = true
  try {
    graph.stopEditing(true)
    graph.clearSelection()
    type = kind
    current = connectors[kind][0]
    model.clear()
    if (parsed) new mxCodec(parsed.root.ownerDocument).decode(parsed.root, model)
    const code = parsed?.diagram?.getAttribute('code')
    const baseline = parsed?.diagram?.getAttribute('baseline')
    source = code && baseline ? { code, baseline } : null
    ganttCode = kind === 'gantt' ? (parsed?.diagram?.getAttribute('gantt') ?? '') : ''
    // A new Gantt chart starts from an example, so there is something to change
    if (kind === 'gantt' && !ganttCode) applyCode(GANTT_SAMPLE)
  } finally {
    loading = false
    undo = new mxUndoManager()
  }
  fit(1)
  drawGrid()
  report()
}

// ---- changes asked for by the screen ----

function inOneStep(change: () => void) {
  model.beginUpdate()
  try {
    change()
  } finally {
    model.endUpdate()
  }
}

/** 'entity', then 'entity_2' and so on */
function unusedName(base: string) {
  const used = new Set(Object.values(model.cells).map((cell) => readBox(cell)?.name))
  let name = base
  for (let i = 2; used.has(name); i++) name = `${base}_${i}`
  return name
}

function newBox(kind: 'entity' | 'class', template: NonNullable<ReturnType<typeof findShape>>): Box {
  const { stereotype, weak } = template.box!
  if (kind === 'entity') {
    return { kind, weak, name: unusedName('entity'), rows: [{ name: 'id', type: 'int', pk: true, fk: false }] }
  }
  const enumeration = stereotype === 'enumeration'
  return {
    kind,
    stereotype,
    name: unusedName(template.name === 'Class' ? 'Class' : template.name),
    attributes: enumeration ? ['VALUE_ONE', 'VALUE_TWO'] : stereotype === 'interface' ? [] : ['+ id: int'],
    methods: enumeration ? [] : ['+ name(): String'],
  }
}

/** Boundaries and frames go behind, other shapes are meant to sit inside them */
const CONTAINERS = ['frame', 'system', 'package']

/** Where a clicked (not dragged) shape goes: the free place nearest the middle */
function freeSpot(width: number, height: number) {
  const { scale, translate } = view
  const x = container.clientWidth / 2 / scale - translate.x - width / 2
  const y = container.clientHeight / 2 / scale - translate.y - height / 2
  const others = graph.getChildVertices(layer()).filter((cell: any) => !CONTAINERS.includes(styleOf(cell).kind))
  const gap = GRID * 3
  const free = (left: number, top: number) =>
    !others.some(
      ({ geometry: g }: any) =>
        left < g.x + g.width + gap && g.x < left + width + gap && top < g.y + g.height + gap && g.y < top + height + gap,
    )
  // Rings around the middle: beside first, then below and above
  const around = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
  for (let ring = 0; ring < 6; ring++) {
    for (const [dx, dy] of ring ? around : [[0, 0]]) {
      const spot = { x: x + dx * ring * (width + gap), y: y + dy * ring * (height + gap) }
      if (free(spot.x, spot.y)) return spot
    }
  }
  return { x, y }
}

function add(id: string, at?: { x: number; y: number }) {
  const template = findShape(id)!
  const box = template.box ? newBox(template.box.kind, template) : null
  const { width, height } = box ? boxSize(box) : template
  let spot = at
    ? { x: at.x / view.scale - view.translate.x - width / 2, y: at.y / view.scale - view.translate.y - height / 2 }
    : freeSpot(width, height)

  // Lifelines line up along the top, the new one after the last
  const lifelines = graph.getChildVertices(layer()).filter((cell: any) => styleOf(cell).shape === 'umlLifeline')
  if (styleOf({ style: template.style }).shape === 'umlLifeline' && lifelines.length) {
    const right = Math.max(...lifelines.map((cell: any) => cell.geometry.x + cell.geometry.width))
    spot = { x: at ? spot.x : right + GRID * 8, y: lifelines[0].geometry.y }
  }

  let cell: any
  inOneStep(() => {
    cell = graph.insertVertex(
      layer(),
      null,
      box ? boxValue(box) : template.label,
      graph.snap(spot.x),
      graph.snap(spot.y),
      width,
      height,
      template.style,
    )
    // Large containers go behind what is already drawn
    if (CONTAINERS.includes(id)) graph.orderCells(true, [cell])
  })
  graph.setSelectionCell(cell)
  graph.scrollCellToVisible(cell)
}

function connect(id: string) {
  const connector = findConnector(id)!
  const cells = graph.getSelectionCells()
  const edges = cells.filter((cell: any) => cell.edge)
  const ends = cells.filter((cell: any) => cell.vertex)
  current = connector
  if (edges.length) {
    inOneStep(() => {
      for (const edge of edges) {
        const before = connectorOf(edge, type)
        if (labelOf(edge) === (before.label ?? '')) model.setValue(edge, connector.label ?? '')
        model.setStyle(edge, connector.style)
      }
    })
  } else if (ends.length === 2) {
    // The first one picked is the "one" side, the arrow lands on the second
    let edge: any
    inOneStep(() => {
      const lifelines = ends.every((cell: any) => styleOf(cell).shape === 'umlLifeline')
      edge = lifelines
        ? sendMessage(ends[0], ends[1])
        : graph.insertEdge(layer(), null, connector.label ?? '', ends[0], ends[1], connector.style)
    })
    graph.setSelectionCell(edge)
  }
  report()
}

/** draw.io puts a new message on the next free row between two lifelines */
function sendMessage(from: any, to: any) {
  const find = graph.getSequenceConnectTarget
  graph.getSequenceConnectTarget = () => to
  try {
    const [edge] = graph.connectVertex(from, mxConstants.DIRECTION_EAST, graph.defaultEdgeLength)
    model.setValue(edge, current.label ?? '')
    return edge
  } finally {
    graph.getSequenceConnectTarget = find
  }
}

function rename(label: string) {
  const cell = graph.getSelectionCell()
  if (!cell) return
  const box = readBox(cell)
  if (box) return setBox({ ...box, name: label })
  if (label === labelOf(cell)) return
  const text = styleOf(cell).html === '1' ? mxUtils.htmlEntities(label, false).replace(/\n/g, '<br>') : label
  if (cell.value?.getAttribute) {
    const value = cell.value.cloneNode(true)
    value.setAttribute('label', text)
    model.setValue(cell, value)
  } else model.setValue(cell, text)
}

function setBox(box: Box) {
  const cell = graph.getSelectionCell()
  if (!cell || !readBox(cell)) return
  inOneStep(() => {
    model.setValue(cell, boxValue(box))
    const size = boxSize(box)
    const geometry = cell.geometry.clone()
    geometry.width = Math.max(geometry.width, size.width)
    geometry.height = size.height
    model.setGeometry(cell, geometry)
  })
}

function align(how: Align) {
  const cells = graph.getSelectionCells().filter((cell: any) => cell.vertex)
  if (cells.length < 2) return
  if (how === 'across' || how === 'down') {
    graph.distributeCells(how === 'across', cells)
    return
  }
  const sides = {
    left: mxConstants.ALIGN_LEFT,
    center: mxConstants.ALIGN_CENTER,
    right: mxConstants.ALIGN_RIGHT,
    top: mxConstants.ALIGN_TOP,
    middle: mxConstants.ALIGN_MIDDLE,
    bottom: mxConstants.ALIGN_BOTTOM,
  }
  graph.alignCells(sides[how], cells)
}

const nameOf = (cell: any) => readBox(cell)?.name ?? labelOf(cell)

function applyCode(code: string) {
  const plant = isPlantUml(code) && PLANTUML_TYPES.includes(type)
  const mermaid = plant ? fromPlantUml(code, type) : code
  const imported = fromMermaid(mermaid, type)
  if (type === 'gantt') ganttCode = mermaid
  const before = new Map<string, any>(graph.getChildVertices(layer()).map((cell: any) => [nameOf(cell), cell.geometry]))
  const fresh = before.size === 0
  inOneStep(() => {
    graph.removeCells(graph.getChildCells(layer()), true)
    const top = [...(imported.getRoot().getChildAt(0)?.children ?? [])]
    graph.addCells(top, layer())
    // What was already placed stays where the user left it
    if (type === 'seq' || type === 'gantt') return
    for (const cell of top) {
      const place = cell.vertex ? before.get(nameOf(cell)) : null
      if (!place) continue
      const geometry = cell.geometry.clone()
      geometry.x = place.x
      geometry.y = place.y
      model.setGeometry(cell, geometry)
    }
    // Routes made for the old layout would cross the moved boxes
    if (top.some((cell) => cell.vertex && before.has(nameOf(cell)))) graph.resetEdges(top)
  })
  view.validate()
  source = { code, baseline: '' }
  source.baseline = generate() ?? ''
  graph.clearSelection()
  if (fresh || !allVisible()) fit(1)
  quadra.onChange()
  report()
}

/** Columns from left to right, each box one column after whatever points to it */
function build(boxes: Box[], links: { from: string; to: string; connector: string; label: string }[]) {
  const depths = new Map<string, number>()
  const depth = (name: string, seen: Set<string>): number => {
    if (depths.has(name)) return depths.get(name)!
    seen.add(name)
    const parents = links.filter((link) => link.to === name && !seen.has(link.from))
    const value = Math.max(0, ...parents.map((link) => depth(link.from, seen) + 1))
    seen.delete(name)
    depths.set(name, value)
    return value
  }
  boxes.forEach((box) => depth(box.name, new Set()))

  inOneStep(() => {
    graph.removeCells(graph.getChildCells(layer()), true)
    const made = new Map<string, any>()
    const columns: Box[][] = []
    for (const box of boxes) (columns[depths.get(box.name)!] ??= []).push(box)
    let x = 0
    for (const column of columns.filter(Boolean)) {
      // Level with what points to it, so arrows run straight and cross less
      const level = (box: Box) => {
        const centres = links
          .filter((link) => link.to === box.name && made.has(link.from))
          .map((link) => made.get(link.from).geometry.getCenterY())
        return centres.length ? centres.reduce((a, b) => a + b) / centres.length : Infinity
      }
      column.sort((a, b) => level(a) - level(b))
      let y = -Infinity
      let widest = 0
      for (const box of column) {
        const size = boxSize(box)
        const template = findShape(box.kind === 'entity' ? 'entity' : 'class')!
        const wanted = level(box) - size.height / 2
        const top = Number.isFinite(wanted) ? Math.max(y, wanted) : Math.max(y, 0)
        made.set(box.name, graph.insertVertex(layer(), null, boxValue(box), x, top, size.width, size.height, template.style))
        y = top + size.height + GRID * 4
        widest = Math.max(widest, size.width)
      }
      x += Math.ceil(widest / GRID) * GRID + GRID * 11
    }
    // Several arrows into one box each get their own spot on its side
    const known = links.filter((link) => made.has(link.from) && made.has(link.to))
    const centre = (name: string) => made.get(name).geometry.getCenterY()
    for (const link of known) {
      const into = known.filter((other) => other.to === link.to).sort((a, b) => centre(a.from) - centre(b.from))
      const spot = into.length > 1 ? `entryX=0;entryY=${(into.indexOf(link) + 1) / (into.length + 1)};` : ''
      const style = findConnector(link.connector)!.style + spot
      graph.insertEdge(layer(), null, link.label, made.get(link.from), made.get(link.to), style)
    }
  })
  source = null
  graph.clearSelection()
  fit(1)
}

const quadra: Canvas = {
  ready: Promise.all(['400', '700'].map((weight) => document.fonts.load(`${weight} 14px 'Familjen Grotesk'`))),
  load,
  xml: write,
  add,
  connect,
  rename,
  setBox,
  setColor(color) {
    graph.setCellStyles('strokeColor', color, graph.getSelectionCells())
  },
  remove() {
    if (!graph.isSelectionEmpty()) graph.removeCells(graph.getSelectionCells(), true)
  },
  duplicate() {
    const cells = graph.getSelectionCells()
    if (!cells.length) return
    let copies: any[] = []
    inOneStep(() => {
      copies = graph.addCells(graph.cloneCells(cells, true), layer())
      graph.moveCells(copies, GRID * 2, GRID * 2)
    })
    graph.setSelectionCells(copies)
  },
  selectAll: () => graph.selectAll(),
  undo() {
    undo.undo()
    keepSelection()
  },
  redo() {
    undo.redo()
    keepSelection()
  },
  align,
  toggleGrid() {
    grid = !grid
    graph.setGridEnabled(grid)
    container.classList.toggle('grid', grid)
    report()
  },
  zoom(how) {
    if (how === 'fit') fit()
    else {
      const factor = how === 'actual' ? 1 / view.scale : how === 'in' ? 1.2 : 1 / 1.2
      zoomAt(container.clientWidth / 2, container.clientHeight / 2, factor)
    }
  },
  fromCode: applyCode,
  useLanguage,
  build,
  image: (format, light) => {
    graph.stopEditing(false)
    return exportImage(model, format, light)
  },
  focus: () => container.focus(),
  commit: () => graph.stopEditing(false),
  hasSelection: () => !graph.isSelectionEmpty(),
  clipboard(how) {
    const cells = graph.getSelectionCells()
    if (how === 'paste') mxClipboard.paste(graph)
    else if (cells.length) mxClipboard[how](graph, cells)
  },
  onChange: () => {},
  onState: () => {},
  onKey: () => {},
  onMenu: () => {},
  onPress: () => {},
  onEdit: () => {},
}

/** Undo can take away what was selected */
function keepSelection() {
  graph.setSelectionCells(graph.getSelectionCells().filter((cell: any) => model.contains(cell)))
  report()
}

;(window as unknown as { quadra: Canvas }).quadra = quadra
