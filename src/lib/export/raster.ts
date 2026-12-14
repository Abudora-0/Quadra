/** Turning our own SVG pictures into pixels. */

export interface Picture {
  text: string
  width: number
  height: number
}

const SCALE = 2

/** A font carried inside the SVG, so it looks the same wherever it is opened */
export const fontFace = (family: string, weight: number, url: string) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(${url})}`

/** `largest` is the longest side the canvas may have, big pictures are scaled down to it */
export async function rasterise(svg: Picture, largest: number) {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.text)}`
  await image.decode()
  const scale = Math.min(SCALE, largest / Math.max(svg.width, svg.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(svg.width * scale)
  canvas.height = Math.round(svg.height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Gives back the memory of a big canvas now, without waiting for the garbage collector */
export const release = (canvas: HTMLCanvasElement) => (canvas.width = canvas.height = 0)

export async function png(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  release(canvas)
  if (!blob) throw new Error('The picture is too large to make')
  return new Uint8Array(await blob.arrayBuffer())
}
