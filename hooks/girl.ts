// Plays her character frames in the terminal. They are made from the 3D avatar by tools/make-frames.mjs.
// terminal/girl.py and terminal/companion.mjs in hermes-avatar are ports of this player.
import { type Cell, crop, EMPTY, type Grid, type Pose } from './cells'

type Size = { columns: number; rows: number; lines: string[]; clips: Record<string, number[][]> }
export type Girl = { palette: string[]; sizes: { large: Size; small: Size } }

/** Which of her two sizes fits. */
export function sizeFor(room: { columns: number; rows: number }): 'large' | 'small' {
  return room.columns >= 46 && room.rows >= 24 ? 'large' : 'small'
}

export const GESTURES = ['wave', 'nod', 'shake', 'bow', 'cheer', 'headpat'] as const
const FIDGETS = ['glance', 'glance2', 'tilt', 'tilt2', 'shift', 'shift2', 'stretch', 'hands', 'look_around', 'look_around2']
const TIRED = ['yawn', 'doze']
const INDEX = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/'
const TYPED = '%/6?_{}=+;<>#'
const PER_SECOND = 8

function shade(hex: string, by: number): number {
  const [r, g, b] = [0, 2, 4].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * by)) as [number, number, number]
  return (r << 16) | (g << 8) | b
}

/** Light colors are solid blocks, dark ones keep their character. No backgrounds: those show between the words of the chat. */
function paint(hex: string): { color: number; solid: boolean } {
  const light = [0, 2, 4].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0) > 420
  return { color: shade(hex, light ? 0.86 : 1), solid: light }
}

/**
 * Her, one step at a time, eight a second. A pose loops until another is wanted; short clips lead from
 * one pose to the next, and when nothing goes on she glances around, stretches or checks her nails.
 */
export function player({ palette, sizes }: Girl, random: () => number = Math.random) {
  const paints = palette.map(paint)
  const clips = sizes.large.clips
  let pose: Pose = 'idle'
  let once: string[] = [] // the clips to play before the pose goes on
  let at = 0
  let tick = 0
  let wait = 0
  const rest = () => (wait = Math.round((7 + random() * 8) * PER_SECOND))
  rest()

  const begin = (names: string[]) => {
    once = names.filter(name => clips[name])
    at = 0
  }
  const now = (): { clip: string; frame: number } => {
    if (once[0]) return { clip: once[0], frame: at }
    // Forward and back, so the loop has no jump
    const count = clips[pose]!.length
    const step = at % (count * 2 - 2)
    return { clip: pose, frame: step < count ? step : count * 2 - 2 - step }
  }

  return {
    /** Moves her on by one step, toward the pose she should have. */
    step(wanted: Pose): void {
      tick++
      const next = clips[wanted] ? wanted : 'idle'
      if (next !== pose) {
        const straight = `${pose}>${next}`
        begin(clips[straight] ? [straight] : [`${pose}>idle`, `idle>${next}`])
        pose = next
        rest()
        return
      }
      at++
      if (once[0]) {
        if (at >= clips[once[0]]!.length) begin(once.slice(1))
        return
      }
      if ((pose !== 'idle' && pose !== 'tired') || --wait > 0) return
      const moves = pose === 'idle' ? FIDGETS : TIRED
      begin([moves[Math.floor(random() * moves.length)]!])
      rest()
    },
    /** Plays one move now. */
    play(name: string): void {
      begin([name])
    },
    /** The picture of this step, in the room there is. */
    picture(size: 'large' | 'small', room: { columns: number; rows: number }): Grid {
      const { columns, rows, lines, clips: mine } = sizes[size]
      const { clip, frame } = now()
      const cells = mine[clip]![frame]!.flatMap(line => {
        const [glyphs, colors] = lines[line]!.split('\t') as [string, string]
        return Array.from({ length: columns }, (_, x): Cell => {
          const glyph = glyphs[x] ?? ' '
          if (glyph === ' ') return EMPTY
          const { color, solid } = paints[INDEX.indexOf(colors[x]!)]!
          return { glyph: solid ? '█' : glyph, color }
        })
      })
      const grid = crop({ columns, rows, cells }, room.columns, room.rows)
      if (clip === 'working') {
        // What she types runs along the bottom.
        for (let x = 0; x < grid.columns; x++) {
          const typed = Math.floor(tick / 2) + x
          grid.cells[(grid.rows - 1) * grid.columns + x] = { glyph: typed % 9 === 0 ? ' ' : TYPED[(typed * 7) % TYPED.length]!, color: 0x9be28c }
        }
      }
      return grid
    },
  }
}
export type Player = ReturnType<typeof player>
