// The pane-pal window: hermes-avatar's live VRM engine, driven by the state the mod writes.
import { createVrmEngine } from './vrm-engine.js';
import { createSpeaker } from './speech.js';

const canvas = document.getElementById('c');
const stage = document.getElementById('stage');
const engine = createVrmEngine({ canvas, container: stage });
engine.setSettings({
  background: 'transparent', exposure: 1.0, camera_distance: 1.9, camera_y_offset: -0.1,
  idle_sleep_enabled: true, idle_sleep_delay_s: 180, idle_sleep_snore: false,
  look_at_cursor: true, click_interactions: true, vfx_enabled: true, idle_bored_face: true,
});
engine.setOrbitEnabled(false); // dragging moves the window and the wheel sizes it

const api = () => window.pywebview?.api;
const openedAt = Date.now();
let settings = { speak: false, volume: 90, rate: 100, voice: '', online: false };
let mood = 'idle';
let talking = false;
let lastTs = 0;
let lastReactionTs = 0;
let lastSayTs = openedAt; // a reply from before the window opened stays unread
let lastHushTs = 0;

const speaker = createSpeaker({ engine, api, settings: () => settings, onDone: hush });

function hush() {
  if (!talking) return;
  talking = false;
  speaker.stop();
  engine.setAgentState(mood);
}

function applySettings(next) {
  settings = next;
  stage.style.opacity = next.opacity / 100;
  document.body.className = next.background;
  if (!next.speak) hush();
}

async function poll() {
  try {
    const s = JSON.parse(await api().state());
    applySettings(s.settings);
    if (s.hush > lastHushTs) { lastHushTs = s.hush; hush(); }
    if (s.ts && s.ts !== lastTs) {
      lastTs = s.ts;
      mood = s.state;
      if (mood !== 'idle') engine.wake();
      if (!talking) engine.setAgentState(mood);
      if (s.reaction && s.reaction.ts !== lastReactionTs) {
        lastReactionTs = s.reaction.ts;
        engine.triggerReaction(s.reaction.name, s.reaction.ms || 2500, 0.8);
      }
    }
    if (s.say && s.say.ts > lastSayTs) {
      lastSayTs = s.say.ts;
      if (settings.speak) {
        talking = true;
        engine.setAgentState('speaking');
        void speaker.say(s.say.text).catch(hush);
      }
    }
  } catch { /* the window is starting or closing */ }
  setTimeout(poll, 250);
}

let press = null;
canvas.addEventListener('pointerdown', e => {
  if (e.button === 0) press = { x: e.clientX, y: e.clientY };
  hush(); // a click also quiets her
});
window.addEventListener('pointermove', e => {
  if (!press || !(e.buttons & 1)) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) { press = null; api()?.drag(); }
});
window.addEventListener('pointerup', () => { press = null; });
window.addEventListener('wheel', e => { e.preventDefault(); api()?.zoom(-e.deltaY); }, { passive: false });
window.addEventListener('contextmenu', e => { e.preventDefault(); api()?.open_settings(); });

engine.loadUrl('./model.vrm', 'pane-pal').then(() => {
  engine.setSettings({}, true);
  poll();
});
