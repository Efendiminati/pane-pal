import { expect, test } from 'claude-code/testing'

import { act, ACT_TICKS } from './acts'
import { freeColumns, tableColumns } from './chat'
import { crop, type Grid, pack, type Pose } from './cells'
import { creature } from './creature'
import { girl, type Girl } from './girl'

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

test('every pose draws whole, single-width pictures that move', () => {
  for (const pose of POSES) {
    const seen = new Set<string>()
    for (let tick = 0; tick < 4 * (320 + ACT_TICKS); tick++) {
      const grid = creature(pose, tick)
      expect(grid.cells.length).toBe(grid.columns * grid.rows)
      expect(grid.cells.every(c => c.glyph.length === 1)).toBe(true)
      seen.add(pack(grid))
    }
    expect(seen.size > 1).toBe(true)
  }
})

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

test('what she types shows on the last row there is room for', () => {
  const frame: [string, string] = ['@'.repeat(80), 'a'.repeat(80)]
  const poses = Object.fromEntries(POSES.map(p => [p, [frame, frame]])) as Girl['poses']
  const her: Girl = { columns: 20, rows: 4, palette: ['806cb8'], poses }
  const grid = girl(her, 'working', 3, { columns: 12, rows: 3 })
  expect([grid.columns, grid.rows, grid.cells.length]).toEqual([12, 3, 36])
  expect(grid.cells.every(c => c.back === undefined)).toBe(true) // a background would show between the words of the chat
  expect(grid.cells.slice(0, 24).every(c => c.glyph === '@')).toBe(true)
  expect(grid.cells.slice(24).some(c => c.glyph === '@')).toBe(false)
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
