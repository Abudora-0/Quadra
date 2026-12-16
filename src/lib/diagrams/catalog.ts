/** The six diagram types: their files, shapes and connectors. Used by the screen and the canvas. */

export type DiagramType = 'flow' | 'class' | 'seq' | 'er' | 'dfd' | 'ucd' | 'state' | 'mind' | 'gantt'

export const diagramTypes: { id: DiagramType; name: string; ext: string; file: string; mermaid: boolean; codeOnly?: boolean }[] = [
  { id: 'flow', name: 'Flowchart', ext: 'flow', file: 'flowchart', mermaid: true },
  { id: 'class', name: 'Class', ext: 'uml', file: 'classes', mermaid: true },
  { id: 'seq', name: 'Sequence', ext: 'seq', file: 'sequence', mermaid: true },
  { id: 'er', name: 'ER', ext: 'erd', file: 'diagram', mermaid: true },
  { id: 'dfd', name: 'DFD', ext: 'dfd', file: 'dataflow', mermaid: true },
  { id: 'ucd', name: 'Use case', ext: 'ucd', file: 'usecases', mermaid: true },
  { id: 'state', name: 'State', ext: 'state', file: 'states', mermaid: true },
  { id: 'mind', name: 'Mind map', ext: 'mind', file: 'mindmap', mermaid: true },
  // A Gantt chart is written as code, the drawing is what the code looks like
  { id: 'gantt', name: 'Gantt', ext: 'gantt', file: 'plan', mermaid: true, codeOnly: true },
]

export const isDiagram = (path: string) => /\.(flow|uml|seq|erd|dfd|ucd|state|mind|gantt)$/i.test(path)

export function typeOf(path: string): DiagramType {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  return diagramTypes.find((type) => type.ext === ext)?.id ?? 'flow'
}

export interface ShapeKind {
  id: string
  name: string
  /** A small outline for the library, drawn in a 30 by 20 box */
  icon: string
  style: string
  width: number
  height: number
  label: string
  /** Boxes Quadra draws itself, edited through the properties panel */
  box?: { kind: 'entity' | 'class'; stereotype?: string; weak?: boolean }
}

const text = 'whiteSpace=wrap;html=1;'
const lifeline =
  'shape=umlLifeline;perimeter=lifelinePerimeter;container=1;dropTarget=0;collapsible=0;recursiveResize=0;outlineConnect=0;portConstraint=eastwest;'
const actorIcon = 'M15 2a3 3 0 100 6 3 3 0 100-6M15 8v6M9 10h12M15 14l-4 5M15 14l4 5'
const boxIcon = 'M4 2h22v16H4zM4 8h22M4 13h22'
const noteIcon = 'M4 2h17l5 5v11H4zM21 2v5h5'
const ellipse = 'M3 10a12 7.5 0 1024 0 12 7.5 0 10-24 0'
const rect = 'M3 3h24v14H3z'
const rounded = 'M7 3h16a4 4 0 014 4v6a4 4 0 01-4 4H7a4 4 0 01-4-4V7a4 4 0 014-4z'

const shape = (
  id: string,
  name: string,
  icon: string,
  width: number,
  height: number,
  style: string,
  label = name,
): ShapeKind => ({ id, name, icon, width, height, style: `${style}${text}kind=${id};`, label })

const box = (
  id: string,
  name: string,
  icon: string,
  label: string,
  options: NonNullable<ShapeKind['box']>,
): ShapeKind => ({
  id,
  name,
  icon,
  label,
  width: 190,
  height: 80,
  style: `shape=quadraBox;noLabel=1;html=1;kind=${id};`,
  box: options,
})

