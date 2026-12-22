import type { EngineInterface, Register } from 'claude-code'

// pane-pal: launches a small always-on-top window (window/main.py, pywebview + WebView2) that runs
// a live three.js VRM avatar, and tells it what Claude is doing, and what it answered, through a
// state file it polls.
type Mood = 'idle' | 'thinking' | 'working' | 'speaking'
const SPEAK_MS = 3500
const READING = new Set(['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'ToolSearch', 'Skill', 'LS'])

let statePath = ''
let mood: Mood = 'idle'
let moodSince = 0
let activeTools = 0
let reaction: { name: string; ms: number; ts: number } | null = null
let say: { text: string; ts: number } | null = null // the last reply, for the window to read aloud
let hush = 0 // when a new turn last cut the reading short

async function writeState($: EngineInterface): Promise<void> {
  if (statePath === '') return
  await $.fs.write(statePath, JSON.stringify({ state: mood, ts: Date.now(), reaction, say, hush }))
}

function setMood($: EngineInterface, next: Mood): void {
  if (next === mood) return
  mood = next
  moodSince = Date.now()
  void writeState($)
}

function react($: EngineInterface, name: string, ms: number): void {
  reaction = { name, ms, ts: Date.now() }
  void writeState($)
}

function launchWindow($: EngineInterface): void {
  // A second launch exits at once (the window holds a single-instance lock), so this is safe to repeat.
  void (async () => {
    try {
      const child = $.process.spawn({ argv: ['pythonw', `${$.plugin.root}/window/main.py`, statePath] })
      for await (const piece of child) if (piece.stream === 'stderr') $.ui.log(piece.text, { to: 'debug' })
    } catch (err) {
      $.ui.toast(`pane-pal: could not open the window (${String(err)}). Needs Python + pywebview.`)
    }
  })()
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'companion', description: 'Open the pane-pal avatar window (right-click her for settings)' })
    const env = await $.process.hookEnv()
    statePath = `${env.CLAUDE_PLUGIN_DATA}/state.json`
    mood = 'idle'
    moodSince = Date.now()
    await writeState($)
    launchWindow($)
    $.clock.every(1000, () => {
      if (mood === 'speaking' && Date.now() - moodSince > SPEAK_MS) setMood($, 'idle')
    })
    return started
  })

  on('command.run', { command: 'companion' }, async $ => {
    launchWindow($)
    return { text: 'pane-pal window opened (it may already have been open). Right-click her for settings.' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      activeTools = 0
      say = null
      hush = Date.now()
      mood = 'thinking'
      moodSince = hush
      void writeState($)
    }
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    activeTools++
    setMood($, READING.has(e.tool) ? 'thinking' : 'working')
    try {
      const ran = await next(e)
      if (ran.deny === undefined && ran.isError === true) react($, 'sad', 2500)
      return ran
    } finally {
      activeTools = Math.max(0, activeTools - 1)
      if (activeTools === 0 && mood !== 'speaking') setMood($, 'thinking')
    }
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) {
      if (e.reason === 'answer' && e.answer.trim() !== '') say = { text: e.answer, ts: Date.now() }
      setMood($, 'speaking')
    }
    return done
  })
}
