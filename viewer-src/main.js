// The pane-pal window: hermes-avatar's live VRM engine, driven by the state the mod writes and the settings page.
import { createVrmEngine } from './vrm-engine.js';
import { firstTwo, gestureOf, moodOf, shortVersion } from './mood.js';
import { createSpeaker } from './speech.js';

const canvas = document.getElementById('c');
const stage = document.getElementById('stage');
// The models that ship with pane-pal: what the setting calls them, their file and their appearance key
const BUNDLED = { '': ['./model-v2.vrm', 'built-in v2'], v1: ['./model.vrm', 'built-in'] };
const api = () => window.pywebview?.api;
const engine = createVrmEngine({ canvas, container: stage, onInspect: look => api()?.inspected(look) });
engine.setOrbitEnabled(false); // dragging moves the window and the wheel sizes it

const openedAt = Date.now();
let settings = { speak: false };
let applied = '';
let files = '';
let shownModel = null;
let loading = false;
let mood = 'idle';
let talking = false;
let replyId = 0; // hushing or a newer reply makes older ones give up
let lastTs = 0;
let lastReactionTs = 0;
let lastGestureTs = 0;
let lastSayTs = openedAt; // a reply from before the window opened stays unread
let lastHushTs = 0;
let lastAction = 0;
let posing = 0; // the pose shown from the settings page, until its time is up

const speaker = createSpeaker({ engine, api, settings: () => settings, onDone: hush });

function hush() {
  replyId++;
  if (!talking) return;
  talking = false;
  speaker.stop();
  engine.setAgentState(mood);
}

function speak(text) {
  talking = true;
  engine.setAgentState('speaking');
  void speaker.say(text).catch(hush);
}

function feel({ emotion, intensity = 1 }) {
  if (emotion && emotion !== 'neutral') {
    engine.triggerReaction(emotion, settings.emotion_hold_s * 1000, intensity * settings.emotion_strength);
  }
}

function answer(text, found) {
  feel(found);
  const gesture = gestureOf(text, found.emotion);
  if (gesture) engine.cueGesture(gesture);
}

async function digest(text, retold = {}) {
  const found = settings.reader === 'ollama' ? JSON.parse(await api().digest(text)) : retold;
  return { ...moodOf(text), speech: shortVersion(text), ...found };
}

async function reply({ text, speech, emotion }) {
  hush();
  const mine = replyId;
  const smart = settings.speak && settings.reading === 'summary';
  const reading = smart || settings.emotions ? digest(text, speech ? { speech, emotion } : {}) : null;
  if (settings.emotions) void reading.then(d => { if (mine === replyId) answer(text, d); });
  if (!settings.speak) return;
  if (settings.reading === 'first') return speak(firstTwo(text));
  if (!smart) return speak(text);
  const summary = (await reading).speech;
  if (mine === replyId) speak(summary);
}

function applySettings(next) {
  const text = JSON.stringify(next);
  if (text === applied) return;
  applied = text;
  settings = next;
  stage.style.opacity = next.opacity / 100;
  document.body.className = next.background;
  document.body.style.background = next.background === 'custom' ? next.background_color : '';
  engine.setSettings({ ...next, background: 'transparent', appearance_overrides: next.appearance }, true);
  engine.setAudioState({ muted: next.volume === 0, volume: next.volume / 100 });
  if (!next.speak && talking) hush();
}

async function showModel() {
  const wanted = settings.model;
  if (loading || wanted === shownModel) return;
  loading = true;
  try {
    await engine.loadUrl(...(BUNDLED[wanted] ?? [`${files}/models/${encodeURIComponent(wanted)}`, wanted]));
    if (shownModel !== null && shownModel !== wanted) api().note('');
    shownModel = wanted;
  } catch (err) {
    api().note(`Could not load ${wanted || 'the bundled avatar'}: ${err.message}`);
    if (wanted) await api().set('model', shownModel ?? '');
    else shownModel = wanted;
  }
  loading = false;
}

