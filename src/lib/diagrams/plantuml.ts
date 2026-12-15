/**
 * PlantUML for the diagram types it has words for. The canvas already speaks Mermaid,
 * so this only translates text to and from that. It covers the everyday subset.
 */
import type { DiagramType } from './catalog'

export const PLANTUML_TYPES: DiagramType[] = ['class', 'seq', 'er', 'ucd']

export const isPlantUml = (code: string) => /^\s*@startuml\b/.test(code)

/** Lines that only change the looks, which the app's theme decides */
const SKIPPED = /^(@startuml|@enduml|skinparam|title|hide|show|left to right|top to bottom|autonumber|activate|deactivate|destroy|==|\.\.\.|\|\|)/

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

export function fromPlantUml(code: string, type: DiagramType) {
  const lines = statements(code)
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

/** PlantUML for the Mermaid the canvas produced */
export function toPlantUml(mermaid: string, type: DiagramType) {
  const lines = mermaid.split('\n').slice(1)
  const write = { class: classTo, seq: sequenceTo, er: erTo, ucd: useCaseTo }[type as 'class' | 'seq' | 'er' | 'ucd']
  return ['@startuml', ...write(lines), '@enduml'].join('\n')
}
