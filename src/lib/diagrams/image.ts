/** Export: a fresh copy of the drawing painted for screen or paper, as SVG, PNG or PDF. */
import regular from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-400-normal.woff2?inline'
import bold from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-700-normal.woff2?inline'
import { paint } from './boxes'
import { swatches, type ExportFormat } from './catalog'
import { styleOf } from './cells'
import { pdf } from './pdf'
import { applyTheme } from './setup'
import { dark, light } from './theme'

const MARGIN = 24
const SCALE = 2
const LARGEST = 8000

/** The fonts go inside the file, so it looks the same wherever it is opened */
const fontFaces = [
  [400, regular],
  [700, bold],
]
  .map(([weight, url]) => `@font-face{font-family:'Familjen Grotesk';font-weight:${weight};src:url(${url})}`)
  .join('')

function toSvg(model: any, forPaper: boolean) {
  const theme = forPaper ? light : dark
  const holder = document.createElement('div')
  holder.style.cssText = 'position:absolute;left:-20000px;top:0;width:10px;height:10px;overflow:hidden'
  document.body.append(holder)
  paint.theme = theme
  const copy = new Graph(holder)
  try {
    applyTheme(copy, theme)
    const node = new mxCodec().encode(model)
    new mxCodec(node.ownerDocument).decode(node, copy.getModel())
    if (forPaper) {
      // Screen swatches are too pale on white
      for (const cell of Object.values<any>(copy.getModel().cells)) {
        const swatch = swatches.find((item) => item.color === styleOf(cell).strokeColor)
        if (swatch) copy.setCellStyles('strokeColor', swatch.print, [cell])
      }
    }
    copy.view.validate()
    if (!copy.getGraphBounds().width) throw new Error('There is nothing to export yet')

    const svg: SVGSVGElement = copy.getSvg(theme.page, 1, MARGIN)
    const style = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = fontFaces
    svg.prepend(style)
    // Word, Inkscape and older browsers do not know light-dark(), so keep the colour we chose
    const text = new XMLSerializer()
      .serializeToString(svg)
      .replace(/light-dark\(((?:[^(),]|\([^()]*\))+),(?:[^()]|\([^()]*\))+\)/g, '$1')
    return {
      text,
      width: parseFloat(svg.getAttribute('width')!),
      height: parseFloat(svg.getAttribute('height')!),
    }
  } finally {
    paint.theme = dark
    copy.destroy()
    holder.remove()
  }
}

async function rasterise(svg: { text: string; width: number; height: number }) {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.text)}`
  await image.decode()
  const scale = Math.min(SCALE, LARGEST / Math.max(svg.width, svg.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(svg.width * scale)
  canvas.height = Math.round(svg.height * scale)
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function exportImage(model: any, format: ExportFormat, forPaper: boolean): Promise<Uint8Array> {
  const svg = toSvg(model, forPaper)
  if (format === 'svg') return new TextEncoder().encode(svg.text)
  const canvas = await rasterise(svg)
  if (format === 'pdf') return pdf(canvas, svg.width, svg.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The picture is too large to make')
  return new Uint8Array(await blob.arrayBuffer())
}
