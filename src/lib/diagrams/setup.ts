/** Make draw.io's handles, guides and defaults look like the rest of Quadra. */
import type { dark } from './theme'

export function applyTheme(graph: any, theme: typeof dark) {
  // draw.io would invert our colours in a dark window, but they are already dark
  graph.setAdaptiveColors('none')
  const sheet = graph.getStylesheet()
  const font = { fontFamily: 'Familjen Grotesk' }
  Object.assign(sheet.getDefaultVertexStyle(), font, {
    fillColor: theme.box,
    strokeColor: theme.border,
    fontColor: theme.text,
    fontSize: 13,
    strokeWidth: 1.5,
  })
  Object.assign(sheet.getDefaultEdgeStyle(), font, {
    strokeColor: theme.edge,
    fontColor: theme.soft,
    fontSize: 12,
    strokeWidth: 2,
    labelBackgroundColor: theme.page,
  })
}

/** Run once, before the graph is made */
export function decorate(theme: typeof dark) {
  const accent = theme.title
  const ring = theme.page

  Object.assign(mxConstants, {
    VERTEX_SELECTION_COLOR: accent,
    VERTEX_SELECTION_DASHED: false,
    VERTEX_SELECTION_STROKEWIDTH: 1.5,
    EDGE_SELECTION_COLOR: accent,
    GUIDE_COLOR: accent,
    OUTLINE_COLOR: accent,
    DEFAULT_VALID_COLOR: accent,
    HIGHLIGHT_COLOR: accent,
    CONNECT_TARGET_COLOR: accent,
    OUTLINE_HIGHLIGHT_COLOR: accent,
    HANDLE_FILLCOLOR: accent,
    HANDLE_STROKECOLOR: ring,
    CONNECT_HANDLE_FILLCOLOR: accent,
    LABEL_HANDLE_FILLCOLOR: accent,
  })

  HoverIcons.prototype.arrowFill = accent
  for (const direction of ['Up', 'Right', 'Down', 'Left']) {
    HoverIcons.prototype[`triangle${direction}`] = HoverIcons.createTriangle(direction.toLowerCase(), accent, ring)
  }
  const dot = (size: number, color: string) =>
    Graph.createSvgImage(
      size,
      size,
      `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1.5}" fill="${color}" stroke="${ring}" stroke-width="1.5"/>`,
    )
  const corner = dot(12, accent)
  const middle = dot(10, theme.fk)
  mxVertexHandler.prototype.handleImage = corner
  mxVertexHandler.prototype.secondaryHandleImage = middle
  Object.assign(mxEdgeHandler.prototype, {
    handleImage: corner,
    endHandleImage: corner,
    terminalHandleImage: corner,
    endTerminalHandleImage: corner,
    fixedHandleImage: corner,
    endFixedHandleImage: corner,
    labelHandleImage: middle,
  })
  Object.assign(HoverIcons.prototype, { mainHandle: corner, endMainHandle: corner, secondaryHandle: middle })
  mxConstraintHandler.prototype.pointImage = dot(9, theme.edge)

  mxVertexHandler.prototype.rotationEnabled = false

  // A rounded outline around the rounded boxes
  const createSelectionShape = mxVertexHandler.prototype.createSelectionShape
  mxVertexHandler.prototype.createSelectionShape = function (bounds: any) {
    const shape = createSelectionShape.call(this, bounds)
    if (this.state.style.shape === 'quadraBox') {
      shape.isRounded = true
      shape.style = { absoluteArcSize: '1', arcSize: 24 }
    }
    return shape
  }
}
