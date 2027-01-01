// The pane-pal window: hermes-avatar's live VRM engine, driven by the state the mod writes and the settings page.
import { createVrmEngine } from './vrm-engine.js';
import { createReplies, follow } from './chats.js';
import { firstTwo, gestureOf, moodOf, shortVersion } from './mood.js';
import { createSpeaker } from './speech.js';

const canvas = document.getElementById('c');
const stage = document.getElementById('stage');
const news = document.getElementById('news');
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
let replyId = 0; // hushing or another reply makes older ones give up
let lastTs = 0;
let lastReactionTs = openedAt;
let lastGestureTs = 0;
let lastAction = 0;
let avoiding = ''; // the hover setting while the mouse is over her
let posing = 0; // the pose shown from the settings page, until its time is up

const speaker = createSpeaker({ engine, api, settings: () => settings, onDone: done });
const replies = createReplies({ read: reply, stop: hush, since: openedAt }); // one from before the window opened stays unread

/** What she does now. Ducked away she only looks, wide awake: idle would have her bored. */
function pose() {
  engine.setAgentState(avoiding === 'peek' ? 'listening' : talking ? 'speaking' : mood);
}

/** Out of the mouse's way: see-through, or down until only her eyes show over the edge. */
function arrange() {
  stage.style.opacity = settings.opacity / 100 * (avoiding === 'ghost' ? 0.15 : 1);
  stage.style.transform = avoiding === 'peek' ? `translateY(${(1 - engine.eyeLine()) * 100}%)` : '';
}

/** main.py calls this while the mouse is where this page does not hear of it: outside, or in the empty space around her. */
window.look = engine.lookAt;

/** main.py calls this when the mouse comes over her and when it leaves. */
window.avoid = how => {
  avoiding = how;
  if (how === 'peek') engine.wake();
  pose();
  arrange();
};

/** The chats with news that nobody looked at yet: she waves and shows the first. */
function tell(alerts) {
  const text = alerts.length ? `${alerts[0].text}${alerts.length > 1 ? `  +${alerts.length - 1}` : ''}` : '';
  if (news.hidden === !text && news.textContent === text) return;
  if (news.hidden) { engine.wake(); engine.cueGesture('wave'); }
  news.textContent = text;
  news.dataset.kind = alerts[0]?.kind ?? '';
  news.hidden = !text;
}

/** Where she is in her window, her news included, as thick lines: see bodyShape. */
function shape() {
  const parts = engine.bodyShape();
  if (!news.hidden) {
    const box = news.getBoundingClientRect();
    const [h, r, y] = [innerHeight, box.height / 2, box.top + box.height / 2];
    parts.push([(box.left + r) / h, y / h, (box.right - r) / h, y / h, r / h]);
  }
  return parts;
}

function hush() {
  replyId++;
  if (!talking) return;
  talking = false;
  speaker.stop();
  pose();
}

/** The reply is read: on to the next chat's, if one waits. */
function done() {
  hush();
  replies.done();
}

function speak(text) {
  const mine = replyId;
  talking = true;
  pose();
  void speaker.say(text).catch(() => { if (mine === replyId) done(); });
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

function reply(said) {
  const mine = ++replyId;
  void read(said, mine).catch(() => { if (mine === replyId) done(); });
}

async function read({ text, speech, emotion }, mine) {
  const smart = settings.speak && settings.reading === 'summary';
  const reading = smart || settings.emotions ? digest(text, speech ? { speech, emotion } : {}) : null;
  if (settings.emotions) void reading.then(d => { if (mine === replyId) answer(text, d); }).catch(() => {});
  if (!settings.speak) {
    await reading;
    if (mine === replyId) done();
    return;
  }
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
  document.body.className = next.background;
  document.body.style.background = next.background === 'custom' ? next.background_color : '';
  engine.setSettings({ ...next, background: 'transparent', appearance_overrides: next.appearance }, true);
  engine.setAudioState({ muted: next.volume === 0, volume: next.volume / 100 });
  if (!next.speak && talking) replies.clear();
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
    posing = setTimeout(() => { posing = 0; pose(); }, 9000);
  },
  stop: () => engine.stopAnimation(),
  react: emotion => feel({ emotion }),
  headpat: () => engine.triggerHeadpat(),
  poke: () => engine.triggerPoke(),
  sleep: () => engine.forceSleep(),
  wake: () => engine.wake(),
  tired: () => engine.previewTired(),
  say: text => { replies.clear(); replies.hold(); speak(text); },
  hush: () => replies.clear(),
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
    arrange(); // her head moves, and so does the line she ducks to
    tell(s.alerts);
    if ((settings.hover !== 'off' || !news.hidden) && !avoiding) void api().shape(shape());
    if (s.action.id !== lastAction) { lastAction = s.action.id; void act(s.action); }
    const now = follow(s.chats, Date.now());
    replies.update(s.chats);
    if (now.state !== mood || now.ts !== lastTs) {
      lastTs = now.ts;
      mood = now.state;
      if (mood !== 'idle') engine.wake();
      if (!talking && !posing) pose();
    }
    if (now.reaction?.ts > lastReactionTs) {
      lastReactionTs = now.reaction.ts;
      engine.triggerReaction(now.reaction.name, now.reaction.ms || 2500, 0.8);
    }
    if (now.gesture?.ts > lastGestureTs && shownModel !== null) {
      lastGestureTs = now.gesture.ts;
      // The wave of a new session waits for her to load, but an old one stays unmade.
      if (Date.now() - now.gesture.ts < 20000) engine.cueGesture(now.gesture.name);
    }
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
  replies.clear(); // a click also quiets her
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
window.addEventListener('pointerup', () => {
  if (press && !news.hidden) void api().open_alert();
  press = null;
  orbit = null;
});
window.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey) api()?.set('camera_distance', settings.camera_distance + Math.sign(e.deltaY) * 0.08);
  else api()?.zoom(-e.deltaY);
}, { passive: false });
window.addEventListener('contextmenu', e => { e.preventDefault(); api()?.open_settings(); });

if (api()) void poll();
else window.addEventListener('pywebviewready', poll, { once: true });
