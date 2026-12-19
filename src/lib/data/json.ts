/**
 * MongoDB sends documents as "extended JSON", where its own types are small
 * objects such as {"$oid": "..."}. These turn them back into what the shell shows.
 */
export interface Scalar {
  text: string
  kind: 'string' | 'number' | 'keyword' | 'type'
}

type Fields = Record<string, unknown>

/** Null for an object or array that has something to open. */
export function scalar(value: unknown): Scalar | null {
  if (value === null) return { text: 'null', kind: 'keyword' }
  if (typeof value === 'string') return { text: JSON.stringify(value), kind: 'string' }
  if (typeof value === 'number') return { text: String(value), kind: 'number' }
  if (typeof value !== 'object') return { text: String(value), kind: 'keyword' }
  if (Array.isArray(value)) return value.length ? null : { text: '[]', kind: 'type' }

  const fields = value as Fields
  const names = Object.keys(fields)
  if (!names.length) return { text: '{}', kind: 'type' }
  if (names.length > 1 || !names[0].startsWith('$')) return null
  const inner = fields[names[0]]
  const nested = inner as Fields
  switch (names[0]) {
    case '$oid':
      return { text: `ObjectId("${inner}")`, kind: 'type' }
    case '$date':
      // Years outside 1970 to 9999 arrive as milliseconds
      return { text: `ISODate("${typeof inner === 'string' ? inner : nested.$numberLong}")`, kind: 'type' }
    case '$numberDecimal':
    case '$numberDouble':
    case '$numberLong':
    case '$numberInt':
      return { text: String(inner), kind: 'number' }
    case '$regularExpression':
      return { text: `/${nested.pattern}/${nested.options}`, kind: 'string' }
    case '$timestamp':
      return { text: `Timestamp(${nested.t}, ${nested.i})`, kind: 'type' }
    case '$binary':
      return { text: `Binary("${String(nested.base64).slice(0, 40)}")`, kind: 'type' }
    default:
      return null
  }
}

/** A closed object or array on one line. */
export function preview(value: unknown): string {
  if (Array.isArray(value)) return value.length === 1 ? '[ 1 item ]' : `[ ${value.length} items ]`
  const parts: string[] = []
  let length = 0
  for (const [name, child] of Object.entries(value as Fields)) {
    const part = `${name}: ${scalar(child)?.text ?? (Array.isArray(child) ? '[…]' : '{…}')}`
    parts.push(part)
    length += part.length
    if (length > 120) {
      parts.push('…')
      break
    }
  }
  return `{ ${parts.join(', ')} }`
}
