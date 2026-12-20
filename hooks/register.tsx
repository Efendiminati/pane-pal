import type { EngineInterface, Register } from 'claude-code'

// Each state is one looping animated PNG (pre-rendered from the three.js VRM avatar: a mod has
// no DOM/WebGL). The pane redraws only when the state changes; the picture animates by itself,
// so there is no per-frame swap to flash.
type Mood = 'idle' | 'thinking' | 'working' | 'speaking' | 'sleep'
const CAPTION: Record<Mood, string> = {
  idle: 'waiting on you…',
  thinking: 'thinking',
  working: 'typing',
  speaking: 'talking',
  sleep: 'zzz',
}
const PANE = 'pane-pal'
const SPEAK_MS = 3500
const SLEEP_AFTER_MS = 3 * 60_000

const READING = new Set(['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'ToolSearch', 'Skill', 'LS'])

const anim: Partial<Record<Mood, string>> = {}
let mood: Mood = 'idle'
let moodSince = 0
let caption = CAPTION.idle
let activeTools = 0

function setMood($: EngineInterface, next: Mood, text?: string): void {
  const label = text ?? CAPTION[next]
  if (next === mood && label === caption) return
  if (next !== mood) { mood = next; moodSince = Date.now() }
  caption = label
  $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'companion', description: 'Open the desk companion pane' })
    for (const m of Object.keys(CAPTION) as Mood[]) {
      const { base64 } = await $.fs.read(`${$.plugin.root}/anim/${m}.png`, { as: 'bytes' })
      anim[m] = base64
    }
    moodSince = Date.now()
    void $.ui.open({ id: PANE, title: 'Companion' })
    $.clock.every(1000, () => {
      const idleFor = Date.now() - moodSince
      if (mood === 'idle' && idleFor > SLEEP_AFTER_MS) setMood($, 'sleep')
      if (mood === 'speaking' && idleFor > SPEAK_MS) setMood($, 'idle')
    })
    return next(e)
  })
  on('command.run', { command: 'companion' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Companion' })
    return { text: 'Companion pane opened.' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) { activeTools = 0; setMood($, 'thinking') }
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    activeTools++
    setMood($, READING.has(e.tool) ? 'thinking' : 'working', READING.has(e.tool) ? `reading (${e.tool})` : `working (${e.tool})`)
    try {
      return await next(e)
    } finally {
      activeTools = Math.max(0, activeTools - 1)
      if (activeTools === 0 && mood !== 'speaking') setMood($, 'thinking')
    }
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) setMood($, 'speaking', 'done, your turn')
    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Image } = $.ui.resolve(e)
    const png = anim[mood]
    const cols = Math.max(10, Math.min(255, e.viewport?.columns ?? 40))
    const rows = Math.max(8, Math.min(255, (e.viewport?.rows ?? 24) - 2))
    if (png === undefined) return <Text dimColor>loading companion…</Text>
    return (
      <Box flexDirection="column" alignItems="center">
        <Image key={`avatar-${mood}`} source={{ png }} columns={cols} rows={rows} alt={`companion: ${caption}`} />
        <Text dimColor>{caption}</Text>
      </Box>
    )
  })
}
