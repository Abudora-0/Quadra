/** Reading the <<<<<<< ======= >>>>>>> marks Git leaves in a file where two changes clash. */

export type Choice = 'ours' | 'theirs' | 'both'

export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'conflict'; ours: string; theirs: string; oursLabel: string; theirsLabel: string; choice: Choice | null }

export function parseConflicts(text: string): Part[] {
  const parts: Part[] = []
  let plain = ''
  let open: Extract<Part, { kind: 'conflict' }> | null = null
  let side: 'ours' | 'base' | 'theirs' = 'ours'

  for (const line of text.split(/(?<=\n)/)) {
    const mark = line.replace(/\r?\n$/, '')
    if (!open && mark.startsWith('<<<<<<< ')) {
      if (plain) parts.push({ kind: 'text', text: plain })
      plain = ''
      open = { kind: 'conflict', ours: '', theirs: '', oursLabel: mark.slice(8), theirsLabel: '', choice: null }
      side = 'ours'
    } else if (open && mark.startsWith('||||||| ')) side = 'base'
    else if (open && mark === '=======') side = 'theirs'
    else if (open && mark.startsWith('>>>>>>> ')) {
      open.theirsLabel = mark.slice(8)
      parts.push(open)
      open = null
    } else if (open) {
      // The common ancestor, which diff3 style adds, is not needed to choose
      if (side !== 'base') open[side] += line
    } else plain += line
  }
  // A file cut off in the middle of a clash keeps what it had as plain text
  if (open) plain += `<<<<<<< ${open.oursLabel}\n${open.ours}${side === 'theirs' ? `=======\n${open.theirs}` : ''}`
  if (plain) parts.push({ kind: 'text', text: plain })
  return parts
}

export const conflictsIn = (parts: Part[]) => parts.filter((part): part is Extract<Part, { kind: 'conflict' }> => part.kind === 'conflict')

/** The file with every clash settled the way it was chosen */
export function settle(parts: Part[]) {
  return parts
    .map((part) => {
      if (part.kind === 'text') return part.text
      if (part.choice === 'ours') return part.ours
      if (part.choice === 'theirs') return part.theirs
      return part.ours + part.theirs
    })
    .join('')
}
