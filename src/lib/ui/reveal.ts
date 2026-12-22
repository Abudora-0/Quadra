/** Scroll the open file's tab or row into view when it is chosen from somewhere else. */
export const reveal = (current: boolean) => (element: HTMLElement) => {
  if (current) element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
