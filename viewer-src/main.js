// The pane-pal window: hermes-avatar's live VRM engine, driven by the state the mod writes.
import { createVrmEngine } from './vrm-engine.js';

const canvas = document.getElementById('c');
const engine = createVrmEngine({ canvas, container: document.getElementById('stage') });
engine.setSettings({
  background: 'transparent', exposure: 1.0, camera_distance: 1.9, camera_y_offset: -0.1,
  idle_sleep_enabled: true, idle_sleep_delay_s: 180, idle_sleep_snore: false,
  look_at_cursor: true, click_interactions: true, vfx_enabled: true, idle_bored_face: true,
});

let lastTs = 0;
let lastReactionTs = 0;
async function readState() {
  const api = window.pywebview?.api;
  if (!api) return null;
  try { return JSON.parse(await api.state()); } catch { return null; }
}

async function poll() {
  const s = await readState();
  if (s && s.ts !== lastTs) {
    lastTs = s.ts;
    if (s.state !== 'idle') engine.wake();
    engine.setAgentState(s.state === 'speaking' ? 'speaking' : s.state);
    if (s.reaction && s.reaction.ts !== lastReactionTs) {
      lastReactionTs = s.reaction.ts;
      engine.triggerReaction(s.reaction.name, s.reaction.ms || 2500, 0.8);
    }
  }
  setTimeout(poll, 250);
}

engine.loadUrl('./model.vrm', 'pane-pal').then(() => {
  engine.setSettings({}, true);
  poll();
});