export const shapes: Record<DiagramType, ShapeKind[]> = {
  flow: [
    shape('terminator', 'Start, end', 'M9 4h12a6 6 0 010 12H9a6 6 0 010-12z', 140, 44, 'rounded=1;arcSize=50;', 'Start'),
    shape('process', 'Process', rect, 140, 56, 'rounded=0;'),
    shape('decision', 'Decision', 'M15 2l13 8-13 8L2 10z', 130, 80, 'rhombus;'),
    shape('io', 'Input, output', 'M8 3h19l-5 14H3z', 140, 52, 'shape=parallelogram;perimeter=parallelogramPerimeter;fixedSize=1;', 'Input'),
    shape('document', 'Document', 'M3 3h24v12c-8-4-16 6-24 0z', 140, 70, 'shape=document;boundedLbl=1;'),
    shape('database', 'Database', 'M7 5c0-4 16-4 16 0v10c0 4-16 4-16 0zM7 5c0 4 16 4 16 0', 90, 80, 'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=10;'),
    shape('subprocess', 'Subprocess', 'M3 3h24v14H3zM7 3v14M23 3v14', 140, 56, 'shape=process;backgroundOutline=1;'),
    shape('junction', 'Connector', 'M8 10a7 7 0 1014 0 7 7 0 10-14 0', 44, 44, 'ellipse;', ''),
  ],
  class: [
    box('class', 'Class', boxIcon, 'Name', { kind: 'class' }),
    box('interface', 'Interface', boxIcon, 'Name', { kind: 'class', stereotype: 'interface' }),
    box('abstract', 'Abstract', boxIcon, 'Name', { kind: 'class', stereotype: 'abstract' }),
    box('enum', 'Enum', boxIcon, 'Name', { kind: 'class', stereotype: 'enumeration' }),
    shape('note', 'Note', noteIcon, 140, 70, 'shape=note;size=14;align=left;spacingLeft=8;'),
    shape('package', 'Package', 'M3 3h10v4H3zM3 7h24v11H3z', 180, 110, 'shape=folder;tabWidth=60;tabHeight=18;tabPosition=left;verticalAlign=top;spacingTop=22;'),
  ],
  seq: [
    shape('actor', 'Actor', actorIcon, 90, 320, `${lifeline}participant=seqActorStick;size=85;verticalAlign=bottom;`, 'User'),
    shape('object', 'Object', 'M5 2h20v6H5zM15 8v2M15 12v2M15 16v2', 120, 320, `${lifeline}size=40;`, ':Object'),
    shape('activation', 'Activation', 'M12 2h6v16h-6z', 12, 80, 'points=[];perimeter=orthogonalPerimeter;', ''),
    shape('frame', 'Frame', 'M3 3h24v14H3zM3 8h9l3-3V3', 280, 140, 'shape=umlFrame;width=70;height=26;pointerEvents=0;', 'alt'),
  ],
  er: [
    box('entity', 'Entity', 'M4 2h22v16H4zM4 8h22', 'entity', { kind: 'entity' }),
    box('weak', 'Weak entity', 'M2 2h26v16H2zM5 5h20v10H5z', 'entity', { kind: 'entity', weak: true }),
    shape('relationship', 'Relationship', 'M15 2l13 8-13 8L2 10z', 120, 70, 'rhombus;'),
    shape('attribute', 'Attribute', ellipse, 110, 50, 'ellipse;'),
  ],
  dfd: [
    shape('function', 'Process', 'M7 10a8 8 0 1016 0 8 8 0 10-16 0', 96, 96, 'ellipse;aspect=fixed;'),
    shape('external', 'External entity', rect, 130, 60, 'rounded=0;strokeWidth=2;'),
    shape('store', 'Data store', 'M27 4H3v12h24M9 4v12', 150, 44, 'shape=partialRectangle;right=0;'),
    shape('rounded', 'Rounded process', rounded, 130, 60, 'rounded=1;arcSize=30;'),
  ],
  ucd: [
    shape('person', 'Actor', actorIcon, 30, 60, 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;'),
    shape('usecase', 'Use case', ellipse, 150, 70, 'ellipse;'),
    shape('system', 'System', rounded, 280, 340, 'rounded=1;arcSize=4;verticalAlign=top;fontStyle=1;fillColor=none;pointerEvents=0;'),
    shape('remark', 'Note', noteIcon, 140, 70, 'shape=note;size=14;align=left;spacingLeft=8;', 'Note'),
  ],
  state: [
    shape('state', 'State', rounded, 150, 56, 'rounded=1;arcSize=24;', 'State'),
    shape('initial', 'Start', 'M9 10a6 6 0 1012 0 6 6 0 10-12 0', 26, 26, 'ellipse;aspect=fixed;fillColor=#9AA0A6;strokeColor=none;', ''),
    shape('final', 'End', 'M6 10a9 9 0 1018 0 9 9 0 10-18 0M10 10a5 5 0 1010 0 5 5 0 10-10 0', 30, 30, 'shape=doubleEllipse;aspect=fixed;', ''),
    shape('choice', 'Choice', 'M15 2l9 8-9 8-9-8z', 40, 40, 'rhombus;', ''),
    shape('fork', 'Fork, join', 'M3 8h24v4H3z', 100, 10, 'rounded=1;arcSize=20;fillColor=#9AA0A6;strokeColor=none;', ''),
  ],
  mind: [
    shape('central', 'Central idea', ellipse, 140, 80, 'ellipse;fontStyle=1;', 'Central idea'),
    shape('topic', 'Topic', 'M7 3h16a4 4 0 010 14H7a4 4 0 010-14z', 130, 40, 'rounded=1;arcSize=50;', 'Topic'),
  ],
  gantt: [],
}

export const findShape = (id: string) => Object.values(shapes).flat().find((item) => item.id === id)

export interface ConnectorKind {
  id: string
  name: string
  hint: string
  style: string
  label?: string
}

const right = 'edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;'
const straight = 'html=1;'
const message = 'edgeStyle=sequenceEdgeStyle;rounded=0;curved=0;html=1;verticalAlign=bottom;'
const none = 'startArrow=none;endArrow=none;'
const arrow = 'startArrow=none;endArrow=block;endFill=1;'
const open = 'startArrow=none;endArrow=open;endSize=10;'
const hollow = 'startArrow=none;endArrow=block;endFill=0;endSize=14;'

const link = (id: string, name: string, hint: string, style: string, label?: string): ConnectorKind => ({
  id,
  name,
  hint,
  label,
  style: `${style}link=${id};`,
})

/** The first of each type is what a new connection starts as. */
export const connectors: Record<DiagramType, ConnectorKind[]> = {
  flow: [
    link('arrow', 'Arrow', '→', right + arrow),
    link('line', 'Line', '−', right + none),
    link('dashed', 'Dashed arrow', '⇢', `${right}${arrow}dashed=1;`),
  ],
  class: [
    link('association', 'Association', '−', right + none),
    link('directed', 'Directed', '→', right + open),
    link('inheritance', 'Inheritance', '▷', right + hollow),
    link('implementation', 'Implements', '⇢▷', `${right}${hollow}dashed=1;`),
    link('aggregation', 'Aggregation', '◇', `${right}startArrow=diamondThin;startFill=0;startSize=16;endArrow=none;`),
    link('composition', 'Composition', '◆', `${right}startArrow=diamondThin;startFill=1;startSize=16;endArrow=none;`),
    link('dependency', 'Dependency', '⇢', `${right}${open}dashed=1;`),
  ],
  seq: [
    link('message', 'Message', '→', message + arrow, 'message'),
    link('async', 'Async', '⇀', message + open, 'message'),
    link('reply', 'Reply', '⇠', `${message}${open}dashed=1;`, 'reply'),
  ],
  er: [
    link('1n', 'One to many', '1 : N', right + arrow, 'has many'),
    link('nm', 'Many to many', 'N : M', `${right}startArrow=block;startFill=1;endArrow=block;endFill=1;`),
    link('11', 'One to one', '1 : 1', right + none),
  ],
  dfd: [link('data', 'Data flow', '→', straight + arrow, 'data')],
  state: [link('transition', 'Transition', '→', right + arrow, 'event')],
  mind: [link('branch', 'Branch', '−', 'curved=1;html=1;startArrow=none;endArrow=none;strokeWidth=3;')],
  gantt: [link('none', 'None', '−', straight + none)],
  ucd: [
    link('uses', 'Association', '−', straight + none),
    link('include', 'Include', '⇢', `${straight}${open}dashed=1;`, '«include»'),
    link('extend', 'Extend', '⇢', `${straight}${open}dashed=1;`, '«extend»'),
    link('general', 'Generalisation', '▷', straight + hollow),
  ],
}

export const findConnector = (id: string) => Object.values(connectors).flat().find((item) => item.id === id)

/** Outline colours, each with a darker twin that reads on paper. */
export const swatches = [
  { name: 'Mint', color: '#9FE3D6', print: '#23A58B' },
  { name: 'Sky', color: '#7CC4FF', print: '#2F86C8' },
  { name: 'Lime', color: '#C8F25A', print: '#7BA515' },
  { name: 'Peach', color: '#FFB48A', print: '#C8622B' },
  { name: 'Pale', color: '#E4EEE9', print: '#7E9A93' },
]

export interface Row {
  name: string
  type: string
  pk: boolean
  fk: boolean
}

/** An entity or a class, apart from how it is drawn. */
export interface Box {
  name: string
  kind: 'entity' | 'class'
  weak?: boolean
  stereotype?: string
  rows?: Row[]
  attributes?: string[]
  methods?: string[]
}

export interface Selection {
  count: number
  kind: 'none' | 'box' | 'shape' | 'edge' | 'many'
  /** What the panel calls it */
  what: string
  label: string
  box: Box | null
  connector: string
  color: string
}

export interface CanvasState {
  selection: Selection
  canUndo: boolean
  canRedo: boolean
  zoom: number
  grid: boolean
  shapes: number
  links: number
  /** Mermaid or PlantUML for what is on the canvas, null when the type has none */
  code: string | null
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'across' | 'down'

export type ExportFormat = 'png' | 'svg' | 'pdf'

/** What the canvas frame offers to the screen around it. */
export interface Canvas {
  /** Resolves once the fonts that box sizes depend on are in */
  ready: Promise<unknown>
  load(xml: string | null, type: DiagramType): void
  xml(): string
  /** At a point in the frame, or in the middle of what is visible */
  add(shape: string, at?: { x: number; y: number }): void
  /** Becomes the style of new connections, and restyles or joins the selection */
  connect(connector: string): void
  rename(label: string): void
  setBox(box: Box): void
  setColor(color: string): void
  remove(): void
  duplicate(): void
  selectAll(): void
  undo(): void
  redo(): void
  align(how: Align): void
  toggleGrid(): void
  zoom(how: 'in' | 'out' | 'fit' | 'actual'): void
  /** Draws what the Mermaid or PlantUML text describes, or throws saying what is wrong */
  fromCode(code: string): void
  /** Rewrites the code in PlantUML or back in Mermaid */
  useLanguage(plant: boolean): void
  /** Draws boxes and the links between them, laid out by who points to whom */
  build(boxes: Box[], links: { from: string; to: string; connector: string; label: string }[]): void
  image(format: ExportFormat, light: boolean): Promise<Uint8Array>
  focus(): void
  /** Finish a label being typed on the canvas */
  commit(): void
  clipboard(how: 'copy' | 'cut' | 'paste'): void
  hasSelection(): boolean

  onChange: () => void
  onState: (state: CanvasState) => void
  /** Keys the screen or the app handles */
  onKey: (event: KeyboardEvent) => void
  onMenu: (at: { x: number; y: number }) => void
  /** The canvas was pressed, so menus around it should close */
  onPress: () => void
  /** A box was double-clicked, so its name should be edited in the panel */
  onEdit: () => void
}
