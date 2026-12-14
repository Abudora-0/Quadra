/** A PDF with one picture filling each page. */
import { release } from './raster'

async function deflate(data: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export interface Page {
  canvas: () => HTMLCanvasElement | Promise<HTMLCanvasElement>
  /** Page size in PDF points, 1/72 inch */
  width: number
  height: number
}

async function pixels(canvas: HTMLCanvasElement) {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  // PDF wants red, green, blue without the alpha byte
  const rgb = new Uint8Array((data.length / 4) * 3)
  for (let from = 0, to = 0; from < data.length; from += 4) {
    rgb[to++] = data[from]
    rgb[to++] = data[from + 1]
    rgb[to++] = data[from + 2]
  }
  return deflate(rgb)
}

export async function pdf(pages: Page[]) {
  const encoder = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const offsets: number[] = []
  let length = 0
  const push = (part: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  const object = (body: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets.push(length)
    push(`${offsets.length} 0 obj\n${body}\n`)
    if (stream) {
      push('stream\n')
      push(stream)
      push('\nendstream\n')
    }
    push('endobj\n')
  }

  push('%PDF-1.5\n%âãÏÓ\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  // Each page is three objects in a row, the first of them number 3
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')
  object(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`)

  for (const page of pages) {
    const canvas = await page.canvas()
    const { width: across, height: down } = canvas
    const { width, height } = page
    const w = width.toFixed(2)
    const h = height.toFixed(2)
    const next = offsets.length + 2
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im Do Q`
    const image = await pixels(canvas)
    release(canvas)
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im ${next + 1} 0 R >> >> /Contents ${next} 0 R >>`,
    )
    object(`<< /Length ${draw.length} >>`, encoder.encode(draw))
    object(
      `<< /Type /XObject /Subtype /Image /Width ${across} /Height ${down} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.length} >>`,
      image,
    )
  }

  const start = length
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`)
  for (const offset of offsets) push(`${String(offset).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)

  return new Uint8Array(await new Blob(parts).arrayBuffer())
}
