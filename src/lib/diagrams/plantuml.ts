/**
 * PlantUML for the diagram types it has words for. The canvas already speaks Mermaid,
 * so this only translates text to and from that. It covers the everyday subset.
 */
import type { DiagramType } from './catalog'

export const PLANTUML_TYPES: DiagramType[] = ['flow', 'class', 'seq', 'er', 'dfd', 'ucd', 'state', 'mind', 'gantt']

export const isPlantUml = (code: string) => /^\s*@start(uml|mindmap|gantt)\b/.test(code)

/** Lines that only change the looks, which the app's theme decides */
const SKIPPED = /^(@start(uml|mindmap|gantt)|@end(uml|mindmap|gantt)|skinparam|title|hide|show|left to right|top to bottom|autonumber|activate|deactivate|destroy|==|\.\.\.|\|\||header|footer|scale|caption)/

function statements(code: string) {
  return code
    .replace(/\/'[\s\S]*?'\//g, '')
    .replace(/^\s*skinparam[^{\n]*\{[\s\S]*?\}/gm, '')
    .replace(/^\s*note\b[^:"\n]*$[\s\S]*?^\s*end ?note\s*$/gm, '')
    .replace(/^\s*note\s+(left|right|top|bottom|over)\b.*:.*$/gm, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("'") && !SKIPPED.test(line))
}

const unknown = (line: string) => new Error(`This PlantUML line is not supported yet:\n${line}`)

/** A name Mermaid accepts where it cannot be quoted */
const word = (text: string) => text.replace(/^"|"$/g, '').trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'unnamed'

/** Arrows may carry a colour or a direction, such as -[#red]-> and -up-> */
const plainArrow = (arrow: string) => arrow.replace(/\[[^\]]*\]/g, '').replace(/(?<=[-.])(up|down|left|right|u|d|l|r)(?=[-.])/g, '')

const quoted = (text: string) => `"${text.replace(/"/g, '#quot;').replace(/\\n/g, '<br>')}"`
const unquoted = (text: string) => text.replace(/^"|"$/g, '').replace(/#quot;/g, "'").replace(/<br>/g, '\\n')

// ---- PlantUML to Mermaid ----

function classFrom(lines: string[]) {
  const out = ['classDiagram']
  const relations: string[] = []
  let open = false
  let packages = 0
  for (const line of lines) {
    let found
    if (open) {
      if (line === '}') {
        out.push('  }')
        open = false
      } else if (!/^(--|\.\.|==|__)/.test(line)) {
        out.push(`    ${line.replace(/\{(static|abstract|classifier|field|method)\}\s*/g, '')}`)
      }
    } else if (/^(package|namespace)\b.*\{$/.test(line)) packages++
    else if (line === '}' && packages) packages--
    else if (
      (found =
        /^(abstract class|abstract|class|interface|enum)\s+("[^"]+"|[\w.]+)(?:\s+as\s+(\w+))?(?:\s*<<\s*([^>]+?)\s*>>)?(?:\s+extends\s+([\w.]+))?(?:\s+implements\s+([\w., ]+?))?\s*(\{\s*\}?)?$/.exec(line))
    ) {
      const [, kind, title, alias, stereotype, base, interfaces, brace] = found
      const name = word(alias ?? title)
      const mark = stereotype ?? { interface: 'interface', enum: 'enumeration', abstract: 'abstract', 'abstract class': 'abstract', class: '' }[kind]
      if (base) relations.push(`  ${name} --|> ${word(base)}`)
      for (const other of interfaces?.split(',') ?? []) relations.push(`  ${name} ..|> ${word(other)}`)
      if (brace === '{') {
        out.push(`  class ${name} {`)
        if (mark) out.push(`    <<${mark}>>`)
        open = true
      } else if (mark) out.push(`  class ${name} {`, `    <<${mark}>>`, '  }')
      else out.push(`  class ${name}`)
    } else if (
      (found = /^("[^"]+"|[\w.]+)\s*(?:"[^"]*"\s*)?([<*o|^]*[-.](?:\[[^\]]*\]|[a-z]*[-.])*[>*o|^]*)\s*(?:"[^"]*"\s*)?("[^"]+"|[\w.]+)\s*(?::\s*(.*))?$/.exec(line))
    ) {
      const [, from, raw, to, label] = found
      const arrow = plainArrow(raw)
      const [, left, right] = /^([^-.]*)[-.]+(.*)$/.exec(arrow)!
      const link = left.replace('^', '<|') + (arrow.includes('.') ? '..' : '--') + right.replace('^', '|>')
      relations.push(`  ${word(from)} ${link} ${word(to)}${label ? ` : ${label.replace(/\s*[<>]$/, '')}` : ''}`)
    } else throw unknown(line)
  }
  return [...out, ...relations].join('\n')
}

function sequenceFrom(lines: string[]) {
  const people = new Map<string, { id: string; label: string; actor: boolean }>()
  const body: string[] = []
  const person = (name: string, label?: string, actor = false) => {
    const key = name.replace(/^"|"$/g, '')
    if (!people.has(key)) people.set(key, { id: `p${people.size + 1}`, label: label ?? key, actor })
    return people.get(key)!.id
  }
  for (const line of lines) {
    let found
    if (
      (found = /^(actor|participant|boundary|control|entity|database|collections|queue)\s+("[^"]+"|[^\s"]+)(?:\s+as\s+("[^"]+"|[^\s"]+))?(?:\s.*)?$/.exec(line))
    ) {
      const [, kind, first, second] = found
      // Either side of "as" may be the quoted label, the other is the short name
      const [name, label] = !second ? [first, first] : second.startsWith('"') ? [first, second] : [second, first]
      person(name, label.replace(/^"|"$/g, ''), kind === 'actor')
    } else if ((found = /^("[^"]+"|[^\s"<-]+)\s*(<<?--?|--?>>?)\s*("[^"]+"|[^:\s]+)\s*(?::\s*(.*))?$/.exec(line))) {
      const [, left, arrow, right, text] = found
      const [from, to] = arrow.startsWith('<') ? [right, left] : [left, right]
      const mermaid = arrow.includes('--') ? '-->>' : /<<|>>/.test(arrow) ? '-)' : '->>'
      body.push(`  ${person(from)}${mermaid}${person(to)}: ${text || 'message'}`)
    } else if (/^(alt|else|opt|loop|par|critical|break|end)\b/.test(line)) body.push(`  ${line}`)
    else throw unknown(line)
  }
  const heads = [...people.values()].map(({ id, label, actor }) => `  ${actor ? 'actor' : 'participant'} ${id} as ${label}`)
  return ['sequenceDiagram', ...heads, ...body].join('\n')
}

