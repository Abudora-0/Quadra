export interface MenuItem {
  label: string
  hint?: string
  run: () => void
}

export const menu = $state({ open: null as { x: number; y: number; items: MenuItem[] } | null })

export function showMenu(event: MouseEvent, items: MenuItem[]) {
  event.preventDefault()
  event.stopPropagation()
  let { clientX: x, clientY: y } = event
  // A button pressed with the keyboard has no pointer position
  if (!x && !y && event.currentTarget instanceof HTMLElement) {
    const box = event.currentTarget.getBoundingClientRect()
    ;[x, y] = [box.left, box.bottom + 6]
  }
  menu.open = { x, y, items }
}
