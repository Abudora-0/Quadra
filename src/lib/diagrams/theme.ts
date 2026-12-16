/** Canvas colours: matte black on screen, a paper version for printing. */
export const dark = {
  page: '#1C1C1C',
  box: '#262626',
  border: '#5A5A5A',
  title: '#F5B93A',
  text: '#ECECEC',
  soft: '#CCCCCC',
  edge: '#9A9A9A',
  pk: '#F5B93A',
  fk: '#60CDFF',
}

export const light: typeof dark = {
  page: '#FFFFFF',
  box: '#FFFFFF',
  border: '#8A8F98',
  title: '#1F2023',
  text: '#1F2023',
  soft: '#4B4F55',
  edge: '#5F6368',
  pk: '#9A6700',
  fk: '#1565C0',
}

/** The light window on screen: the paper colours with a darker accent */
export const lightScreen: typeof dark = { ...light, title: '#B26B00', pk: '#9A6700' }

/** What the drawing uses on screen, chosen by the frame's address (canvas.html?theme=light) */
export const screen = new URLSearchParams(location.search).get('theme') === 'light' ? lightScreen : dark
