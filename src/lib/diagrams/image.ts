/** Export: a fresh copy of the drawing painted for screen or paper, as SVG, PNG or PDF. */
import regular from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-400-normal.woff2?inline'
import bold from '@fontsource/familjen-grotesk/files/familjen-grotesk-latin-700-normal.woff2?inline'
import { pdf } from '../export/pdf'
import { fontFace, png, rasterise } from '../export/raster'
import { paint } from './boxes'
import { swatches, type ExportFormat } from './catalog'
import { styleOf } from './cells'
import { applyTheme } from './setup'
import { dark, light, screen } from './theme'

const MARGIN = 24
const LARGEST = 8000

const fontFaces = fontFace('Familjen Grotesk', 400, regular) + fontFace('Familjen Grotesk', 700, bold)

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
    paint.theme = screen
    copy.destroy()
    holder.remove()
  }
}

export async function exportImage(model: any, format: ExportFormat, forPaper: boolean): Promise<Uint8Array> {
  const svg = toSvg(model, forPaper)
  if (format === 'svg') return new TextEncoder().encode(svg.text)
  const canvas = await rasterise(svg, LARGEST)
  // Screen pixels are 1/96 inch, PDF points 1/72
  if (format === 'pdf') return pdf([{ canvas: () => canvas, width: svg.width * 0.75, height: svg.height * 0.75 }])
  return png(canvas)
}
