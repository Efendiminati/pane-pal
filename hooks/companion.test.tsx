import { expect, test } from 'claude-code/testing'

declare const setTimeout: (run: (value?: unknown) => void, ms: number) => unknown

test('the state file follows the session', async ($, on) => {
  const writes: string[] = []
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
  on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(writes.some(w => w.includes('"state":"idle"'))).toBe(true)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect(writes.some(w => w.includes('"state":"working"'))).toBe(true)
  expect(writes.at(-1)).toContain('"state":"thinking"')
})

test('a finished reply is handed over to be read aloud, and a new turn hushes it', async ($, on) => {
  const writes: string[] = []
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
  on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const turn = { answer: 'All done.', durationMs: 5, isAborted: false, turnId: 't1' }
  await $.turn.complete({ ...turn, reason: 'answer', agentId: 'sub' })
  expect(writes.some(w => w.includes('All done.'))).toBe(false)
  await $.turn.complete({ ...turn, reason: 'answer' })
  const said = JSON.parse(writes.at(-1)!)
  expect(said.state).toBe('speaking')
  expect(said.say.text).toBe('All done.')
  await $.turn.start({ text: 'next', turnId: 't2' })
  const next = JSON.parse(writes.at(-1)!)
  expect(next.say).toBe(null)
  expect(next.hush >= said.say.ts).toBe(true)
})

const LONG = `Fixed the login bug. ${'It took a while to find. '.repeat(20)}`

for (const [name, saved, asks] of [
  ['a long reply is retold by Claude while the window is open', { open: true }, 1],
  ['nobody is asked when the window is closed', { open: false }, 0],
  ['nobody is asked when only the first sentences are read', { open: true, reading: 'first' }, 0],
  ['nobody is asked when reading aloud is off', { open: true, speak: false }, 0],
] as const) {
  test(name, async ($, on) => {
    const writes: string[] = []
    let asked = 0
    on('command.register', () => ({ value: { command: 'companion' } }))
    on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
    on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
    on('fs.read', () => ({ value: JSON.stringify(saved) }))
    on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
    on('clock.every', () => ({ value: undefined }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('turn.complete', (_, e) => ({ text: e.answer }))
    on('model.complete', () => {
      asked++
      return { value: { isAnswered: true, text: '{"speech":"The login works again.","emotion":"happy"}', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
    })

    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const turn = { durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' as const }
    await $.turn.complete({ ...turn, answer: LONG })
    for (let i = 0; i < 50 && !writes.at(-1)!.includes('Fixed'); i++) await new Promise(r => setTimeout(r, 10))
    const said = JSON.parse(writes.at(-1)!)
    expect(asked).toBe(asks)
    expect(said.state).toBe('speaking')
    expect(said.say.text).toBe(LONG)
    expect(said.say.speech).toBe(asks ? 'The login works again.' : undefined)
  })
}

const BAND = {
  plugin: 'pane-pal', surface: 'desktop', component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

for (const wasHidden of [false, true]) {
  test(`the desktop button turns her ${wasHidden ? 'on' : 'off'}, and it is remembered`, async ($, on) => {
    const runs: string[][] = []
    const kept: Record<string, unknown> = { hidden: wasHidden }
    on('command.register', () => ({ value: { command: 'companion' } }))
    on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
    on('process.spawn', async function* (_, e) { runs.push([...e.argv]); return { value: { code: 0, signal: null } } })
    on('fs.write', () => ({ value: undefined }))
    on('store.get', (_, e) => ({ value: kept[e.key] }))
    on('store.set', (_, e) => { kept[e.key] = e.value; return { value: undefined } })
    on('clock.every', () => ({ value: undefined }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))

    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    expect(runs.length).toBe(wasHidden ? 0 : 1)
    const ui = await $.ui.mount(BAND)
    expect((await ui.find({ type: 'Button' }))?.props.label).toBe(wasHidden ? 'Show pane-pal' : 'Hide pane-pal')
    await ui.press({ key: 'pane-pal' })
    expect(kept.hidden).toBe(!wasHidden)
    expect(runs.at(-1)!.at(-1)).toBe(wasHidden ? '/data/state.json' : 'close')
    expect((await ui.find({ type: 'Button' }))?.props.label).toBe(wasHidden ? 'Hide pane-pal' : 'Show pane-pal')
    await ui.unmount()
  })
}
