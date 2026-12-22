/**
 * Collects output and adds it in one go. A program can print faster than the
 * window can draw, and drawing every piece on its own would freeze it.
 */
export function gather<Kind>(add: (kind: Kind, text: string) => void) {
  let waiting: [Kind, string][] = []
  let timer: ReturnType<typeof setTimeout> | undefined

  function flush() {
    clearTimeout(timer)
    timer = undefined
    const pieces = waiting
    waiting = []
    for (const [kind, text] of pieces) add(kind, text)
  }

  function push(kind: Kind, text: string) {
    waiting.push([kind, text])
    timer ??= setTimeout(flush, 16)
  }

  return { push, flush }
}