function erFrom(lines: string[]) {
  const out = ['erDiagram']
  const names = new Map<string, string>()
  const name = (text: string) => names.get(text.replace(/^"|"$/g, '')) ?? word(text)
  let open = false
  for (const line of lines) {
    let found
    if (open) {
      if (line === '}') {
        out.push('  }')
        open = false
        continue
      }
      if (/^(--|\.\.|==|__)/.test(line)) continue
      const keys = ['PK', 'FK'].filter((key) => new RegExp(`(<<\\s*${key}\\s*>>|\\b${key}\\b)`, 'i').test(line))
      const text = line
        .replace(/<<[^>]*>>/g, '')
        .replace(/\b(PK|FK)\b,?/g, '')
        .replace(/^[*+#-]\s*/, '')
        .trim()
      const [field, type] = text.includes(':') ? text.split(':') : text.split(/\s+/).reverse()
      const clean = (type ?? '').trim().replace(/[^\w()[\]-]+/g, '_') || 'any'
      out.push(`    ${clean} ${word(field)}${keys.length ? ` ${keys.join(', ')}` : ''}`)
    } else if ((found = /^(?:entity|class)\s+("[^"]+"|\w+)(?:\s+as\s+(\w+))?(?:\s*<<[^>]*>>)?\s*(\{)?$/.exec(line))) {
      const [, title, alias, brace] = found
      if (alias) names.set(alias, word(title))
      out.push(`  ${word(title)}${brace ? ' {' : ''}`)
      open = !!brace
    } else if ((found = /^("[^"]+"|\w+)\s*([|}o]{2})\s*(?:[-.](?:\[[^\]]*\]|[a-z]*[-.])*)\s*([|{o]{2})\s*("[^"]+"|\w+)\s*(?::\s*(.*))?$/.exec(line))) {
      const [, from, left, right, to, label] = found
      out.push(`  ${name(from)} ${left}--${right} ${name(to)} : ${quoted(unquoted(label ?? ''))}`)
    } else throw unknown(line)
  }
  return out.join('\n')
}

function useCaseFrom(lines: string[], direction: string) {
  type Node = { id: string; label: string; kind: 'actor' | 'usecase' | 'remark'; group?: number }
  const nodes = new Map<string, Node>()
  const groups: string[] = []
  const links: string[] = []
  let group: number | undefined

  /** `:Ann:` is an actor, `(Log in)` a use case, anything else is looked up by name */
  const node = (text: string, alias?: string, kind?: Node['kind']) => {
    const label = text.replace(/^["(:]|[":)]$/g, '')
    const key = alias ?? label
    let found = nodes.get(key)
    if (!found) {
      found = { id: `n${nodes.size + 1}`, label, kind: kind ?? (text.startsWith(':') ? 'actor' : 'usecase'), group }
      nodes.set(key, found)
    }
    return found.id
  }

  const end = String.raw`(:[^:]+:|\([^)]+\)|"[^"]+"|[\w.]+)`
  const relation = new RegExp(String.raw`^${end}\s*([<|]*[-.](?:\[[^\]]*\]|[a-z]*[-.])*[>|]*)\s*${end}\s*(?::\s*(.*))?$`)

  for (const line of lines) {
    let found
    if ((found = /^(?:rectangle|package)\s+("[^"]+"|[\w.]+)(?:\s+as\s+\w+)?\s*\{$/.exec(line))) {
      group = groups.push(found[1].replace(/^"|"$/g, '')) - 1
    } else if (line === '}') group = undefined
    else if ((found = /^note\s+("[^"]+")\s+as\s+(\w+)$/.exec(line))) node(found[1], found[2], 'remark')
    else if ((found = /^(actor|usecase)\s+(:[^:]+:|\([^)]+\)|"[^"]+"|[\w.]+)(?:\s+as\s+(\w+))?(?:\s*<<[^>]*>>)?$/.exec(line))) {
      node(found[2], found[3], found[1] as Node['kind'])
    } else if ((found = /^(:[^:]+:|\([^)]+\))(?:\s+as\s+(\w+))?$/.exec(line))) node(found[1], found[2])
    else if ((found = relation.exec(line))) {
      const [, left, raw, right, label = ''] = found
      const arrow = plainArrow(raw)
      // The arrow head says which way it points
      const [from, to] = arrow.startsWith('<') ? [node(right), node(left)] : [node(left), node(right)]
      if (arrow.includes('.')) links.push(`  ${from} -.->|${quoted(/extend/i.test(label) ? 'extend' : 'include')}| ${to}`)
      else {
        const link = arrow.includes('|') ? '-->' : '---'
        links.push(`  ${from} ${link}${label ? `|${quoted(label)}|` : ''} ${to}`)
      }
    } else throw unknown(line)
  }

  const shape = ({ id, label, kind }: Node) =>
    kind === 'actor' ? `${id}{{${quoted(label)}}}` : kind === 'usecase' ? `${id}([${quoted(label)}])` : `${id}[${quoted(label)}]`
  const all = [...nodes.values()]
  const grouped = groups.flatMap((title, i) => [
    `  subgraph g${i + 1}[${quoted(title)}]`,
    ...all.filter((one) => one.group === i).map((one) => `    ${shape(one)}`),
    '  end',
  ])
  const loose = all.filter((one) => one.group === undefined).map((one) => `  ${shape(one)}`)
  return [`flowchart ${direction}`, ...grouped, ...loose, ...links].join('\n')
}

// ---- activity diagrams, which are flowcharts ----

type Tail = { id: string; label: string }
type Frame =
  | { type: 'if'; decision: string; ends: Tail[]; elsed: boolean }
  | { type: 'while'; decision: string }
  | { type: 'repeat'; first?: string }
  | { type: 'fork'; bar: string; ends: Tail[] }

function activityFrom(lines: string[]) {
  const nodes: { id: string; kind: 'start' | 'end' | 'step' | 'decision' | 'bar'; text: string }[] = []
  const edges: { from: string; to: string; label: string }[] = []
  let tails: Tail[] = []
  const stack: Frame[] = []
  const legacy = new Map<string, string>()

  const make = (kind: (typeof nodes)[number]['kind'], text: string) => {
    const node = { id: `n${nodes.length + 1}`, kind, text }
    nodes.push(node)
    return node.id
  }
  const link = (from: string, to: string, label = '') => edges.push({ from, to, label })
  /** Add a node after whatever came before it */
  const place = (id: string) => {
    for (const tail of tails) link(tail.id, id, tail.label)
    for (const frame of stack) if (frame.type === 'repeat' && !frame.first) frame.first = id
    tails = [{ id, label: '' }]
    return id
  }
  const top = <T extends Frame['type']>(type: T) => {
    const frame = stack.at(-1)
    if (!frame || frame.type !== type) throw new Error(`This PlantUML has an "end" that does not match anything:\n${type}`)
    return frame as Extract<Frame, { type: T }>
  }

  // An action may run over several lines, up to the mark that closes it
  const joined: string[] = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^#\w+:/, ':')
    if (line.startsWith(':')) while (!/[;|<>/\]}]$/.test(line) && i + 1 < lines.length) line += ` ${lines[++i]}`
    joined.push(line)
  }

  for (const line of joined) {
    let found
    if ((found = /^:(.*)[;|<>/\]}]$/.exec(line))) place(make('step', found[1].trim()))
    else if (/^start$/i.test(line)) place(make('start', 'Start'))
    else if (/^(stop|end)$/i.test(line)) {
      place(make('end', 'End'))
      tails = []
    } else if (/^(detach|kill)$/i.test(line)) tails = []
    else if ((found = /^if\s*\((.*?)\)\s*(?:then\s*(?:\((.*?)\))?)?$/i.exec(line))) {
      const decision = place(make('decision', found[1]))
      stack.push({ type: 'if', decision, ends: [], elsed: false })
      tails = [{ id: decision, label: found[2] ?? '' }]
    } else if ((found = /^elseif\s*\((.*?)\)\s*(?:then\s*(?:\((.*?)\))?)?$/i.exec(line))) {
      const frame = top('if')
      frame.ends.push(...tails)
      const decision = make('decision', found[1])
      link(frame.decision, decision, 'no')
      frame.decision = decision
      tails = [{ id: decision, label: found[2] ?? '' }]
    } else if ((found = /^else\s*(?:\((.*?)\))?$/i.exec(line))) {
      const frame = top('if')
      frame.ends.push(...tails)
      frame.elsed = true
      tails = [{ id: frame.decision, label: found[1] ?? '' }]
    } else if (/^end ?if$/i.test(line)) {
      const frame = top('if')
      stack.pop()
      tails = [...frame.ends, ...tails, ...(frame.elsed ? [] : [{ id: frame.decision, label: '' }])]
    } else if ((found = /^while\s*\((.*?)\)(?:\s*is\s*\((.*?)\))?$/i.exec(line))) {
      const decision = place(make('decision', found[1]))
      stack.push({ type: 'while', decision })
      tails = [{ id: decision, label: found[2] ?? '' }]
    } else if ((found = /^end ?while\s*(?:\((.*?)\))?$/i.exec(line))) {
      const frame = top('while')
      stack.pop()
      for (const tail of tails) link(tail.id, frame.decision, tail.label)
      tails = [{ id: frame.decision, label: found[1] ?? '' }]
    } else if (/^repeat$/i.test(line)) stack.push({ type: 'repeat' })
    else if ((found = /^repeat\s*while\s*\((.*?)\)(?:\s*is\s*\((.*?)\))?(?:\s*not\s*\((.*?)\))?$/i.exec(line))) {
      const frame = top('repeat')
      stack.pop()
      const decision = place(make('decision', found[1]))
      if (frame.first) link(decision, frame.first, found[2] ?? '')
      tails = [{ id: decision, label: found[3] ?? '' }]
    } else if (/^fork$/i.test(line)) {
      const bar = place(make('bar', ' '))
      stack.push({ type: 'fork', bar, ends: [] })
    } else if (/^fork again$/i.test(line)) {
      const frame = top('fork')
      frame.ends.push(...tails)
      tails = [{ id: frame.bar, label: '' }]
    } else if (/^end ?(fork|merge)$/i.test(line)) {
      const frame = top('fork')
      stack.pop()
      tails = [...frame.ends, ...tails]
      place(make('bar', ' '))
    } else if (/^(\|.*\||(partition|group|rectangle|card)\b.*\{|\})$/i.test(line)) continue
    else if ((found = /^(\(\*\)|"[^"]+")\s*(?:-+>|\.+>)\s*(?:\[([^\]]*)\]\s*)?(\(\*\)|"[^"]+")$/.exec(line))) {
      // The older style: every line joins two named steps
      const node = (name: string, source: boolean) => {
        if (name === '(*)') {
          const key = source ? '(*)start' : '(*)end'
          if (!legacy.has(key)) legacy.set(key, make(source ? 'start' : 'end', source ? 'Start' : 'End'))
          return legacy.get(key)!
        }
        const text = name.slice(1, -1)
        if (!legacy.has(text)) legacy.set(text, make(text.endsWith('?') ? 'decision' : 'step', text))
        return legacy.get(text)!
      }
      link(node(found[1], true), node(found[3], false), found[2] ?? '')
    } else throw unknown(line)
  }

  const shape = ({ id, kind, text }: (typeof nodes)[number]) =>
    kind === 'start' || kind === 'end' ? `${id}([${quoted(text)}])` : kind === 'decision' ? `${id}{${quoted(text)}}` : kind === 'bar' ? `${id}((${quoted(text)}))` : `${id}[${quoted(text)}]`
  return [
    'flowchart TD',
    ...nodes.map((node) => `  ${shape(node)}`),
    ...edges.map((edge) => `  ${edge.from} -->${edge.label ? `|${quoted(edge.label)}|` : ''} ${edge.to}`),
  ].join('\n')
}

