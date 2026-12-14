/** Small helpers for reading cells, shared by the canvas and the Mermaid code. */
import { connectors, findConnector, type ConnectorKind, type DiagramType } from './catalog'

/** 'shape=x;rounded=1;' as an object. A bare first word such as 'rhombus' counts as a shape. */
export function styleOf(cell: any): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of String(cell.style ?? '').split(';')) {
    const equals = part.indexOf('=')
    if (equals > 0) out[part.slice(0, equals)] = part.slice(equals + 1)
    else if (part) out.shape ??= part
  }
  return out
}

/** A cell's label as plain text, whatever it was typed or imported as. */
export function labelOf(cell: any): string {
  let value = cell.value
  if (value?.getAttribute) value = value.getAttribute('label')
  const text = String(value ?? '')
  if (styleOf(cell).html !== '1' || !/[<&]/.test(text)) return text.trim()
  // Parsed, never inserted into the page, so nothing in it can run
  const doc = new DOMParser().parseFromString(text.replace(/<br\s*\/?>|<\/(div|p)>/gi, '$&\n'), 'text/html')
  return (doc.body.textContent ?? '').trim()
}

export function connectorOf(edge: any, type: DiagramType): ConnectorKind {
  const style = styleOf(edge)
  const tagged = style.link ? findConnector(style.link) : undefined
  if (tagged && connectors[type].includes(tagged)) return tagged
  return connectors[type][0]
}
