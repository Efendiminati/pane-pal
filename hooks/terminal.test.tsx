import { expect, test } from 'claude-code/testing'

import { act, ACT_TICKS } from './acts'
import { freeColumns, tableColumns } from './chat'
import { crop, type Grid, pack, type Pose } from './cells'
import { creature } from './creature'
import { type Girl, player, type Player, sizeFor } from './girl'

const POSES: Pose[] = ['idle', 'thinking', 'working', 'speaking', 'happy', 'sad', 'sleep']

test('standing still the creature has the shape of the one Claude Code draws', () => {
  // The same dots read off the logo: body 13 wide, arms sticking out by 2, one-dot eyes, two pairs of legs.
  const { columns, cells } = creature('idle', 5)
  const filled = (x: number, y: number) => {
    const mask = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'.indexOf(cells[(y >> 1) * columns + (x >> 1)]!.glyph)
    return mask > 0 && (mask & (1 << ((y & 1) * 2 + (x & 1)))) !== 0
  }
  const picture = [3, 4, 5, 6, 7].map(y => Array.from({ length: 17 }, (_, x) => (filled(x + 1, y) ? '#' : '.')).join(''))
  expect(picture).toEqual([
    '..#############..',
    '..##.#######.##..',
    '#################',
    '..#############..',
    '..#.#.......#.#..',
  ])
})

for (const pose of POSES) {
  test(`${pose} draws whole, single-width pictures that move`, () => {
    const seen = new Set<string>()
    for (let tick = 0; tick < 4 * (320 + ACT_TICKS); tick++) {
      const grid = creature(pose, tick)
      expect(grid.cells.length).toBe(grid.columns * grid.rows)
      expect(grid.cells.every(c => c.glyph.length === 1)).toBe(true)
      seen.add(pack(grid))
    }
    expect(seen.size > 1).toBe(true)
  })
}

test('every scene begins and ends where a stroll does, with nothing left behind', () => {
  for (let turn = 0; turn < 4; turn++) {
    const seen = new Set<string>()
    for (let t = 0; t < ACT_TICKS; t++) seen.add(JSON.stringify(act(turn, t)))
    expect(seen.size > 20).toBe(true)
    expect(act(turn, 0).body.x).toBe(1)
    const last = act(turn, ACT_TICKS - 1)
    expect(last.body.x).toBe(1)
    expect(last.props.filter(([x, y]) => x < 52 && y < 8)).toEqual([])
  }
})

test('left idle the creature builds a snowman, in more than its own color', () => {
  const colors = new Set(creature('idle', 320 + 120).cells.flatMap(c => [c.color, c.back]))
  expect([0xd97757, 0xeef4fb, 0xe8923a, 0x6b6b72].every(c => colors.has(c))).toBe(true)
})

test('a small seat keeps the top middle', () => {
  const grid = creature('idle', 0)
  const small = crop(grid, 10, 2)
  expect([small.columns, small.rows, small.cells.length]).toEqual([10, 2, 20])
  expect(small.cells[0]).toEqual(grid.cells[8])
})

// One row of glyphs a frame: the clip's own letter, so a picture tells which clip it came from.
function pretend(): Girl {
  const names: Record<string, [string, number]> = {
    idle: ['i', 3], working: ['w', 3], happy: ['h', 3], sleep: ['z', 3], tired: ['t', 3],
    'idle>working': ['1', 2], 'working>idle': ['2', 2], 'idle>happy': ['3', 2], 'happy>idle': ['4', 2],
    wave: ['v', 4], glance: ['g', 2], yawn: ['y', 2],
  }
  const lines = Object.values(names).map(([letter]) => `${letter.repeat(20)}\t${'a'.repeat(20)}`)
  const clips = Object.fromEntries(Object.entries(names).map(([name, [, count]], i) => [name, Array.from({ length: count }, () => [i, i, i, i])]))
  const size = { columns: 20, rows: 4, lines, clips }
  return { palette: ['806cb8'], sizes: { large: size, small: size } }
}
const ROOM = { columns: 12, rows: 3 }
const plays = (her: Player, pose: Pose, steps: number) => Array.from({ length: steps }, () => {
  her.step(pose)
  return her.picture('large', ROOM).cells[0]!.glyph
}).join('')

test('what she types shows on the last row there is room for', () => {
  const her = player(pretend())
  plays(her, 'working', 5)
  const grid = her.picture('large', ROOM)
  expect([grid.columns, grid.rows, grid.cells.length]).toEqual([12, 3, 36])
  expect(grid.cells.every(c => c.back === undefined)).toBe(true) // a background would show between the words of the chat
  expect(grid.cells.slice(0, 24).every(c => c.glyph === 'w')).toBe(true)
  expect(grid.cells.slice(24).some(c => c.glyph === 'w')).toBe(false)
})

test('she goes from pose to pose through the clips between them', () => {
  const her = player(pretend())
  expect(plays(her, 'idle', 3)).toBe('iii')
  expect(plays(her, 'working', 4)).toBe('11ww')
  expect(plays(her, 'happy', 6)).toBe('2233hh') // no straight way, so by standing still
  expect(plays(her, 'surprised', 4)).toBe('44ii') // a pose without frames is standing still
})

test('a move plays once, and left alone she finds something to do', () => {
  const her = player(pretend(), () => 0)
  her.play('wave')
  expect(plays(her, 'idle', 5)).toBe('vvvii')
  expect(plays(her, 'idle', 60)).toContain('iggi')
  expect(plays(her, 'tired', 70)).toContain('tyyt')
  expect(plays(her, 'working', 200)).toMatch(/^2?1*w+$/) // busy hands stay busy
})

test('the smaller size stands in where the larger does not fit', () => {
  expect(sizeFor({ columns: 47, rows: 40 })).toBe('large')
  expect(sizeFor({ columns: 30, rows: 40 })).toBe('small')
  expect(sizeFor({ columns: 200, rows: 17 })).toBe('small')
})

test('the chat makes room for her only where there is enough', () => {
  expect(freeColumns(150, 46)).toBe(47)
  expect(freeColumns(107, 46)).toBe(47)
  expect(freeColumns(106, 46)).toBe(0)
})

test('the width of a table is read from its longest cells', () => {
  expect(tableColumns('no table | here')).toBe(0)
  expect(tableColumns('| a | bb |\n|---|:---|\n| long one | b |\n\ntext')).toBe(18)
})