function dfdFrom(lines: string[]) {
  const nodes = new Map<string, { id: string; label: string; kind: 'process' | 'store' | 'external' }>()
  const links: string[] = []
  const KINDS: Record<string, 'process' | 'store' | 'external'> = {
    usecase: 'process', circle: 'process', component: 'process', database: 'store', storage: 'store', queue: 'store',
  }
  const node = (text: string, alias?: string, keyword = '') => {
    const label = text.replace(/^"|"$/g, '')
    const key = alias ?? label
    if (!nodes.has(key)) nodes.set(key, { id: `n${nodes.size + 1}`, label, kind: KINDS[keyword] ?? 'external' })
    return nodes.get(key)!.id
  }
  const end = String.raw`("[^"]+"|[\w.]+)`
  const relation = new RegExp(String.raw`^${end}\s*([<|]*[-.](?:\[[^\]]*\]|[a-z]*[-.])*[>|]*)\s*${end}\s*(?::\s*(.*))?$`)
  for (const line of lines) {
    let found
    if ((found = /^(usecase|circle|component|database|storage|queue|rectangle|entity|actor|agent|artifact|card|node)\s+("[^"]+"|[\w.]+)(?:\s+as\s+(\w+))?$/.exec(line))) {
      node(found[2], found[3], found[1])
    } else if ((found = relation.exec(line))) {
      const [, left, raw, right, label = ''] = found
      const [from, to] = plainArrow(raw).startsWith('<') ? [node(right), node(left)] : [node(left), node(right)]
      links.push(`  ${from} -->${label ? `|${quoted(label)}|` : ''} ${to}`)
    } else throw unknown(line)
  }
  const shape = ({ id, label, kind }: { id: string; label: string; kind: string }) =>
    kind === 'process' ? `${id}((${quoted(label)}))` : kind === 'store' ? `${id}[(${quoted(label)})]` : `${id}[${quoted(label)}]`
  return ['flowchart LR', ...[...nodes.values()].map((one) => `  ${shape(one)}`), ...links].join('\n')
}

function stateFrom(lines: string[]) {
  const nodes = new Map<string, { id: string; label: string; kind: string }>()
  const links: string[] = []
  const node = (text: string, kind = '', alias?: string) => {
    if (text === '[*]') return '[*]'
    const label = text.replace(/^"|"$/g, '')
    const key = alias ?? label
    if (!nodes.has(key)) nodes.set(key, { id: `s${nodes.size + 1}`, label, kind })
    else if (kind) nodes.get(key)!.kind = kind
    return nodes.get(key)!.id
  }
  const end = String.raw`(\[\*\]|"[^"]+"|[\w.]+)`
  const transition = new RegExp(String.raw`^${end}\s*([<]?[-.]+(?:\[[^\]]*\]|[a-z]*[-.])*[>]?)\s*${end}\s*(?::\s*(.*))?$`)
  for (const line of lines) {
    let found
    if ((found = /^state\s+("[^"]+"|[\w.]+)(?:\s+as\s+(\w+))?(?:\s*<<\s*(\w+)\s*>>)?\s*(\{)?$/.exec(line))) {
      if (found[4]) throw new Error('States inside other states are not supported yet')
      node(found[1], /^(choice|fork|join)$/.test(found[3] ?? '') ? found[3].replace('join', 'fork') : '', found[2])
    } else if (/^state\s+\w+\s*:/.test(line) || /^[\w.]+\s*:[^>-]*$/.test(line)) continue
    else if ((found = transition.exec(line))) {
      const [, left, raw, right, label = ''] = found
      const arrow = plainArrow(raw)
      const [from, to] = arrow.startsWith('<') ? [node(right), node(left)] : [node(left), node(right)]
      links.push(`  ${from} --> ${to}${label ? ` : ${label}` : ''}`)
    } else throw unknown(line)
  }
  const declared = [...nodes.values()].map((one) =>
    one.kind ? `  state ${one.id} <<${one.kind}>>` : `  state ${quoted(one.label)} as ${one.id}`,
  )
  return ['stateDiagram-v2', ...declared, ...links].join('\n')
}

/** Mermaid keeps mind map text free of brackets, which would be read as shapes */
const topicText = (text: string) => text.replace(/\s+/g, ' ').replace(/[()[\]{}"]/g, ' ').trim() || 'Topic'

function mindFrom(lines: string[]) {
  const out = ['mindmap']
  let first = true
  for (const line of lines) {
    const found = /^([*+-]+)(?:\[[^\]]*\])?_?(:?)\s*(.*?);?$/.exec(line)
    if (!found) throw unknown(line)
    const text = topicText(found[3])
    // Mermaid has one root, so a second top level topic becomes a branch of the first
    const depth = Math.max(first ? 1 : 2, found[1].length)
    out.push(`${'  '.repeat(depth)}${first ? `root((${text}))` : text}`)
    first = false
  }
  return out.join('\n')
}

function ganttFrom(lines: string[], code: string) {
  const out = ['gantt', '  dateFormat YYYY-MM-DD']
  const ids = new Map<string, string>()
  let start = ''
  let previous = ''
  let found
  const title = /^\s*title\s+(.+)$/m.exec(code)
  if (title) out.splice(1, 0, `  title ${title[1].trim()}`)
  const unit = (n: string, word: string) => `${n}${word.startsWith('week') ? 'w' : 'd'}`
  for (const line of lines) {
    if ((found = /^project\s+starts\s+(?:the\s+|on\s+)?(\d{4}-\d{2}-\d{2})$/i.exec(line))) start = found[1]
    else if ((found = /^--\s*(.*?)\s*--$/.exec(line))) out.push(`  section ${found[1]}`)
    else if (
      (found = /^(then\s+)?\[([^\]]+)\]\s+(?:(starts?\s+(?:(?:at\s+)?\[([^\]]+)\]'s\s+(?:end|start)|(?:the\s+|on\s+)?(\d{4}-\d{2}-\d{2})))\s+and\s+)?(?:lasts?|requires?)\s+(\d+)\s+(days?|weeks?)$/i.exec(
        line,
      ))
    ) {
      const [, then, name, , after, date, count, word] = found
      const id = `t${ids.size + 1}`
      ids.set(name, id)
      const begin = date ?? (after ? `after ${ids.get(after) ?? previous}` : then && previous ? `after ${previous}` : start || new Date().toISOString().slice(0, 10))
      out.push(`  ${name.replace(/:/g, ' ')} :${id}, ${begin}, ${unit(count, word)}`)
      previous = id
    } else if (/^\[[^\]]+\]\s+(is|happens|has|links|displays)\b/i.test(line)) continue
    else throw unknown(line)
  }
  return out.join('\n')
}

export function fromPlantUml(code: string, type: DiagramType) {
  const lines = statements(code)
  if (type === 'flow') return activityFrom(lines)
  if (type === 'dfd') return dfdFrom(lines)
  if (type === 'state') return stateFrom(lines)
  if (type === 'mind') return mindFrom(lines)
  if (type === 'gantt') return ganttFrom(lines, code)
  if (type === 'class') return classFrom(lines)
  if (type === 'seq') return sequenceFrom(lines)
  if (type === 'er') return erFrom(lines)
  return useCaseFrom(lines, /^\s*left to right/m.test(code) ? 'LR' : 'TD')
}

// ---- Mermaid to PlantUML. The input is always text this app wrote itself. ----

function classTo(lines: string[]) {
  const kinds: Record<string, string> = { interface: 'interface', enumeration: 'enum', abstract: 'abstract class' }
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const open = /^  class (\S+) \{$/.exec(lines[i])
    const mark = open && /^    <<(.+)>>$/.exec(lines[i + 1] ?? '')
    if (mark) {
      i++
      const kind = kinds[mark[1]]
      out.push(kind ? `${kind} ${open[1]} {` : `class ${open[1]} <<${mark[1]}>> {`)
    } else out.push(lines[i].replace(/^  /, ''))
  }
  return out
}

function sequenceTo(lines: string[]) {
  const arrows: Record<string, string> = { '->>': '->', '-->>': '-->', '-)': '->>' }
  return lines.map((line) => {
    const head = /^  (actor|participant) (\S+) as (.*)$/.exec(line)
    if (head) return `${head[1]} "${head[3]}" as ${head[2]}`
    return line.replace(/^  (\S+?)(-->>|->>|-\))(\S+?): (.*)$/, (_, from, arrow, to, text) => `${from} ${arrows[arrow]} ${to} : ${text}`)
  })
}

function erTo(lines: string[]) {
  return lines.map((line) => {
    let found
    if ((found = /^    (\S+) (\S+)(?: (.*))?$/.exec(line))) {
      const [, type, name, keys] = found
      return `  ${name} : ${type}${keys?.split(', ').map((key) => ` <<${key}>>`).join('') ?? ''}`
    }
    if (line === '  }') return '}'
    if ((found = /^  (\S+) ([|}o]{2}--[|{o]{2}) (\S+) : (".*")$/.exec(line))) {
      const label = unquoted(found[4])
      return `${found[1]} ${found[2]} ${found[3]}${label ? ` : ${label}` : ''}`
    }
    return line.replace(/^  (\S+)( \{)?$/, 'entity $1$2')
  })
}

function useCaseTo(lines: string[]) {
  const out = lines.map((line) => {
    const text = line.trim()
    let found
    if ((found = /^subgraph \S+\[(".*")\]$/.exec(text))) return `rectangle "${unquoted(found[1])}" {`
    if (text === 'end') return '}'
    const indent = line.slice(2, line.length - text.length)
    if ((found = /^(\S+?)\{\{(".*")\}\}$/.exec(text))) return `${indent}actor "${unquoted(found[2])}" as ${found[1]}`
    if ((found = /^(\S+?)\(\[(".*")\]\)$/.exec(text))) return `${indent}usecase "${unquoted(found[2])}" as ${found[1]}`
    if ((found = /^(\S+?)\[(".*")\]$/.exec(text))) return `${indent}note "${unquoted(found[2])}" as ${found[1]}`
    if ((found = /^(\S+) (---|-->|-\.->)(?:\|(".*")\|)? (\S+)$/.exec(text))) {
      const [, from, arrow, label, to] = found
      if (arrow === '-.->') return `${from} ..> ${to} : <<${unquoted(label ?? '"include"')}>>`
      return `${from} ${arrow === '-->' ? '--|>' : '--'} ${to}${label ? ` : ${unquoted(label)}` : ''}`
    }
    return text
  })
  return ['left to right direction', ...out]
}

const text = (quotedText: string) => unquoted(quotedText)

/** Steps joined by name: the older activity style, which can draw any flowchart */
function flowTo(lines: string[]) {
  const names = new Map<string, string>()
  const used = new Set<string>()
  const kinds = new Map<string, string>()
  const edges: { from: string; to: string; label: string }[] = []
  for (const line of lines) {
    const row = line.trim()
    let found
    if ((found = /^(\S+?)(\(\[|\[\(|\[\[|\(\(|\{|\[\/|\[|\()(".*?")(\]\)|\)\]|\]\]|\)\)|\}|\/\]|\]|\))$/.exec(row))) {
      let name = text(found[3]).replace(/\\n/g, ' ').replace(/"/g, "'") || 'Step'
      if (found[2] === '{' && !name.endsWith('?')) name += '?'
      while (used.has(name)) name += ' '
      used.add(name)
      names.set(found[1], name)
      kinds.set(found[1], found[2])
    } else if ((found = /^(\S+) (?:---|-->|-\.->)(?:\|(".*?")\|)? (\S+)$/.exec(row))) {
      edges.push({ from: found[1], to: found[3], label: found[2] ? text(found[2]) : '' })
    }
  }
  const incoming = new Set(edges.map((edge) => edge.to))
  const outgoing = new Set(edges.map((edge) => edge.from))
  // A rounded start with nothing before it, or end with nothing after it, is the filled circle
  const mark = (id: string, source: boolean) =>
    kinds.get(id) === '([' && !(source ? incoming : outgoing).has(id) ? '(*)' : `"${names.get(id) ?? id}"`
  return edges.map((edge) => `${mark(edge.from, true)} -->${edge.label ? `[${edge.label}]` : ''} ${mark(edge.to, false)}`)
}

function dfdTo(lines: string[]) {
  return lines.map((line) => {
    const row = line.trim()
    let found
    if ((found = /^(\S+?)\(\((".*")\)\)$/.exec(row))) return `usecase "${text(found[2])}" as ${found[1]}`
    if ((found = /^(\S+?)\[\((".*")\)\]$/.exec(row))) return `database "${text(found[2])}" as ${found[1]}`
    if ((found = /^(\S+?)[[(](".*")[\])]$/.exec(row))) return `rectangle "${text(found[2])}" as ${found[1]}`
    if ((found = /^(\S+) -->(?:\|(".*")\|)? (\S+)$/.exec(row))) return `${found[1]} --> ${found[3]}${found[2] ? ` : ${text(found[2])}` : ''}`
    return row
  })
}

const DURATION = /^\d+[dwhm]$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

function ganttTo(lines: string[]) {
  const out: string[] = []
  const names = new Map<string, string>()
  let previous = ''
  let begin = ''
  for (const line of lines) {
    const row = line.trim()
    let found
    if ((found = /^title\s+(.+)$/.exec(row))) out.push(`title ${found[1]}`)
    else if ((found = /^section\s+(.+)$/.exec(row))) out.push(`-- ${found[1]} --`)
    else if ((found = /^(.*?)\s*:\s*(.+)$/.exec(row)) && !/^(dateFormat|axisFormat|excludes|todayMarker|includes)/.test(row)) {
      const parts = found[2].split(',').map((part) => part.trim())
      const tags = new Set(['done', 'active', 'crit', 'milestone'])
      const rest = parts.filter((part) => !tags.has(part))
      const length = rest.find((part) => DURATION.test(part)) ?? '1d'
      const date = rest.find((part) => DATE.test(part))
      const after = rest.find((part) => /^after\s+/.test(part))?.replace(/^after\s+/, '')
      const id = rest.find((part) => /^\w+$/.test(part) && !DURATION.test(part) && !DATE.test(part))
      const count = Number.parseInt(length)
      const span = `lasts ${count} ${length.endsWith('w') ? 'week' : 'day'}${count === 1 ? '' : 's'}`
      const start = date
        ? `starts ${date} and `
        : after && names.has(after)
          ? `starts at [${names.get(after)}]'s end and `
          : previous
            ? `starts at [${previous}]'s end and `
            : ''
      if (date && !begin) begin = date
      out.push(`[${found[1]}] ${start}${span}`)
      if (id) names.set(id, found[1])
      previous = found[1]
    }
  }
  return [`Project starts ${begin || new Date().toISOString().slice(0, 10)}`, ...out]
}

function mindTo(lines: string[]) {
  return lines
    .filter((line) => line.trim())
    .map((line) => {
      const depth = Math.max(1, (line.length - line.trimStart().length) / 2)
      const label = line.trim().replace(/^root\(\((.*)\)\)$/, '$1')
      return `${'*'.repeat(depth)} ${label}`
    })
}

/** PlantUML for the Mermaid the canvas produced */
export function toPlantUml(mermaid: string, type: DiagramType) {
  const lines = mermaid.split('\n').slice(1)
  if (type === 'mind') return ['@startmindmap', ...mindTo(lines), '@endmindmap'].join('\n')
  if (type === 'gantt') return ['@startgantt', ...ganttTo(lines), '@endgantt'].join('\n')
  const write = {
    flow: flowTo,
    dfd: dfdTo,
    state: (rows: string[]) => rows.map((row) => row.trim()),
    class: classTo,
    seq: sequenceTo,
    er: erTo,
    ucd: useCaseTo,
  }[type as 'flow' | 'dfd' | 'state' | 'class' | 'seq' | 'er' | 'ucd']
  return ['@startuml', ...write(lines), '@enduml'].join('\n')
}
