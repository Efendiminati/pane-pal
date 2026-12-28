import { expect, test } from 'claude-code/testing'

// @ts-ignore plain JavaScript, no types
import { gestureOf, moodOf } from '../viewer-src/mood.js'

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

test('she waves at a new session, nods at a message, listens while Claude waits and shakes her head at a failure', async ($, on) => {
  const writes: string[] = []
  const last = () => JSON.parse(writes.at(-1)!)
  let answer = () => {}
  let isFailing = false
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
  on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', async () => {
    if (isFailing) return { result: 'no', isError: true }
    await new Promise<void>(r => { answer = r })
    return { result: {} }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(last().gesture.name).toBe('wave')

  await $.prompt.submit({ text: 'a task is done', wait: false, origin: { kind: 'task-notification' } })
  expect(last().gesture.name).toBe('wave')
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
  expect(last().gesture.name).toBe('nod')

  const asked = $.tool.call({ tool: 'Bash', command: 'ls' })
  for (let i = 0; i < 50 && last().state !== 'working'; i++) await new Promise(r => setTimeout(r, 5))
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(last().state).toBe('listening')
  await $.session.state({ status: 'busy' })
  expect(last().state).toBe('working')
  answer()
  await asked
  expect(last().state).toBe('thinking')

  isFailing = true
  await $.tool.call({ tool: 'Bash', command: 'false' })
  const failed = JSON.parse(writes.find(w => w.includes('"shake"'))!)
  expect(failed.reaction.name).toBe('sad')
})

for (const [reply, gesture] of [
  ['Sorry, my mistake. I broke the build.', 'bow'],
  ['Özür dilerim, yanlış dosyayı sildim.', 'bow'],
  ['Awesome, all tests pass now!', 'cheer'],
  ['Harika, bütün testler geçti!', 'cheer'],
  ['The build failed on line 3.', null],
  ['No need to be sorry about it.', null],
  ['No need to apologize!', null],
  ['Özür dilemene gerek yok.', null],
  ['I moved the function to its own file.', null],
] as const) {
  test(`"${reply}" gets ${gesture ?? 'no gesture'}`, () => {
    expect(gestureOf(reply, moodOf(reply).emotion)).toBe(gesture)
  })
}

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

const FOOTER = { plugin: 'pane-pal', surface: 'desktop', component: 'SessionMode', props: { modes: [] } } as const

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
    const ui = await $.ui.mount(FOOTER)
    expect((await ui.find({ type: 'Button' }))?.props.label).toBe('panepal')
    expect((await ui.find({ type: 'Button' }))?.props.dimColor).toBe(wasHidden)
    await ui.press({ key: 'pane-pal' })
    expect(kept.hidden).toBe(!wasHidden)
    expect(runs.at(-1)!.at(-1)).toBe(wasHidden ? '/data/state.json' : 'close')
    expect((await ui.find({ type: 'Button' }))?.props.dimColor).toBe(!wasHidden)
    await ui.unmount()
  })
}
