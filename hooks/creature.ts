// Claude's little creature for the terminal, drawn with block characters: every cell is split into
// 2x2 dots and shown as the block that has the same dots filled.
import { act, ACT_TICKS, type Dot } from './acts'
import { type Cell, EMPTY, type Grid, type Pose } from './cells'

const COLUMNS = 26
const ROWS = 4
const STROLL_TICKS = 320
const SKIN = 0xd97757
const DIM = 0x8a8a96
const BLOCKS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█' // by filled dots: 1 top left, 2 top right, 4 bottom left, 8 bottom right

export type Body = {
  x: number // dots from the left
  lift?: number // dots off the ground
  eyes?: 'open' | 'shut' | 'left' | 'right' | 'up'
  arms?: [number, number] // how far each arm is raised, in dots
  legs?: number[] // which of the four legs touch the ground
  low?: boolean // lying flat
}

function dots({ x, lift = 0, eyes = 'open', arms = [0, 0], legs = [0, 1, 2, 3], low = false }: Body): Set<number> {
  const on = new Set<number>()
  const ground = ROWS * 2 - 1 - lift
  const put = (cx: number, up: number, filled = true) => {
    const y = ground - up
    const at = y * COLUMNS * 2 + x + cx
    if (y < 0 || x + cx < 0 || x + cx >= COLUMNS * 2) return
    if (filled) on.add(at)
    else on.delete(at)
  }
  const base = low ? 0 : 1
  for (let up = base; up < base + 4; up++) for (let cx = 2; cx < 15; cx++) put(cx, up)
  const [left, right] = arms
  for (const cx of [0, 1]) put(cx, base + 1 + left)
  for (const cx of [15, 16]) put(cx, base + 1 + right)
  if (!low) for (const leg of legs) put([2, 4, 12, 14][leg]!, 0)
  if (eyes !== 'shut') {
    const shift = eyes === 'left' ? -1 : eyes === 'right' ? 1 : 0
    for (const cx of [4, 12]) put(cx + shift, base + (eyes === 'up' ? 3 : 2), false)
  }
  return on
}

/** One terminal cell for its four dots. A cell has room for two colors, so the two most common win. */
function block(colors: (number | undefined)[]): Cell {
  const filled = colors.filter(c => c !== undefined)
  if (filled.length === 0) return EMPTY
  const count = (color: number) => filled.filter(c => c === color).length
  const [color, back] = [...new Set(filled)].sort((a, b) => count(b) - count(a)) as [number, number?]
  const isTwoTone = back !== undefined && filled.length === 4
  const mask = colors.reduce<number>((sum, c, i) => sum + (c !== undefined && !(isTwoTone && c === back) ? 1 << i : 0), 0)
  return { glyph: BLOCKS[mask]!, color, ...(isTwoTone && { back }) }
}

function draw(body: Body, extras: [column: number, row: number, glyph: string, color: number][] = [], props: Dot[] = []): Grid {
  const on = new Map<number, number>()
  for (const [x, y, color] of props) if (x >= 0 && x < COLUMNS * 2 && y >= 0 && y < ROWS * 2) on.set(y * COLUMNS * 2 + x, color)
  for (const dot of dots(body)) on.set(dot, SKIN)
  const cells: Cell[] = []
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const at = row * 2 * COLUMNS * 2 + column * 2
      cells.push(block([at, at + 1, at + COLUMNS * 2, at + COLUMNS * 2 + 1].map(dot => on.get(dot))))
    }
  }
  for (const [column, row, glyph, color] of extras) {
    const at = row * COLUMNS + column
    if (column >= 0 && column < COLUMNS && row >= 0 && row < ROWS && cells[at] === EMPTY) cells[at] = { glyph, color }
  }
  return { columns: COLUMNS, rows: ROWS, cells }
}

/** The creature at one tick, eight a second. */
export function creature(pose: Pose, tick: number): Grid {
  const blink = tick % 34 < 1
  const home = 8
  const side = home / 2 + 9 // first column right of it
  switch (pose) {
    case 'surprised':
    case 'angry':
    case 'relaxed':
      return creature('speaking', tick) // it has no face for these
    case 'thinking': {
      const look = tick % 32 < 16 ? 'up' : 'right'
      const count = Math.floor(tick / 4) % 4
      return draw({ x: home, eyes: blink ? 'shut' : look }, [0, 1, 2].slice(0, count).map(i => [side + i, 0, '.', DIM]))
    }
    case 'working': {
      const beat = Math.floor(tick / 2) % 2
      const typed = '%/6?_{}=+;<>#'
      const paper = [0, 1, 2, 3, 4, 5].map(i => {
        const step = Math.floor(tick / 2) + i
        return [side + 1 + i, 2, typed[(step * 7) % typed.length]!, i === 5 ? SKIN : DIM] as [number, number, string, number]
      })
      return draw({ x: home, eyes: blink ? 'shut' : 'right', arms: beat ? [0, 1] : [1, 0] }, paper)
    }
    case 'speaking': {
      const beat = Math.floor(tick / 3) % 2
      const wave = ['·', '•', '●'].slice(0, 1 + (Math.floor(tick / 2) % 3))
      return draw({ x: home, lift: beat, arms: [beat, beat], eyes: blink ? 'shut' : 'open' }, wave.map((glyph, i) => [side + i * 2, 1, glyph, SKIN]))
    }
    case 'happy': {
      const lift = [0, 1, 2, 1][Math.floor(tick / 2) % 4]!
      const shine = Math.floor(tick / 3) % 2
      return draw({ x: home, lift, arms: [2, 2] }, [[side + 1, shine, '*', 0xf2c14e], [side + 4, 2 - shine, '+', 0xf2c14e], [1, 1 + shine, '*', 0xf2c14e]])
    }
    case 'sad':
      return draw({ x: home, low: true, eyes: tick % 12 < 3 ? 'shut' : 'open' }, [[side, 1 + (Math.floor(tick / 4) % 3), "'", 0x6fa8dc]])
    case 'sleep': {
      const drift = Math.floor(tick / 6) % 4
      return draw({ x: home, low: true, eyes: 'shut' }, [0, 1, 2].slice(0, drift).map(i => [side + i * 2, 2 - i, i === 2 ? 'Z' : 'z', DIM]))
    }
    default: {
      // Stands and looks around, strolls to the other side and back, then plays one of its scenes.
      const lap = tick % (STROLL_TICKS + ACT_TICKS)
      if (lap >= STROLL_TICKS) {
        const { body, props } = act(Math.floor(tick / (STROLL_TICKS + ACT_TICKS)), lap - STROLL_TICKS)
        return draw(body, [], props)
      }
      const far = 32
      const walking = (lap >= 120 && lap < 168) || lap >= 272
      const part = lap < 120 ? 0 : lap < 168 ? (lap - 120) / 48 : lap < 272 ? 1 : 1 - (lap - 272) / 48
      const looks = (['open', 'open', 'left', 'open', 'right'] as const)[Math.floor(tick / 12) % 5]!
      const step = Math.floor(tick / 2) % 2
      return draw({
        x: Math.round(part * far) + 1,
        eyes: blink ? 'shut' : walking ? (lap < 168 ? 'right' : 'left') : looks,
        legs: walking ? (step ? [0, 2] : [1, 3]) : [0, 1, 2, 3],
      })
    }
  }
}