const actions = {
  gesture: name => engine.playGesture(name),
  pose(name) {
    engine.setAgentState(name);
    clearTimeout(posing);
    posing = setTimeout(() => { posing = 0; engine.setAgentState(talking ? 'speaking' : mood); }, 9000);
  },
  stop: () => engine.stopAnimation(),
  react: emotion => feel({ emotion }),
  headpat: () => engine.triggerHeadpat(),
  poke: () => engine.triggerPoke(),
  sleep: () => engine.forceSleep(),
  wake: () => engine.wake(),
  tired: () => engine.previewTired(),
  say: text => { hush(); speak(text); },
  hush,
  feel: async text => answer(text, await digest(text)),
  async animation({ name, loop }) {
    const file = await fetch(`${files}/animations/${encodeURIComponent(name)}`);
    if (!file.ok) throw new Error('the file is gone');
    await engine.playVrmaBuffer(await file.arrayBuffer(), name, { loop });
  },
};

async function act({ kind, value }) {
  try {
    await actions[kind]?.(value);
  } catch (err) {
    api().note(`Could not play that: ${err.message}`);
  }
}

async function poll() {
  let wait = 250;
  try {
    const s = JSON.parse(await api().state());
    if (s.panel) wait = 60; // changes show while a slider moves
    files = s.files;
    applySettings(s.settings);
    void showModel();
    if (s.action.id !== lastAction) { lastAction = s.action.id; void act(s.action); }
    if (s.hush > lastHushTs) { lastHushTs = s.hush; hush(); }
    if (s.ts && s.ts !== lastTs) {
      lastTs = s.ts;
      mood = s.state;
      if (mood !== 'idle') engine.wake();
      if (!talking && !posing) engine.setAgentState(mood);
      if (s.reaction && s.reaction.ts !== lastReactionTs) {
        lastReactionTs = s.reaction.ts;
        engine.triggerReaction(s.reaction.name, s.reaction.ms || 2500, 0.8);
      }
    }
    if (s.gesture && s.gesture.ts > lastGestureTs && shownModel !== null) {
      lastGestureTs = s.gesture.ts;
      // The wave of a new session waits for her to load, but an old one stays unmade.
      if (Date.now() - s.gesture.ts < 20000) engine.cueGesture(s.gesture.name);
    }
    if (s.say && s.say.ts > lastSayTs) { lastSayTs = s.say.ts; void reply(s.say); }
  } catch { /* the window is starting or closing */ }
  setTimeout(poll, wait);
}

let press = null;
let orbit = null;
canvas.addEventListener('pointerdown', e => {
  if (e.button === 0 && e.shiftKey) {
    orbit = { x: e.clientX, y: e.clientY, yaw: settings.camera_yaw, tilt: settings.camera_tilt };
    canvas.setPointerCapture(e.pointerId);
  } else if (e.button === 0) press = { x: e.clientX, y: e.clientY };
  hush(); // a click also quiets her
});
window.addEventListener('pointermove', e => {
  if (orbit) {
    const yaw = orbit.yaw - (e.clientX - orbit.x) * 0.6;
    api()?.set('camera_yaw', ((yaw + 540) % 360 + 360) % 360 - 180);
    api()?.set('camera_tilt', orbit.tilt + (e.clientY - orbit.y) * 0.4);
  }
  if (!press || !(e.buttons & 1)) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) { press = null; api()?.drag(); }
});
window.addEventListener('pointerup', () => { press = null; orbit = null; });
window.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey) api()?.set('camera_distance', settings.camera_distance + Math.sign(e.deltaY) * 0.08);
  else api()?.zoom(-e.deltaY);
}, { passive: false });
window.addEventListener('contextmenu', e => { e.preventDefault(); api()?.open_settings(); });

if (api()) void poll();
else window.addEventListener('pywebviewready', poll, { once: true });
