/** Which finder is open: files by name (Ctrl+P) or text in every file (Ctrl+Shift+F). */
export const finder = $state({ mode: null as null | 'files' | 'search' })

export const openFinder = (mode: 'files' | 'search') => (finder.mode = mode)

/**
 * A score for how well `query` matches `path`, or null when it does not. The letters must
 * appear in order. Matches in the file name, at word starts and next to each other score more.
 */
export function fuzzy(query: string, path: string): number | null {
  const text = path.toLowerCase()
  const wanted = query.toLowerCase().replace(/\s+/g, '')
  if (!wanted) return 0
  const nameAt = text.lastIndexOf('/') + 1
  let score = 0
  let from = 0
  let previous = -2
  for (const letter of wanted) {
    const at = text.indexOf(letter, from)
    if (at < 0) return null
    score += 1
    if (at === previous + 1) score += 3
    if (at === 0 || '/._- '.includes(text[at - 1])) score += 2
    if (at >= nameAt) score += 2
    previous = at
    from = at + 1
  }
  // Shorter paths first among equals
  return score * 100 - path.length
}
