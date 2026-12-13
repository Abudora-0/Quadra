export interface MenuItem {
  label: string
  hint?: string
  run: () => void
}

export const menu = $state({ open: null as { x: number; y: number; items: MenuItem[] } | null })

export function showMenu(event: MouseEvent, items: MenuItem[]) {
  event.preventDefault()
  event.stopPropagation()
  menu.open = { x: event.clientX, y: event.clientY, items }
}
