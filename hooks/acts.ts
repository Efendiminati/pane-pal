// What the creature gets up to between strolls: little scenes drawn from scratch for pane-pal.
// Every scene starts and ends with it standing where a stroll begins, and nothing else on screen.
import type { Body } from './creature'

export type Dot = [x: number, y: number, color: number] // dots from the left and from the top
type Scene = { body: Body; props: Dot[] }

export const ACT_TICKS = 176
const START = 1
const SPOT = 9 // where it stands while busy, just left of the prop
const PROP = 26 // even, so the prop's dots line up with the terminal's cells
const LEAVE = 148 // the prop goes, then it walks back

const COLORS: Record<string, number> = {
  s: 0xeef4fb, d: 0xb4cbe4, h: 0x6b6b72, c: 0x2b2b30, o: 0xe8923a, // snow, its shade, hat, coal, carrot
  p: 0xa8663c, r: 0x7d4a2b, g: 0x6cab5a, f: 0xe86f9a, y: 0xf2c14e, // pot, its rim, stem, petals, middle
  b: 0x5fa8e6, // water, ball
  w: 0x8fb7f0, v: 0x5b7fd0, // wings
}
const SNOWMAN = [
  '....hhhh....',
  '..hhhhhhhh..',
  '..sssssssd..',
  'oosscsscsd..',
  '..sssssssd..',
  '.sssscsssdd.',
  'sssssssssddd',
  'sssscssssddd',
]
const FLOWER = [
  '..ff..',
  'ffyyff',
  '..ff..',
  '..gg..',
  'gggg..',
  '..gggg',
  'rrrrrr',
  'pppppp',
]

function paint(rows: string[], x: number, y: number): Dot[] {
  return rows.flatMap((row, j) => [...row].flatMap((key, i) => (key === '.' ? [] : [[x + i, y + j, COLORS[key]!] as Dot])))
}

/** Walking from one spot to another, part way through. */
function walk(from: number, to: number, part: number, t: number): Body {
  return { x: Math.round(from + (to - from) * part), eyes: to > from ? 'right' : 'left', legs: Math.floor(t / 2) % 2 ? [0, 2] : [1, 3] }
}

/** Walks up to the spot at the start and back at the end; null while it is busy there. */
function onTheWay(t: number, arrive: number): Body | null {
  if (t < arrive) return walk(START, SPOT, t / arrive, t)
  if (t >= LEAVE + 12) return walk(SPOT, START, (t - LEAVE - 12) / (ACT_TICKS - LEAVE - 13), t)
  return null
}

function snowman(t: number): Scene {
  const way = onTheWay(t, 40)
  const beat = Math.floor(t / 3) % 2
  if (t < 40) {
    // Rolls a ball of snow along, bigger with every step.
    const size = 1 + Math.floor(t / 14)
    const row = `${'s'.repeat(size * 4 - 1)}d`
    return { body: way!, props: paint(Array<string>(size).fill(row), way!.x + 17, 8 - size) }
  }
  const melted = Math.max(0, Math.floor((t - LEAVE) / 3))
  const rows = SNOWMAN.map((row, i) => {
    if (i < 2) return t < 88 ? '' : row
    if (i < 4) return t < 60 ? '' : t < 74 ? row.replace('oo', '..').replaceAll('c', 's') : row
    return row
  })
  const props = paint(rows, PROP, melted).filter(([, y]) => y < 8)
  if (t >= 88 && t < LEAVE) {
    for (const [x, late] of [[2, 0], [6, 5], [41, 2], [47, 7]] as const) props.push([x, Math.floor(t / 3 + late) % 8, COLORS.d!])
  }
  if (way) return { body: way, props }
  if (t < 60) return { body: { x: SPOT, eyes: 'right', arms: beat ? [0, 1] : [1, 0] }, props } // pats it round
  if (t < 96) return { body: { x: SPOT, eyes: 'right', arms: [0, 2], lift: t % 14 < 4 ? 1 : 0 }, props } // reaches up
  if (t < 120) return { body: { x: SPOT, arms: [2, 2], lift: beat }, props }
  return { body: { x: SPOT, eyes: t % 34 < 2 ? 'shut' : 'right' }, props }
}

function flower(t: number): Scene {
  const way = onTheWay(t, 24)
  const height = t < 24 ? 0 : t < 50 ? 2 : t < 66 ? 3 : t < 82 ? 5 : 8
  const sunk = Math.max(0, 2 - Math.floor((t - 24) / 3), Math.floor((t - LEAVE) / 3)) // comes out of the ground, goes back in
  const props = height === 0 ? [] : paint(FLOWER.slice(8 - height), PROP + 6, 8 - height + sunk).filter(([, y]) => y < 8)
  const isWatering = t >= 32 && t < 66
  if (isWatering) {
    props.push(...paint(['hhhh..', 'hhhhhh'], PROP, 2))
    for (const i of [0, 1]) props.push([PROP + 7 + i * 2, 4 + ((Math.floor(t / 2) + i) % (4 - height)), COLORS.b!])
  }
  if (way) return { body: way, props }
  if (isWatering) return { body: { x: SPOT, eyes: 'right', arms: [0, 2] }, props }
  if (t >= 82 && t < 106) return { body: { x: SPOT, arms: [2, 2], lift: Math.floor(t / 3) % 2 }, props }
  return { body: { x: SPOT, eyes: t % 34 < 2 ? 'shut' : 'right' }, props }
}

function ball(t: number): Scene {
  const way = onTheWay(t, 24)
  const swing = (t % 12) / 12
  const up = t >= LEAVE ? 0 : Math.round(20 * swing * (1 - swing)) // thrown and caught every 12 ticks
  const x = t < 24 ? -4 : PROP + (t >= LEAVE ? (t - LEAVE) * 2 : 0) // rolls off at the end
  const props = t < 24 ? [] : paint(['bbbb', 'bbbb'], x, (t >= LEAVE ? 6 : 5) - up)
  if (way) return { body: way, props }
  return { body: { x: SPOT, eyes: up > 3 ? 'up' : 'right', arms: up < 2 && t < LEAVE ? [0, 1] : [0, 0] }, props }
}

function butterfly(t: number): Scene {
  // Flies in from the right, circles, rests on the creature's head, and leaves the way it came.
  const isResting = t >= 72 && t < 124
  const part = t < 72 ? t / 72 : t < 124 ? 1 : 1 - (t - 124) / 44
  const x = Math.round(50 - part * 44)
  const y = isResting ? 1 : x < 20 ? 0 : Math.max(0, Math.min(4, Math.round(1 + (1 - part) * 2 + 1.5 * Math.sin(t / 4) * (1 - part))))
  const isOpen = Math.floor(t / (isResting ? 8 : 2)) % 2 === 0
  const props = t < 168 ? paint(isOpen ? ['ww..ww', 'wwvvww'] : ['..ww..', '..vv..'], x, y) : []
  const eyes = isResting ? (t % 34 < 2 ? 'shut' : 'up') : part > 0.75 ? 'up' : t < 168 ? 'right' : 'open'
  return { body: { x: START, eyes }, props }
}

const ACTS = [snowman, butterfly, flower, ball]

/** One tick of the given scene; the scenes take turns. */
export function act(turn: number, t: number): Scene {
  return ACTS[turn % ACTS.length]!(t)
}
