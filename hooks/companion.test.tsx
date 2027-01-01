import { expect, test } from 'claude-code/testing'

// @ts-ignore plain JavaScript, no types
import { createReplies, follow } from '../viewer-src/chats.js'
// @ts-ignore plain JavaScript, no types
import { gestureOf, moodOf } from '../viewer-src/mood.js'
// @ts-ignore plain JavaScript, no types
import { spokenParts, withLaughs } from '../viewer-src/speech.js'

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

test('she leaves the wave to the window, nods at a message, listens while Claude waits and shakes her head at a failure', async ($, on) => {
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
  expect(last().gesture).toBe(null)

  await $.prompt.submit({ text: 'a peer writes', wait: false, origin: { kind: 'peer' } })
  expect(last().gesture).toBe(null)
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

/** A session whose tools wait for `finish`, and the state the window reads. */
async function session($: any, on: any) {
  const writes: string[] = []
  const it = {
    last: () => JSON.parse(writes.at(-1)!),
    gestures: () => writes.map(w => JSON.parse(w).gesture?.name),
    states: () => writes.map(w => JSON.parse(w).state),
    finish: (_: unknown) => {},
    until: async (state: string) => {
      for (let i = 0; i < 100 && it.last().state !== state; i++) await new Promise(r => setTimeout(r, 5))
      expect(it.last().state).toBe(state)
    },
    tick: () => {},
    mode: 'default',
    asks: false, // whether a tool needs an approval, which `finish` then refuses
  }
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
  on('fs.write', (_: unknown, e: any) => { writes.push(e.text); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('state.get', () => ({ value: { value: it.mode, version: 1 } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.state', (_: unknown, e: any) => ({ status: e.status }))
  on('session.end', (_: unknown, e: any) => ({ sessionId: e.sessionId }))
  on('session.compact', () => new Promise(r => { it.finish = r }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))
  on('tool.check', async () => {
    if (!it.asks) return { decision: 'allow' }
    await new Promise(r => { it.finish = r })
    return { decision: 'deny', reason: 'no' }
  })
  on('tool.call', () => new Promise(r => { it.finish = r }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  return it
}

for (const [tool, input, state] of [
  ['Read', { file_path: '/a' }, 'reading'],
  ['WebSearch', { query: 'a' }, 'searching'],
  ['mcp__firecrawl__firecrawl_scrape', { url: 'a' }, 'searching'],
  ['Agent', { description: 'a', prompt: 'a' }, 'delegating'],
  ['Edit', { file_path: '/a', old_string: 'a', new_string: 'b' }, 'working'],
] as const) {
  test(`${tool} has her ${state}`, async ($, on) => {
    const it = await session($, on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    const call = $.tool.call({ tool, ...input } as any)
    await it.until(state)
    it.finish({ result: {} })
    await call
    expect(it.last().state).toBe('thinking')
  })
}

test('in plan mode she plans instead of thinking', async ($, on) => {
  const it = await session($, on)
  it.mode = 'plan'
  await $.turn.start({ text: 'go', turnId: 't1' })
  expect(it.last().state).toBe('planning')
})

test('subagents keep her busy after the reply, until the last one is done', async ($, on) => {
  const it = await session($, on)
  const turn = { answer: '', durationMs: 5, isAborted: false, reason: 'answer' as const }
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.start({ text: 'a', turnId: 'a1', agentId: 'a' })
  await $.turn.start({ text: 'b', turnId: 'b1', agentId: 'b' })
  expect(it.last().state).toBe('thinking')
  await $.turn.complete({ ...turn, turnId: 't1' })
  expect(it.last().state).toBe('delegating')
  await $.turn.complete({ ...turn, turnId: 'a1', agentId: 'a' })
  expect(it.last().state).toBe('delegating')
  await $.turn.complete({ ...turn, turnId: 'b1', agentId: 'b' })
  expect(it.last().state).toBe('idle')
})

test('she squeezes paper while the conversation is compacted, not when that is done ahead of time', async ($, on) => {
  const it = await session($, on)
  const ahead = $.session.compact({ trigger: 'precompute', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as any)
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 5))
  expect(it.last().state).toBe('idle')
  it.finish({ skip: 'test' })
  await ahead
  const now = $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as any)
  await it.until('compacting')
  it.finish({ skip: 'test' })
  await now
  expect(it.last().state).toBe('idle')
})

for (const [reason, gesture] of [['aborted', 'startle'], ['error', 'slump']] as const) {
  test(`a turn that ends with "${reason}" gets a ${gesture}, and she does not talk or go on thinking`, async ($, on) => {
    const it = await session($, on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    const call = $.tool.call({ tool: 'Bash', command: 'ls' })
    await it.until('working')
    await $.turn.complete({ answer: '', durationMs: 5, isAborted: reason === 'aborted', turnId: 't1', reason })
    it.finish({ result: 'stopped', isError: false })
    await call
    expect(it.last().gesture.name).toBe(gesture)
    expect(it.last().state).toBe('idle')
    expect(it.states().includes('speaking')).toBe(false)
  })
}

test('a "no" to an approval gets a shrug, not the head shake of a failure', async ($, on) => {
  const it = await session($, on)
  it.asks = true
  await $.turn.start({ text: 'go', turnId: 't1' })
  const call = $.tool.call({ tool: 'Bash', command: 'ls' })
  await it.until('working')
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  it.finish(undefined)
  await call
  expect(it.last().gesture.name).toBe('shrug')
  await $.turn.complete({ answer: '', durationMs: 5, isAborted: true, turnId: 't1', reason: 'aborted' })
  expect(it.gestures().includes('startle')).toBe(false)
  expect(it.gestures().includes('shake')).toBe(false)
})

test('a finished background task has her perk up, and the end of the session gets a goodbye', async ($, on) => {
  const it = await session($, on)
  await $.prompt.submit({ text: 'done', wait: false, isMeta: true, origin: { kind: 'task-notification' } })
  expect(it.last().gesture.name).toBe('perk')
  await $.session.end({ reason: 'clear', sessionId: 's', resume: { id: 's' } } as any)
  expect(it.gestures().includes('bye')).toBe(false)
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 's', resume: { id: 's' } } as any)
  expect(it.last().gesture.name).toBe('bye')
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

test('a session writes to a file of its own', async ($, on) => {
  const paths = new Set<string>()
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
  on('fs.write', (_, e) => { paths.add(e.path); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  expect(paths.size).toBe(1)
  expect(/[\\/]state-\w{8,}\.json$/.test([...paths][0]!)).toBe(true)
})

test('she hears when a chat of the desktop app is done, not when it was stopped or its subagents go on', async ($, on) => {
  const writes: string[] = []
  const last = () => JSON.parse(writes.at(-1)!)
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* () { return { value: { code: 0, signal: null } } })
  on('env.get', (_, e) => ({ value: e.name === 'CLAUDE_CODE_HOST_SESSION_ID' ? 'local_1' : undefined }))
  on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  const turn = { durationMs: 5, isAborted: false, turnId: 't1', answer: '' }
  const settled = () => new Promise(r => setTimeout(r, 20))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect([last().chat, last().news]).toEqual(['local_1', null])
  await $.turn.complete({ ...turn, reason: 'aborted', isAborted: true })
  await settled()
  expect(last().news).toBe(null)
  await $.turn.start({ text: 'look', turnId: 'a1', agentId: 'a' })
  await $.turn.complete({ ...turn, reason: 'answer', answer: 'They are at it.' })
  await settled()
  expect(last().news).toBe(null)
  await $.turn.complete({ ...turn, turnId: 'a1', agentId: 'a', reason: 'answer', answer: 'found' })
  await $.turn.complete({ ...turn, reason: 'answer', answer: 'All done.' })
  await settled()
  expect(last().news.kind).toBe('done')
})

test('she hears that a chat waits for an OK or an answer, until it got one', async ($, on) => {
  const writes: string[] = []
  const launches: string[][] = []
  const settled = () => new Promise(r => setTimeout(r, 20))
  const news = async () => { await settled(); return JSON.parse(writes.at(-1)!).news?.kind ?? null }
  on('command.register', () => ({ value: { command: 'companion' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.spawn', async function* (_, e) { launches.push(e.argv.slice(3)); return { value: { code: 0, signal: null } } })
  on('store.get', (_, e) => ({ value: e.key === 'hidden' ? true : undefined }))
  on('env.get', () => ({ value: 'local_1' }))
  on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', async (_, e) => {
    if (e.tool === 'AskUserQuestion') {
      await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' }) // the app shows questions the way it shows approvals
      expect(await news()).toBe('question')
      await $.session.state({ status: 'busy' })
    }
    return { result: 'ok' }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await news()).toBe('permission')
  await $.session.state({ status: 'busy' })
  expect(await news()).toBe(null)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  expect(await news()).toBe('question')
  await $.session.state({ status: 'busy' })
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as any)
  expect(await news()).toBe(null)
  await $.turn.complete({ durationMs: 5, isAborted: false, turnId: 't1', answer: '', reason: 'answer' })
  await $.session.state({ status: 'idle' })
  expect(await news()).toBe('done')
  expect(launches.map(l => l[2])).toEqual(['permission', 'question', 'question', 'done'])
})

for (const isHidden of [true, false]) {
  test(`a chat that is done ${isHidden ? 'asks for a Windows notification while she is closed' : 'leaves the telling to her while she is open'}`, async ($, on) => {
    const launches: string[][] = []
    on('command.register', () => ({ value: { command: 'companion' } }))
    on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
    on('process.spawn', async function* (_, e) { launches.push(e.argv.slice(3)); return { value: { code: 0, signal: null } } })
    on('store.get', (_, e) => ({ value: e.key === 'hidden' ? isHidden : undefined }))
    on('env.get', () => ({ value: 'local_1' }))
    on('fs.write', () => ({ value: undefined }))
    on('clock.every', () => ({ value: undefined }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('turn.complete', (_, e) => ({ text: e.answer }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await $.turn.complete({ durationMs: 5, isAborted: false, turnId: 't1', answer: '', reason: 'answer' })
    await new Promise(r => setTimeout(r, 20))
    expect(launches).toEqual(isHidden ? [['notice', 'local_1', 'done']] : [[]])
  })
}

for (const isJoined of [false, true]) {
  test(isJoined ? 'a session the desktop app joins after its start gets her' : 'a background run does not open her, and its reply is neither retold nor read', async ($, on) => {
    const writes: string[] = []
    let launches = 0
    let asked = 0
    on('command.register', () => ({ value: { command: 'companion' } }))
    on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
    on('process.spawn', async function* () { launches++; return { value: { code: 0, signal: null } } })
    on('fs.read', () => ({ value: '{"open":true}' }))
    on('fs.write', (_, e) => { writes.push(e.text); return { value: undefined } })
    on('store.get', () => ({ value: undefined }))
    on('clock.every', () => ({ value: undefined }))
    on('session.surfaces', () => ({ value: [] }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('session.attach', (_, e) => ({ clientId: e.clientId }))
    on('turn.start', (_, e) => ({ turnId: e.turnId }))
    on('turn.complete', (_, e) => ({ text: e.answer }))
    on('model.complete', () => {
      asked++
      return { value: { isAnswered: true, text: '{"speech":"Done.","emotion":"happy"}', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
    })

    await $.session.start({ cwd: '/', surface: null, isInteractive: false })
    expect(launches).toBe(0)
    if (isJoined) for (const clientId of ['desktop:default', 'again']) await $.session.attach({ surface: 'desktop', clientId })
    await $.turn.start({ text: 'go', turnId: 't1' })
    await $.turn.complete({ durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer', answer: 'It is done. '.repeat(40) })
    await new Promise(r => setTimeout(r, 50))
    expect(launches).toBe(isJoined ? 1 : 0)
    expect(asked).toBe(isJoined ? 1 : 0)
    expect(writes.some(w => w.includes('"speech":"Done."'))).toBe(isJoined)
    expect(writes.length > 0).toBe(isJoined)
  })
}

/** Reads replies like the window does, and keeps a log of it. */
function reader() {
  const log: string[] = []
  const replies = createReplies({ read: (r: any) => log.push(r.text), stop: () => log.push('stop'), since: 100 })
  const chat = (id: string, hush: number, ts?: number) => ({ id, hush, say: ts ? { text: `${id}${ts}`, ts } : null })
  return { log, replies, chat }
}

test('a reply is read to its end whatever the other chats do, then theirs come, oldest first', () => {
  const { log, replies, chat } = reader()
  replies.update([chat('a', 110, 120), chat('b', 0)])
  replies.update([chat('a', 110, 120), chat('b', 130)]) // b begins a turn
  replies.update([chat('c', 110, 150), chat('a', 110, 120), chat('b', 130, 140)]) // b and c answer
  expect(log).toEqual(['a120'])
  replies.done()
  replies.done()
  replies.done()
  replies.update([chat('c', 110, 150), chat('a', 110, 120), chat('b', 130, 140)])
  expect(log).toEqual(['a120', 'b140', 'c150'])
})

test('a new turn takes back the reply of its own chat, being read or waiting', () => {
  const { log, replies, chat } = reader()
  replies.update([chat('a', 0, 120), chat('b', 0, 121), chat('c', 0, 122)])
  replies.update([chat('a', 0, 120), chat('b', 130), chat('c', 0, 122)])
  replies.update([chat('a', 140), chat('b', 130), chat('c', 0, 122)])
  expect(log).toEqual(['a120', 'stop', 'c122'])
})

test('a click quiets every chat, and what was said before the window opened stays unread', () => {
  const { log, replies, chat } = reader()
  replies.update([chat('old', 90, 95), chat('a', 0, 120), chat('b', 0, 121)])
  replies.clear()
  replies.update([chat('old', 90, 95), chat('a', 0, 120), chat('b', 0, 121)])
  expect(log).toEqual(['a120', 'stop'])
  replies.update([chat('a', 0, 120), chat('b', 130, 140)])
  expect(log.at(-1)).toBe('b140')
})

test('she follows the chat whose turn began last until it is done, and drops one that went silent', () => {
  const a = { id: 'a', state: 'working', ts: 900, hush: 100, gesture: { name: 'nod', ts: 100 } }
  const b = { id: 'b', state: 'reading', ts: 500, hush: 200, gesture: { name: 'shake', ts: 300 } }
  expect(follow([a, b], 1000).state).toBe('reading')
  expect(follow([a, b], 1000).gesture.name).toBe('shake')
  expect(follow([a, { ...b, state: 'idle' }], 1000).state).toBe('working')
  expect(follow([a, b], 60_700).state).toBe('working')
  expect(follow([a, b], 100_000).state).toBe('idle')
  expect(follow([], 1000).state).toBe('idle')
})

test('she laughs at a lol instead of reading it', () => {
  const said = (text: string) => spokenParts(text).map((p: { say: string; laugh?: boolean }) => (p.laugh ? `*${p.say}*` : p.say))
  expect(said("save that yes for tomorrow lol, it's still Friday. Bye!")).toEqual(['save that yes for tomorrow', '*Hahaha!*', "it's still Friday.", 'Bye!'])
  expect(said('LMAOO that broke')).toEqual(['*Hahahahaha!*', 'that broke'])
  expect(said('bitti ahahaha. olmuş 😂')).toEqual(['bitti', '*Hahaha!*', 'olmuş', '*Hahaha!*'])
  for (const plain of ['she says "lol" out loud', 'Lola and the lollipop', 'she had a chat']) expect(said(plain)).toEqual([plain])
  expect(said('lol')).toEqual(['*Hahaha!*'])
  // azelma laughs in one take with the words on both sides
  const takes = (text: string) => withLaughs(spokenParts(text)).map((l: { say?: string; around?: ({ say: string } | null)[] }) => l.around?.map(p => p?.say ?? null) ?? l.say)
  expect(takes('One. Two lol three. Four lmao 😂')).toEqual(['One.', ['Two', 'Hahaha!', 'three.'], ['Four', 'Hahahahaha!', null], [null, 'Hahaha!', null]])
})
