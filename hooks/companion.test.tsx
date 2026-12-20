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
