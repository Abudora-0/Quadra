/** The Quadra mark: four tiles, one for each tool. The app and the icon script both draw it from here. */
type Point = [number, number]

export interface Tile {
  colour: string
  /** Glyph strokes, inside a SIDE by SIDE tile */
  lines: Point[][]
  /** Solid boxes as x, y, width, height */
  boxes?: [number, number, number, number][]
}

export const SIDE = 13
export const GAP = 2
export const RADIUS = 3.6
export const STROKE = 1.2

const arc = (cx: number, cy: number, rx: number, ry: number, turn = 1): Point[] =>
  Array.from({ length: 33 }, (_, i) => {
    const angle = (i / 32) * turn * 2 * Math.PI
    return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]
  })

/** In reading order: Code, Data, Diagrams, Live preview */
export const tiles: Tile[] = [
  {
    colour: '#2F7DF6',
    lines: [
      [[4.4, 3.9], [2.4, 6.5], [4.4, 9.1]],
      [[8.6, 3.9], [10.6, 6.5], [8.6, 9.1]],
      [[7.4, 3.2], [5.6, 9.8]],
    ],
  },
  {
    colour: '#8B5CF6',
    lines: [
      arc(6.5, 3.8, 3.5, 1.4),
      [[3, 3.8], [3, 9.2]],
      [[10, 3.8], [10, 9.2]],
      arc(6.5, 6.5, 3.5, 1.4, 0.5),
      arc(6.5, 9.2, 3.5, 1.4, 0.5),
    ],
  },
  {
    colour: '#D08700',
    lines: [
      [[6.5, 5], [6.5, 6.6]],
      [[3.9, 8], [3.9, 6.6], [9.1, 6.6], [9.1, 8]],
    ],
    boxes: [
      [4.5, 2.4, 4, 2.8],
      [2.1, 8, 3.6, 2.8],
      [7.3, 8, 3.6, 2.8],
    ],
  },
  {
    colour: '#E8622C',
    lines: [arc(6.5, 6.5, 4, 4), arc(6.5, 6.5, 1.8, 4), [[2.5, 6.5], [10.5, 6.5]]],
  },
]
