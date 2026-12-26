// Runs in a hidden browser: plays every move on the real 3D avatar, on a clock of its own, and
// turns each picture into characters. Started by make-frames.mjs.
import { createAsciiConverter } from '../viewer-src/ascii-view.js';
import { createVrmEngine } from '../viewer-src/vrm-engine.js';

const FPS = 8;
const STEPS = 3; // engine steps for each frame kept
const SIZES = { large: [46, 26], small: [30, 17] };

// The page's clock only moves when a step is taken, so every run gives the same frames.
let now = performance.now();
performance.now = () => now;
let chance = 0.25;
let pending = null;
window.requestAnimationFrame = fn => { pending = fn; return 1; };

const canvas = document.getElementById('c');
const engine = createVrmEngine({ canvas, container: document.getElementById('stage') });
const converters = Object.fromEntries(Object.keys(SIZES).map(size => [size, createAsciiConverter()]));
const clips = {};

function step(ms = 1000 / FPS / STEPS) {
  now += ms;
  const fn = pending;
  pending = null;
  fn?.(now);
}

function run(seconds) {
  for (let i = 0; i < seconds * 10; i++) step(100);
}

// Where the camera stands: close to her face, or back far enough to see her hands.
const NEAR = { camera_distance: 1.04, camera_y_offset: -0.02 };
const FAR = { camera_distance: 1.42, camera_y_offset: -0.09 };
const isFar = state => state === 'working';
function lookFrom(back, aside) {
  const ease = back * back * (3 - 2 * back);
  const between = Object.keys(NEAR).map(key => [key, NEAR[key] + (FAR[key] - NEAR[key]) * ease]);
  engine.setSettings({ ...Object.fromEntries(between), camera_x_offset: aside * ease }, true);
}

/** Keeps a move; `back` says how far back the camera is, 0 to 1, as the move goes from 0 to 1. */
async function record(name, seconds, back = () => 0) {
  const frames = [];
  const count = Math.round(seconds * FPS);
  for (let i = 0; i < count; i++) {
    lookFrom(back((i + 1) / count), name === 'wave' ? -0.13 : 0); // the waving hand is far out
    for (let k = 0; k < STEPS; k++) step();
    frames.push(Object.fromEntries(Object.entries(SIZES).map(([size, [columns, rows]]) => {
      const { glyphs, colors } = converters[size](canvas, columns, rows);
      return [size, [glyphs.join(''), [...colors]]];
    })));
  }
  clips[name] = frames;
  await fetch(`/at/${encodeURIComponent(name)}`); // also lets the page breathe
}

const there = p => Math.min(1, p / 0.25, (1 - p) / 0.25); // back, and close again

function rest(state = 'idle') {
  engine.triggerReaction('neutral');
  engine.stopAnimation();
  engine.setAgentState(state);
  run(4);
}

async function main() {
  await fetch('/at/loading');
  await engine.loadUrl('./model.vrm', 'built-in');
  Math.random = () => chance; // only now: three.js names its materials with it
  engine.setSettings({
    exposure: 1.0, look_at_cursor: false, tired_nights: false,
    idle_sleep_enabled: false, idle_sleep_snore: false,
    anim_glance: false, anim_look_around: false, anim_tilt: false, anim_stretch: false, anim_shift: false, anim_hands: false,
  }, true);

  // What she keeps doing, and how she gets from one to the other
  const states = { idle: 4, thinking: 6, working: 5, speaking: 6 };
  for (const [state, seconds] of Object.entries(states)) {
    rest(state);
    await record(state, seconds, () => (isFar(state) ? 1 : 0));
    for (const next of Object.keys(states)) {
      if (next === state) continue;
      rest(state);
      engine.setAgentState(next);
      await record(`${state}>${next}`, 0.75, p => (isFar(state) ? 1 - p : isFar(next) ? p : 0));
    }
  }
  for (const [mood, seconds] of Object.entries({ happy: 2.5, sad: 2.5, surprised: 2, angry: 2, relaxed: 2.5 })) {
    rest();
    engine.triggerReaction(mood, 30000, 1);
    await record(`idle>${mood}`, 0.5);
    await record(mood, seconds);
    engine.triggerReaction('neutral');
    await record(`${mood}>idle`, 0.5);
  }

  // Small things she does while waiting
  for (const name of ['glance', 'tilt', 'shift', 'stretch', 'hands', 'look_around']) {
    engine.setSettings({ [`anim_${name}`]: true });
    for (const side of ['stretch', 'hands'].includes(name) ? [1] : [1, -1]) {
      rest();
      engine.fidget(name, side);
      await record(side === 1 ? name : `${name}2`, name === 'look_around' ? 3.5 : name === 'stretch' ? 2.9 : 2.5, ['stretch', 'hands'].includes(name) ? there : undefined);
    }
    engine.setSettings({ [`anim_${name}`]: false });
  }
  for (const [name, seconds] of Object.entries({ wave: 2.25, nod: 1.5, shake: 1.6, bow: 2.2, cheer: 2.25 })) {
    rest();
    engine.playGesture(name);
    await record(name, seconds, ['wave', 'cheer', 'bow'].includes(name) ? there : undefined);
  }
  rest();
  engine.triggerHeadpat();
  await record('headpat', 3.9);

  // Tired nights: the wait before a yawn or a nod is known, so each can be caught whole
  for (const [name, pick] of [['yawn', 0.25], ['doze', 0.75]]) {
    chance = pick;
    rest();
    engine.previewTired(60000);
    run(3.5);
    engine.previewTired(60000);
    run(0.5);
    if (name === 'yawn') await record('tired', 2.4);
    else run(2.4);
    await record(name, name === 'yawn' ? 4 : 4.9);
    engine.previewTired(0);
  }
  chance = 0.25;

  rest();
  engine.forceSleep();
  await record('idle>sleep', 3);
  run(4);
  await record('sleep', 5.5);
  engine.wake();
  await record('sleep>idle', 0.9);
  return clips;
}

main().then(
  made => fetch('/done', { method: 'POST', body: JSON.stringify({ sizes: SIZES, clips: made }) }),
  err => fetch('/failed', { method: 'POST', body: String(err?.stack ?? err) }),
);
