// Her character frames for the terminal, made from the 3D avatar by tools/ascii_girl.py.
import { type Cell, crop, EMPTY, type Grid, type Pose } from './cells'

export type Girl = {
  columns: number
  rows: number
  palette: string[]
  poses: Record<Pose, [glyphs: string, colors: string][]>
}

const INDEX = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/'
const TYPED = '%/6?_{}=+;<>#'

function shade(hex: string, by: number): number {
  const [r, g, b] = [0, 2, 4].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * by)) as [number, number, number]
  return (r << 16) | (g << 8) | b
}

/** Light colors are solid blocks, dark ones keep their character. No backgrounds: those show between the words of the chat. */
function paint(hex: string): { color: number; solid: boolean } {
  const light = [0, 2, 4].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0) > 420
  return { color: shade(hex, light ? 0.86 : 1), solid: light }
}

/** Her at one tick, eight a second, in the room there is. Frames play forward and back, so the loop has no jump. */
export function girl({ columns, rows, palette, poses }: Girl, pose: Pose, tick: number, room: { columns: number; rows: number }): Grid {
  const frames = poses[pose]
  const step = tick % (frames.length * 2 - 2)
  const [glyphs, colors] = frames[step < frames.length ? step : frames.length * 2 - 2 - step]!
  const paints = palette.map(paint)
  const draw = (glyph: string, i: number): Cell => {
    if (glyph === ' ') return EMPTY
    const { color, solid } = paints[INDEX.indexOf(colors[i]!)]!
    return { glyph: solid ? '█' : glyph, color }
  }
  const grid = crop({ columns, rows, cells: [...glyphs].map(draw) }, room.columns, room.rows)
  if (pose === 'working') {
    // What she types runs along the bottom.
    for (let x = 0; x < grid.columns; x++) {
      const at = Math.floor(tick / 2) + x
      grid.cells[(grid.rows - 1) * grid.columns + x] = { glyph: at % 9 === 0 ? ' ' : TYPED[(at * 7) % TYPED.length]!, color: 0x9be28c }
    }
  }
  return grid
}
