import { expect, test } from 'claude-code/testing'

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
