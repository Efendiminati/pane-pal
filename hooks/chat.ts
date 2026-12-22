// How the chat makes room for her when it stays beside her.
const LEAST = 60 // columns the chat keeps: in a narrower terminal it runs through her

/** The columns to leave free at the right for someone this wide, or 0 where the chat has none to spare. */
export function freeColumns(columns: number, hers: number): number {
  return columns - hers - 1 >= LEAST ? hers + 1 : 0
}

/** How wide a reply's widest markdown table draws with nothing wrapped, 0 without one. Tables are cut, not wrapped, in a narrowed row. */
export function tableColumns(text: string): number {
  let widest = 0
  let cells: number[] = []
  for (const line of [...text.split('\n'), '']) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      line.trim().slice(1, -1).split('|').forEach((cell, i) => (cells[i] = Math.max(cells[i] ?? 0, /^\s*:?-+:?\s*$/.test(cell) ? 3 : cell.trim().length)))
      widest = Math.max(widest, cells.reduce((sum, width) => sum + width + 3, 1))
    } else cells = []
  }
  return widest
}
