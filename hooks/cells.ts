// A picture made of terminal characters, and how the terminal's Raster wants it packed.
export type Pose = 'idle' | 'thinking' | 'working' | 'speaking' | 'happy' | 'sad' | 'surprised' | 'angry' | 'relaxed' | 'tired' | 'sleep'
export type Cell = { glyph: string; color: number; back?: number }
export type Grid = { columns: number; rows: number; cells: Cell[] }
const OWN = 0x01000000 // the terminal's own color
export const EMPTY: Cell = { glyph: ' ', color: OWN }

export function pack({ cells }: Grid): string {
  const words = new Uint32Array(cells.length * 3)
  cells.forEach((cell, i) => words.set([cell.glyph.codePointAt(0)!, cell.color, cell.back ?? OWN], i * 3))
  return (new Uint8Array(words.buffer) as Uint8Array & { toBase64(): string }).toBase64()
}

/** The top middle part that fits, so a small pane still shows a face. */
export function crop(grid: Grid, columns: number, rows: number): Grid {
  const width = Math.min(columns, grid.columns)
  const height = Math.min(rows, grid.rows)
  const from = Math.floor((grid.columns - width) / 2)
  const cells = Array.from({ length: height }, (_, y) => grid.cells.slice(y * grid.columns + from, y * grid.columns + from + width)).flat()
  return { columns: width, rows: height, cells }
}
