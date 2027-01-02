import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';
import { createAvatarVfx, createSnoreSynth } from './avatar-vfx.js';
import { createAsciiView } from './ascii-view.js';
import { createBlush, createEyebags } from './face-patches.js';
import { createProps, handout, squeeze } from './props.js';
import { fitHair } from './hair-colliders.js';

export const GESTURE_PRESETS = ['wave', 'bye', 'nod', 'perk', 'shake', 'shrug', 'startle', 'slump', 'bow', 'cheer', 'raise', 'ask', 'thumbs', 'laugh'];
const GESTURE_MS = { laugh: 1900, raise: 3000, ask: 3300, thumbs: 2600, wave: 2900, bye: 2800, nod: 1400, perk: 1700, shake: 1500, shrug: 2000, startle: 1500, slump: 3000, bow: 2100, cheer: 2200 };
// The face that goes with a state or a gesture: which one, and how much of it
const STATE_FACES = {
  thinking: ['relaxed', 0.25], planning: ['relaxed', 0.3], reading: ['relaxed', 0.12], searching: ['surprised', 0.18],
  working: ['surprised', 0.16], waiting: ['sad', 0.3], delegating: ['happy', 0.28], compacting: ['angry', 0.4],
};
const GESTURE_FACES = {
  raise: ['surprised', 0.3], ask: ['surprised', 0.22], thumbs: ['happy', 0.7], cheer: ['happy', 0.7], laugh: ['happy', 0.95],
  wave: ['happy', 0.6], bye: ['happy', 0.55], perk: ['surprised', 0.5], shrug: ['sad', 0.4], startle: ['surprised', 0.9], slump: ['sad', 0.85],
};

// The idle moves: how long each takes and how quickly she is in it. Quick in, then a calm action or a hold: that reads
// as sharp, while a slow start reads as sleepy.
const IDLE_MOVES = {
  glance: [2.4, 0.28], tilt: [2.5, 0.28], stretch: [3.9, 0.38], shift: [2.8, 0.45], hands: [3.2, 0.4], look_around: [3.4, 0.35],
  hair: [2.6, 0.34], neck: [4, 0.4], hips: [4.2, 0.4], lean: [3.2, 0.34], behind: [4.8, 0.45], hum: [5, 0.4],
};
const IDLE_ACTIONS = Object.keys(IDLE_MOVES);
const IDLE_FACES = { hum: ['happy', 0.5], lean: ['surprised', 0.2], stretch: ['relaxed', 0.35], neck: ['relaxed', 0.35] };
const EYES_SHUT = { hum: 0.9, neck: 0.85, stretch: 0.95 }; // and how far she closes her eyes for it

const ONE_ARM = new Set(['wave', 'bye', 'raise', 'ask', 'thumbs']);

// Textures a model brings to swap in, by the name its materials give them, and when to wear them
const SWAPS = { withoutLipstick: (s) => !s.lipstick_on, firstOutfit: (s) => s.outfit === 'v1', christmas: (s) => s.outfit === 'christmas' };

const HAT_ROOM = { up: 0.05, back: 1.1 };

export const DEFAULT_SETTINGS = {
  default_model: '',
  background: 'studio',
  background_color: '#111318',
  exposure: 1.05,
  // Lights circle her: turn 0 = in front, height 0 = level with her
  light_turn: 31,
  light_height: 43,
  light_strength: 1.45,
  light_color: '#ffffff',
  rim_turn: -138,
  rim_strength: 0.65,
  rim_color: '#8fb3ff',
  fill_strength: 1.15,
  fill_color: '#eef4ff',
  camera_distance: 1.25,
  camera_y_offset: 0.0,
  camera_x_offset: 0.0,
  camera_yaw: 0,
  camera_tilt: 0,
  camera_fov: 28,
  blush_on: true,
  blush: 35, // on her cheeks, percent
  cross_on: true, // the bundled models' pendant
  lipstick_on: true, // a face texture without it comes with the model
  outfit: 'v2', // 'v1' = the clothes of her first version, 'christmas' = Santa hat and red jumper; all in the model
  ascii: false, // drawn with terminal characters
  ascii_detail: 34, // rows of characters
  idle_breathing: true,
  idle_blink: true,
  idle_sway: true,
  idle_sleep_enabled: true,
  idle_sleep_delay_s: 30,
  idle_sleep_snore: true,
  idle_bored_face: true,
  tired_nights: true,
  anim_wake: false,
  anim_thinking: true,
  anim_working: true,
  anim_speaking: true,
  anim_listening: true,
  anim_planning: true,
  anim_reading: true,
  anim_searching: true,
  anim_waiting: true,
  anim_delegating: true,
  anim_compacting: true,
  anim_wave: true,
  anim_bye: true,
  anim_perk: true,
  anim_shrug: true,
  anim_startle: true,
  anim_slump: true,
  anim_nod: true,
  anim_shake: true,
  anim_bow: true,
  anim_cheer: true,
  anim_laugh: true,
  anim_glance: true,
  anim_look_around: true,
  anim_tilt: true,
  anim_stretch: true,
  anim_shift: true,
  anim_hands: true,
  anim_hair: true,
  anim_neck: true,
  anim_hips: true,
  anim_lean: true,
  anim_behind: true,
  anim_hum: true,
  anim_raise: true,
  anim_ask: true,
  anim_thumbs: true,
  vfx_enabled: true,
  look_at_cursor: true,
  click_interactions: true,
  relaxed_arms: true,
  default_expression: 'neutral',
  tts_enabled: true,
  tts_voice: 'azelma',
  tts_auto_language: true,
  tts_voice_en: 'edge:EmmaMultilingual',
  tts_voice_tr: 'edge:tr-Emel',
  tts_volume: 0.9,
  tts_speed: 1.0,
  tts_pitch: 0.0,
  tts_lip_scale: 0.85,
  tts_lip_gate: 0.095,
  tts_lip_smoothing: 0.45,
  tts_lip_attack: 18,
  tts_lip_release: 9.5,
  tts_lip_max_stack: 0.55,
  tts_speech_mode: 'smart',
  tts_auto_speak: true,
  tts_strip_code: true,
  emotion_enabled: true,
  emotion_model: 'qwen3.5:4b',
  emotion_intensity: 0.85,
  emotion_duration_s: 5.5,
  display_mode: 'pane',
  last_visible_mode: 'pane',
  overlay_x: 16,
  overlay_bottom: 28,
  overlay_width: 260,
  overlay_height: 340,
  appearance_overrides: {},
};

export const EXPRESSIONS = ['neutral', 'happy', 'relaxed', 'surprised', 'sad', 'angry'];

export function backgroundCss(settings) {
  if (settings.background === 'transparent') return 'transparent';
  if (settings.background === 'midnight') {
    return 'radial-gradient(circle at 50% 20%, #141826 0%, #090b10 75%)';
  }
  if (settings.background === 'solid') {
    return settings.background_color || '#111318';
  }
  return 'radial-gradient(circle at 50% 25%, #1d2230 0%, #111318 72%)';
}

const FPS = 60; // at most, however fast the screen is
const CALM_FPS = 30;

export function createVrmEngine({ canvas, container, onStatus, onFps, onInspect, onSleepChange, onAnimationChange, onInteraction } = {}) {
  const settings = { ...DEFAULT_SETTINGS };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = settings.exposure;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  camera.position.set(0, 1.42, 1.35);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 1.34, 0);
  controls.minDistance = 0.45;
  controls.maxDistance = 4.5;
  controls.update();

  // 3-point studio lighting
  const fillLight = new THREE.HemisphereLight(0xffffff, 0x262a38);
  const keyLight = new THREE.DirectionalLight();
  const rimLight = new THREE.DirectionalLight();
  scene.add(fillLight, keyLight, rimLight);

  function applyLights() {
    const aim = (light, turn, height) =>
      light.position.setFromSphericalCoords(3, THREE.MathUtils.degToRad(90 - height), THREE.MathUtils.degToRad(turn));
    aim(keyLight, settings.light_turn, settings.light_height);
    aim(rimLight, settings.rim_turn, 37);
    for (const [light, name] of [[keyLight, 'light'], [rimLight, 'rim'], [fillLight, 'fill']]) {
      light.intensity = settings[`${name}_strength`];
      light.color.set(settings[`${name}_color`]);
    }
  }
  applyLights();

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  let currentVrm = null;
  const eyebags = createEyebags(scene);
  const blush = createBlush(scene);
  const props = createProps(scene);
  let currentModelLabel = '';
  let spares = new Map(); // the textures to swap in, by their number in the model
  let painted = new Map(); // material -> the texture it came with
  const trackedMaterials = new Map();
  const trackedMeshes = new Map();
  const baseFrameTarget = new THREE.Vector3(0, 1.35, 0);
  let manualExpr = 'neutral';
  let reactionExpr = null;
  let reactionIntensity = 0.9;
  let reactionUntil = 0;
  let agentState = 'idle'; // a key of stateW
  let stateAge = 0; // seconds in it
  let listeningLevel = 0;
  let speakPulse = 0;
  let lipAa = 0;
  let lipIh = 0;
  let lipOu = 0;
  let lipTarget = { aa: 0, ih: 0, ou: 0, active: false };
  let mouthFallback = true;
  const exprWeights = {
    happy: 0,
    relaxed: 0,
    surprised: 0,
    sad: 0,
    angry: 0,
  };
  let mouthWeight = 0;

  // Blink state
  let blinkTimer = 2.4;
  let blinkPhase = 0;
  const BLINK_DURATION = 0.14;

  // Sleep behavior + anime VFX + procedural snore
  const vfx = createAvatarVfx(scene);
  const asciiView = createAsciiView({ canvas, container });
  const snoreSynth = createSnoreSynth();
  let idleElapsed = 0;
  let forcedSleep = false;
  let sleepWeight = 0;
  let isSleeping = false;
  let snoreTimer = 0.6;
  let audioMuted = false;
  let audioVolume = settings.tts_volume ?? 0.9;

  function setSleepingFlag(next) {
    if (next === isSleeping) return;
    isSleeping = next;
    if (!next) snoreSynth.stop();
    onSleepChange?.(next);
  }

  function wakeUp() {
    idleElapsed = 0;
    forcedSleep = false;
    snoreSynth.stop();
    // Deeply asleep -> stretch + yawn on the way up (a gesture started right after overrides it)
    if (settings.anim_wake && sleepWeight > 0.6 && !activeGesture && !currentAction) {
      activeGesture = { name: 'wake', startedAt: performance.now(), durationMs: 1900 };
    }
    if (isSleeping) setSleepingFlag(false);
  }

  // Cursor lookAt target + raycaster for click interactions (headpat / poke)
  const lookTarget = new THREE.Object3D();
  lookTarget.position.set(0, 1.45, 2.0);
  scene.add(lookTarget);
  let targetGazeX = 0;
  let targetGazeY = 0;
  let gazeX = 0;
  let gazeY = 0;
  const raycaster = new THREE.Raycaster();
  const ndcPointer = new THREE.Vector2();
  const tmpHeadPos = new THREE.Vector3();
  const tmpCamRight = new THREE.Vector3();
  const tmpCamUp = new THREE.Vector3();
  const tmpCamFwd = new THREE.Vector3();
  let pointerDownInfo = null;
  let pokeTimestamps = [];

  // VRMA AnimationMixer + built-in procedural gesture state
  const vrmaLoader = new GLTFLoader();
  vrmaLoader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  let mixer = null;
  let currentAction = null;
  let activeAnimationName = '';
  let activeGesture = null; // { name, startedAt, durationMs }

  function setActiveAnim(name) {
    const next = name || '';
    if (next === activeAnimationName) return;
    activeAnimationName = next;
    onAnimationChange?.(next);
  }

  function stopAnimation() {
    if (currentAction) {
      try {
        currentAction.fadeOut(0.2);
        currentAction.stop();
      } catch {
        // ignore
      }
      currentAction = null;
    }
    activeGesture = null;
    setActiveAnim('');
  }

  function playGesture(name, durationMs = 2200) {
    const clean = String(name || '').trim().toLowerCase();
    if (!clean || clean === 'stop' || clean === 'none') {
      stopAnimation();
      return;
    }
    wakeUp();
    if (currentAction) {
      currentAction.stop();
      currentAction = null;
    }
    const dur = GESTURE_MS[clean] ?? durationMs;
    activeGesture = { name: clean, startedAt: performance.now(), durationMs: dur };
    if (blinkPhase === 0) blinkTimer = 0;
    setActiveAnim(clean);
  }

  async function playVrmaBuffer(buffer, name = 'animation.vrma', { loop = false } = {}) {
    if (!currentVrm || !mixer) return false;
    wakeUp();
    activeGesture = null;
    const gltf = await new Promise((resolve, reject) => {
      vrmaLoader.parse(buffer, '', resolve, reject);
    });
    if (disposed || !currentVrm || !mixer) return false;
    const vrmAnim = gltf.userData?.vrmAnimations?.[0];
    if (!vrmAnim) throw new Error('File does not contain a VRM animation');
    const clip = createVRMAnimationClip(vrmAnim, currentVrm);
    if (currentAction) {
      currentAction.fadeOut(0.2);
    }
    const action = mixer.clipAction(clip);
    action.reset();
    action.clampWhenFinished = !loop;
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.fadeIn(0.2).play();
    currentAction = action;
    setActiveAnim(name);
    return true;
  }

  function triggerHeadpat() {
    wakeUp();
    reactionExpr = 'happy';
    reactionIntensity = 1.0;
    reactionUntil = performance.now() + 3600;
    playGesture('nod', 1500);
    onInteraction?.('headpat');
  }

  function triggerPoke() {
    wakeUp();
    const now = performance.now();
    pokeTimestamps = pokeTimestamps.filter((ts) => now - ts < 6500);
    pokeTimestamps.push(now);
    if (pokeTimestamps.length >= 3) {
      pokeTimestamps = [];
      reactionExpr = 'angry';
      reactionIntensity = 0.95;
      reactionUntil = now + 4500;
      playGesture('shake', 1400);
      onInteraction?.('poke-angry');
    } else {
      reactionExpr = 'surprised';
      reactionIntensity = 0.9;
      reactionUntil = now + 2600;
      onInteraction?.('poke');
    }
  }

  function handleWindowPointerMove(e) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    targetGazeX = Math.max(-1.2, Math.min(1.2, nx));
    targetGazeY = Math.max(-1.0, Math.min(1.0, ny));
  }
  window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });

  function handleCanvasPointerDown(e) {
    pointerDownInfo = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (isSleeping || forcedSleep || sleepWeight > 0.15) {
      wakeUp();
    } else {
      idleElapsed = 0;
    }
  }

  function handleCanvasPointerUp(e) {
    const down = pointerDownInfo;
    pointerDownInfo = null;
    if (!down || !settings.click_interactions || !currentVrm || !canvas) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (Math.hypot(dx, dy) > 6 || performance.now() - down.t > 380) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    ndcPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndcPointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    raycaster.setFromCamera(ndcPointer, camera);
    const hits = raycaster.intersectObject(currentVrm.scene, true).filter((h) => h.object.visible);
    if (!hits.length) return;
    const headBone = currentVrm.humanoid?.getNormalizedBoneNode('head');
    if (headBone) {
      headBone.getWorldPosition(tmpHeadPos);
      if (hits[0].point.y >= tmpHeadPos.y + 0.04) {
        triggerHeadpat();
      } else {
        triggerPoke();
      }
    } else {
      triggerHeadpat();
    }
  }
  canvas?.addEventListener('pointerdown', handleCanvasPointerDown);
  canvas?.addEventListener('pointerup', handleCanvasPointerUp);

  let disposed = false;
  let rafId = 0;
  const clock = new THREE.Clock();
  let elapsed = 0;
  let frames = 0;
  let fpsAccum = 0;
  let drawnAt = 0; // when the last picture was due

  function resize() {
    if (disposed || !container) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const ro = new ResizeObserver(resize);
  if (container) ro.observe(container);
  resize();

  // A model can bring the Christmas outfit as meshes whose names start with Xmas_
  const festive = () => settings.outfit === 'christmas' && [...trackedMeshes.keys()].some((key) => key.startsWith('Xmas_'));

  function applyCameraFraming() {
    const hat = festive(); // a bit higher and further back, so the tall hat fits
    const targetY = baseFrameTarget.y + settings.camera_y_offset + (hat ? HAT_ROOM.up : 0);
    const yaw = THREE.MathUtils.degToRad(settings.camera_yaw);
    const tilt = THREE.MathUtils.degToRad(settings.camera_tilt);
    const side = settings.camera_x_offset;
    const x = baseFrameTarget.x + Math.cos(yaw) * side;
    const z = baseFrameTarget.z - Math.sin(yaw) * side;
    const d = settings.camera_distance * (hat ? HAT_ROOM.back : 1);
    controls.target.set(x, targetY, z);
    camera.position.set(
      x + Math.sin(yaw) * Math.cos(tilt) * d,
      targetY + 0.06 + Math.sin(tilt) * d,
      z + Math.cos(yaw) * Math.cos(tilt) * d
    );
    camera.fov = settings.camera_fov;
    camera.updateProjectionMatrix();
    controls.update();
  }

  function frameAvatar(vrm) {
    const head = vrm.humanoid?.getNormalizedBoneNode('head');
    const chest =
      vrm.humanoid?.getNormalizedBoneNode('upperChest') ||
      vrm.humanoid?.getNormalizedBoneNode('chest');
    const targetPos = new THREE.Vector3(0, 1.35, 0);
    if (head) {
      head.getWorldPosition(targetPos);
      if (chest) {
        const chestPos = new THREE.Vector3();
        chest.getWorldPosition(chestPos);
        targetPos.y = THREE.MathUtils.lerp(chestPos.y, targetPos.y, 0.65);
      }
    }
    baseFrameTarget.copy(targetPos);
    applyCameraFraming();
  }

  function classifyMaterialCategory(name) {
    const s = String(name || '').toLowerCase();
    if (/(eye|iris|pupil|lash|brow|sclera|highlight)/.test(s)) return 'eye';
    if (/(hair|ahoge|bangs|ponytail|twin)/.test(s)) return 'hair';
    if (/(skin|face|body|head|ear|neck|hand|arm|leg)/.test(s)) return 'skin';
    if (/(cloth|top|shirt|tshirt|jacket|coat|hoodie|dress|skirt|pant|bottom|shoe|boot|sock|tie|ribbon|hat|cap|glass|acc|outfit|wear|suit)/.test(s)) return 'outfit';
    return 'other';
  }

  function inspectCurrentVrm(vrm, label) {
    trackedMaterials.clear();
    trackedMeshes.clear();
    currentModelLabel = label || '';
    if (!vrm?.scene) {
      onInspect?.({ model: '', materials: [], meshes: [] });
      return;
    }
    const seenMats = new Set();
    let matIdx = 0;
    let meshIdx = 0;
    vrm.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const rawMeshName = (obj.name || '').trim() || `Mesh_${meshIdx + 1}`;
      let meshKey = rawMeshName;
      let suffix = 2;
      while (trackedMeshes.has(meshKey)) {
        meshKey = `${rawMeshName} (${suffix++})`;
      }
      trackedMeshes.set(meshKey, {
        key: meshKey,
        name: rawMeshName,
        mesh: obj,
        origVisible: obj.visible !== false,
      });
      meshIdx += 1;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || seenMats.has(mat)) continue;
        seenMats.add(mat);
        const rawName = (mat.name || '').trim() || `${rawMeshName}_mat_${matIdx + 1}`;
        matIdx += 1;
        const key = rawName;
        const origColor = mat.color?.isColor ? mat.color.clone() : null;
        const origShade = mat.shadeColorFactor?.isColor ? mat.shadeColorFactor.clone() : null;
        if (!trackedMaterials.has(key)) {
          trackedMaterials.set(key, {
            key,
            name: rawName,
            category: classifyMaterialCategory(rawName),
            defaultColorHex: origColor ? `#${origColor.getHexString()}` : '#ffffff',
            instances: [],
          });
        }
        trackedMaterials.get(key).instances.push({ mat, origColor, origShade });
      }
    });
    onInspect?.(getAppearanceInfo());
  }

  function getAppearanceInfo() {
    const order = { eye: 0, hair: 1, skin: 2, outfit: 3, other: 4 };
    const materials = Array.from(trackedMaterials.values())
      .map((m) => ({
        key: m.key,
        name: m.name,
        category: m.category,
        defaultColor: m.defaultColorHex,
      }))
      .sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9) || a.name.localeCompare(b.name));
    const meshes = Array.from(trackedMeshes.values()).map((m) => ({
      key: m.key,
      name: m.name,
      visible: m.mesh.visible,
    }));
    return { model: currentModelLabel, materials, meshes };
  }

  function applyAppearanceOverrides() {
    if (!currentVrm) return;
    const ov = (settings.appearance_overrides && currentModelLabel)
      ? settings.appearance_overrides[currentModelLabel]
      : null;
    const matOverrides = ov?.materials || {};
    const hiddenSet = new Set(Array.isArray(ov?.hidden_meshes) ? ov.hidden_meshes : []);

    for (const [key, entry] of trackedMaterials.entries()) {
      const hex = matOverrides[key];
      const hasHex = typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex);
      for (const inst of entry.instances) {
        const { mat, origColor, origShade } = inst;
        if (hasHex && mat.color?.isColor) {
          const targetCol = new THREE.Color(hex);
          mat.color.copy(targetCol);
          if (mat.shadeColorFactor?.isColor) {
            if (origColor && origShade && (origColor.r + origColor.g + origColor.b) > 0.08) {
              mat.shadeColorFactor.setRGB(
                Math.min(1, (origShade.r / Math.max(0.05, origColor.r)) * targetCol.r),
                Math.min(1, (origShade.g / Math.max(0.05, origColor.g)) * targetCol.g),
                Math.min(1, (origShade.b / Math.max(0.05, origColor.b)) * targetCol.b)
              );
            } else {
              mat.shadeColorFactor.copy(targetCol).multiplyScalar(0.72);
            }
          }
          mat.needsUpdate = true;
        } else {
          if (origColor && mat.color?.isColor) mat.color.copy(origColor);
          if (origShade && mat.shadeColorFactor?.isColor) mat.shadeColorFactor.copy(origShade);
        }
      }
    }

    const christmas = festive();
    for (const [key, entry] of trackedMeshes.entries()) {
      const off = hiddenSet.has(key) || (key.startsWith('Xmas_') && !christmas)
        || (key.startsWith('Cross_Pendant') && (!settings.cross_on || christmas)); // the bell hangs in its place
      entry.mesh.visible = off ? false : entry.origVisible;
    }

    for (const { instances } of trackedMaterials.values()) {
      for (const { mat } of instances) {
        const own = Object.keys(SWAPS).filter((name) => spares.has(mat.userData[name]));
        if (!own.length) continue;
        if (!painted.has(mat)) painted.set(mat, mat.map);
        const worn = own.find((name) => SWAPS[name](settings));
        mat.map = mat.shadeMultiplyTexture = worn ? spares.get(mat.userData[worn]) : painted.get(mat);
      }
    }
  }

  async function findSpares(gltf) {
    const found = new Map();
    for (const { extras } of gltf.parser.json.materials ?? []) {
      for (const at of Object.keys(SWAPS).map((name) => extras?.[name]).filter(Number.isInteger)) {
        const texture = await gltf.parser.getDependency('texture', at);
        if (!texture) continue;
        texture.colorSpace = THREE.SRGBColorSpace;
        found.set(at, texture);
      }
    }
    return found;
  }

  function mountGltf(gltf, label, found, bundled) {
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('File is not a valid VRM');

    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);

    if (currentVrm) {
      scene.remove(currentVrm.scene);
      VRMUtils.deepDispose(currentVrm.scene);
      for (const texture of [...spares.values(), ...painted.values()]) texture?.dispose();
    }
    spares = found;
    painted = new Map();

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
    });

    scene.add(vrm.scene);
    currentVrm = vrm;
    stopAnimation();
    if (bundled) fitHair(vrm);
    mixer = new THREE.AnimationMixer(vrm.scene);
    mixer.addEventListener('finished', () => {
      currentAction = null;
      setActiveAnim('');
    });
    if (vrm.lookAt) {
      vrm.lookAt.target = lookTarget;
    }
    inspectCurrentVrm(vrm, label);
    applyAppearanceOverrides();
    hipRest = vrm.humanoid?.getNormalizedBoneNode('hips')?.position.clone() ?? null;
    carried = null;
    applyPose(vrm, 0);
    vrm.update(0);
    frameAvatar(vrm);
    eyebags.fit(vrm);
    blush.fit(vrm);
    props.fit(vrm);
    findTiredShapes(vrm);

    const ver = vrm.meta?.metaVersion === '1' ? 'VRM 1.0' : 'VRM 0.x';
    const title = vrm.meta?.name || vrm.meta?.title || label;
    onStatus?.('ready', `${title} (${ver})`);
    return { title, ver };
  }

  async function loadUrl(url, label = 'avatar.vrm', { bundled = false } = {}) {
    onStatus?.('loading', `Loading ${label}...`);
    try {
      const gltf = await loader.loadAsync(url);
      const found = await findSpares(gltf);
      if (disposed) return null;
      return mountGltf(gltf, label, found, bundled);
    } catch (err) {
      console.error('[hermes-avatar] VRM load error:', err);
      onStatus?.('error', `Load failed: ${err.message}`);
      throw err;
    }
  }

  async function loadArrayBuffer(buffer, label = 'avatar.vrm') {
    onStatus?.('loading', `Loading ${label}...`);
    try {
      const gltf = await new Promise((resolve, reject) => {
        loader.parse(buffer, '', resolve, reject);
      });
      const found = await findSpares(gltf);
      if (disposed) return null;
      return mountGltf(gltf, label, found);
    } catch (err) {
      console.error('[hermes-avatar] VRM parse error:', err);
      onStatus?.('error', `Load failed: ${err.message}`);
      throw err;
    }
  }

  // --- Procedural motion system ----------------------------------------------
  // Every agent state has a blend weight eased toward 0/1, so switching states
  // flows instead of snapping. Pose = relaxed base + organic idle layer +
  // weighted state layers, then reactions/gaze/gestures, then the sleep pose
  // blended over everything by sleepWeight.
  // Forward bend signs for the normalized rig (avatar faces +Z).
  const ARM_FWD = -1; // upperArm.rotation.x that swings the arm forward
  const L_ELBOW = -1; // leftLowerArm.rotation.y that bends the forearm forward
  const R_ELBOW = 1; // rightLowerArm.rotation.y that bends the forearm forward
  const L_INWARD = -1; // leftUpperArm.rotation.y that twists a bent forearm across the body
  const R_INWARD = 1; // rightUpperArm.rotation.y, same
  const PRONATE = 1.3; // lowerArm.rotation.x (YZX order) turning a forward forearm palm-down, both sides
  // hand.rotation.z flexes the fingers down: +z right hand, -z left hand
  const POSE_KEYS = [
    'spineX', 'spineY', 'spineZ', 'chestX', 'chestY', 'chestZ',
    'neckX', 'neckY', 'neckZ', 'headX', 'headY', 'headZ',
    'lShZ', 'rShZ', 'lUpX', 'lUpY', 'lUpZ', 'rUpX', 'rUpY', 'rUpZ',
    'lLoX', 'lLoY', 'lLoZ', 'rLoX', 'rLoY', 'rLoZ', 'lHandX', 'lHandZ', 'rHandX', 'rHandY', 'rHandZ',
    'lShY', 'rShY', 'hipX', 'hipUp', 'hipY', 'hipZ', // hips: moved aside and up (meters), turned and tipped
    'lPoint', 'rPoint', 'lThumb', 'rThumb', // 1 = that finger sticks out of the fist
    'lCurl', 'rCurl', // finger curl 0 = flat .. 1 = fist
    'lOver', 'rOver', 'lRaise', 'rRaise', // thumb: swung over the palm, and lifted off it (radians)
  ];
  const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const envelope = (age, dur, fadeIn, fadeOut) =>
    Math.min(smooth01(age / fadeIn), smooth01((dur - age) / fadeOut));
  // Layered incommensurate sines: cheap organic noise in about [-1, 1]
  const wob = (t, s) =>
    Math.sin(t * 0.71 + s) * 0.5 + Math.sin(t * 1.33 + s * 2.1) * 0.3 + Math.sin(t * 2.17 + s * 3.7) * 0.2;

  /** A step of a spring towards `goal`: it starts and lands softly, and with `damp` below 1 goes a little past it first. */
  function spring(s, goal, speed, damp, dt) {
    for (let left = dt; left > 0; left -= 1 / 60) {
      const step = Math.min(left, 1 / 60);
      s.v += ((goal - s.x) * speed * speed - 2 * damp * speed * s.v) * step;
      s.x += s.v * step;
    }
    return s.x;
  }

  // How much she is in each state. Her eyes, head and back go first (leadW), her arms follow (stateW).
  const stateW = {
    idle: 1, peeking: 0, listening: 0, thinking: 0, planning: 0, reading: 0, searching: 0, working: 0, waiting: 0, delegating: 0, compacting: 0, speaking: 0,
  };
  const leadW = { ...stateW };
  const stateS = Object.fromEntries(Object.entries(stateW).map(([name, x]) => [name, { lead: { x, v: 0 }, arms: { x, v: 0 } }]));
  const feltS = Object.fromEntries(Object.keys(exprWeights).map((name) => [name, { x: 0, v: 0 }])); // how much a reaction bends her
  const stance = { x: 0.6, v: 0 }; // the leg she stands on: -1 her right, 1 her left
  let stanceGoal = 0.6;
  let stanceTimer = 9;
  const shy = { x: 0, v: 0 }; // leaning out of the mouse's way
  let shyGoal = 0;
  // Her head does not drift: it turns a little, stays there, and turns again
  const aim = { yaw: { x: 0, v: 0, to: 0 }, pitch: { x: 0, v: 0, to: 0 }, tilt: { x: 0, v: 0, to: 0 } };
  let aimTimer = 1;
  // What her arms do while they have nothing to do: together in front of her, one holding the other, or at her sides (none)
  const rests = { together: { x: 1, v: 0 }, hold: { x: 0, v: 0 } };
  let restGoal = 'together';
  let headGazeX = 0; // the head turns after the eyes
  let headGazeY = 0;
  let hipRest = null;
  // What she showed last, so that one move cut short by another flows into it
  const shown = {};
  let shownGesture = null;
  let shownIdle = null;
  let carried = null; // { age, by: how far each joint was off when the move changed }
  let idleAction = null; // { name, age, dur, side }
  let idleActionW = 0;
  let idleActionTimer = 5 + Math.random() * 5;
  let thinkSide = 1;
  let thinkSideW = 1;
  let thinkSwapTimer = 4;
  let workGlance = null; // { age, dur }
  let workGlanceW = 0;
  let workGlanceTimer = 3.5;
  let sleepJerk = 0;
  let sleepJerkPeriod = 10;
  let sleepJerkTimer = 10;
  let gestureEnv = 0;
  let boredW = 0; // half-lidded, slightly droopy idle face
  // Tired from midnight to 6 in the morning, by this computer's clock
  let tiredW = 0;
  let tiredPreviewUntil = 0;
  let nod = 0; // 0 = head up .. 1 = nodded off for a moment
  let yawnW = 0;
  let lidW = 0;
  // Worried brows and a small mouth: VRoid face shapes that no expression of their own reaches
  const TIRED_SHAPES = { Fcl_BRW_Sorrow: 0.35, Fcl_MTH_Small: 0.4 };
  let tiredShapes = []; // [{ mesh, i, name, added }]
  let tiredFaceW = 0;
  function findTiredShapes(vrm) {
    tiredShapes = [];
    vrm.scene.traverse((o) => {
      for (const [key, i] of Object.entries(o.morphTargetDictionary || {})) {
        const name = Object.keys(TIRED_SHAPES).find((n) => key.endsWith(n));
        if (name) tiredShapes.push({ mesh: o, i, name, added: 0 });
      }
    });
  }
  function moveTiredShapes(w) {
    const closed = 1 - Math.min(1, (lipAa + lipIh + lipOu) * 4); // moving lips keep their own shape
    for (const s of tiredShapes) {
      const next = w * TIRED_SHAPES[s.name] * (s.name === 'Fcl_MTH_Small' ? closed : 1);
      s.mesh.morphTargetInfluences[s.i] += next - s.added;
      s.added = next;
    }
  }
  let tiredAct = null; // { name: 'nod' | 'yawn', age, dur }
  let tiredActTimer = 5;

  function updateTired(dt) {
    const late = (settings.tired_nights && new Date().getHours() < 6) || performance.now() < tiredPreviewUntil;
    tiredW += ((late ? 1 : 0) - tiredW) * Math.min(1, dt * 0.8);
    if (tiredW < 0.002 && !late) tiredW = 0;
    const calm = tiredW > 0.5 && agentState === 'idle' && !lipTarget.active && !activeGesture && !currentAction &&
      !reactionExpr && sleepWeight < 0.05;
    let nodGoal = 0;
    let yawnGoal = 0;
    if (!calm) tiredAct = null;
    else if (!tiredAct) {
      tiredActTimer -= dt;
      if (tiredActTimer <= 0) {
        const name = Math.random() < 0.5 ? 'yawn' : 'nod';
        tiredAct = { name, age: 0, dur: name === 'yawn' ? 3.4 : 4.2 };
        tiredActTimer = 10 + Math.random() * 14;
      }
    } else {
      tiredAct.age += dt;
      const p = tiredAct.age / tiredAct.dur;
      if (p >= 1) tiredAct = null;
      // The head sinks slowly, then she catches herself
      else if (tiredAct.name === 'nod') nodGoal = p < 0.8 ? smooth01(p / 0.75) : 0;
      else yawnGoal = envelope(tiredAct.age, tiredAct.dur, 1.1, 0.9);
    }
    nod += (nodGoal - nod) * Math.min(1, dt * (nodGoal < nod ? 11 : 6));
    yawnW += (yawnGoal - yawnW) * Math.min(1, dt * 8);
  }

  let lastMoves = [];
  function startIdle(name, side) {
    idleAction = { name, age: 0, dur: IDLE_MOVES[name][0] * (0.9 + Math.random() * 0.2), side };
    lastMoves = [name, ...lastMoves].slice(0, 4);
    if (blinkPhase === 0) blinkTimer = 0;
    if (name === 'shift') { stanceGoal = side; stanceTimer = 12; }
  }

  function updateMotion(dt) {
    stateAge += dt;
    const reactionActive = Boolean(reactionExpr && performance.now() < reactionUntil);
    for (const [s, { lead, arms }] of Object.entries(stateS)) {
      const goal = agentState === s && settings[`anim_${s}`] !== false ? 1 : 0;
      leadW[s] = spring(lead, goal, 12, 0.95, dt);
      stateW[s] = spring(arms, goal, 8.5, 0.8, dt);
    }
    for (const [name, felt] of Object.entries(feltS)) {
      spring(felt, reactionActive && reactionExpr === name ? Math.max(0.25, Math.min(1, reactionIntensity)) : 0, 9, 0.8, dt);
    }
    spring(shy, shyGoal, 9, 0.7, dt);

    // Nobody stands on both legs for long
    stanceTimer -= dt;
    if (stanceTimer <= 0) {
      stanceGoal = -Math.sign(stanceGoal) * (0.5 + Math.random() * 0.5);
      stanceTimer = 8 + Math.random() * 12;
      const roll = Math.random();
      restGoal = roll < 0.55 ? 'together' : roll < 0.8 ? 'hold' : 'sides';
    }
    // An arm that is up for something else is not there to hold
    const rest = !settings.idle_sway ? 'sides' : restGoal === 'hold' && (ONE_ARM.has(activeGesture?.name) || idleAction?.name === 'hair') ? 'together' : restGoal;
    for (const [name, s] of Object.entries(rests)) spring(s, rest === name ? 1 : 0, 6.5, 0.85, dt);
    aimTimer -= dt;
    if (aimTimer <= 0) {
      aimTimer = 1.1 + Math.random() * 2.8;
      const far = Math.random() < 0.3 ? 0 : agentState === 'idle' ? 1 : 0.4; // now and then straight again
      aim.yaw.to = (Math.random() - 0.5) * 0.3 * far;
      aim.pitch.to = (Math.random() - 0.5) * 0.11 * far;
      aim.tilt.to = (Math.random() - 0.5) * 0.2 * far;
    }
    for (const part of Object.values(aim)) spring(part, settings.idle_sway ? part.to : 0, 11, 0.85, dt);
    spring(stance, settings.idle_sway && !isSleeping ? stanceGoal : 0, 3, 0.9, dt);

    // Idle fidgets: one small action every 6-13 s while nothing else is going on
    const calm =
      agentState === 'idle' && !activeGesture && !reactionActive && sleepWeight < 0.05 && settings.idle_sway;
    if (idleAction) {
      idleAction.age += dt;
      const soft = IDLE_MOVES[idleAction.name][1];
      const env = envelope(idleAction.age, idleAction.dur, soft, soft * 1.3);
      const playing = calm && settings[`anim_${idleAction.name}`];
      idleActionW = playing ? env : Math.max(0, idleActionW - dt * 3);
      if (idleAction.age >= idleAction.dur || (!playing && idleActionW <= 0)) {
        idleAction = null;
        idleActionW = 0;
        idleActionTimer = 6 + Math.random() * 7;
      }
    } else if (calm) {
      idleActionTimer -= dt;
      if (idleActionTimer <= 0) {
        const enabled = IDLE_ACTIONS.filter((a) => settings[`anim_${a}`]);
        const fresh = enabled.filter((a) => !lastMoves.includes(a)); // not one she just made
        const name = (fresh.length ? fresh : enabled)[Math.floor(Math.random() * (fresh.length || enabled.length))];
        if (name) startIdle(name, Math.random() < 0.5 ? -1 : 1);
      }
    }

    // Thinking: switch the pondering side now and then
    thinkSwapTimer -= dt;
    if (thinkSwapTimer <= 0) {
      thinkSide *= -1;
      thinkSwapTimer = 4 + Math.random() * 3;
    }
    thinkSideW += (thinkSide - thinkSideW) * Math.min(1, dt * 1.1);

    // Working: glance up from the "keyboard" every few seconds
    if (workGlance) {
      workGlance.age += dt;
      workGlanceW = envelope(workGlance.age, workGlance.dur, 0.25, 0.35);
      if (workGlance.age >= workGlance.dur) {
        workGlance = null;
        workGlanceW = 0;
      }
    } else if (stateW.working > 0.5) {
      workGlanceTimer -= dt;
      if (workGlanceTimer <= 0) {
        workGlance = { age: 0, dur: 1.1 + Math.random() * 0.6 };
        workGlanceTimer = 3.5 + Math.random() * 4;
      }
    }

    // Sleep: head sinks slowly, then a small nodding-off jerk resets it
    sleepJerk = Math.max(0, sleepJerk - dt * 2.2);
    if (isSleeping) {
      sleepJerkTimer -= dt;
      if (sleepJerkTimer <= 0) {
        sleepJerk = 1;
        sleepJerkPeriod = 9 + Math.random() * 7;
        sleepJerkTimer = sleepJerkPeriod;
      }
    } else {
      sleepJerkTimer = sleepJerkPeriod;
    }
  }

  // Finger curl, ported from MoneyPrinterTurbo vrm_avatar scene.js (spec.hands 'relaxed').
  // Fingers point along +X (left) / -X (right) in the normalized rig, so curling is a roll about
  // Z. Each finger curls a bit more than the one before it (index -> little) and drifts on its
  // own, so a hand at rest never sits flat and open.
  const FINGERS = ['Index', 'Middle', 'Ring', 'Little'];
  // A curl below 0 keeps the fingers flat; `over` swings the thumb above the palm, `raise` lifts it by what lies there.
  function curlHand(bone, side, P, t) {
    const sgn = side === 'left' ? -1 : 1;
    const [curl, over, raise, point, out] = ['Curl', 'Over', 'Raise', 'Point', 'Thumb'].map((key) => P[side[0] + key]);
    const c0 = Math.max(0, Math.min(1, curl)) * (1 - out);
    const base = Math.min(1, curl);
    FINGERS.forEach((f, k) => {
      const drift = 0.06 * Math.sin(t * (0.9 + k * 0.23) + k * 1.7 + (side === 'left' ? 0 : 2.4));
      const c = Math.max(0, Math.min(1, base + (k - 1) * 0.08 + drift)) * (k ? 1 : 1 - point);
      const spread = (k - 1.5) * 0.04 * (1 - c);
      const pr = bone(`${side}${f}Proximal`);
      const im = bone(`${side}${f}Intermediate`);
      const di = bone(`${side}${f}Distal`);
      if (pr) pr.rotation.set(0, spread, sgn * c * (1.15 + k * 0.05));
      if (im) im.rotation.set(0, 0, sgn * c * 1.35);
      if (di) di.rotation.set(0, 0, sgn * c * 0.9);
    });
    const tm = bone(`${side}ThumbMetacarpal`);
    const tp = bone(`${side}ThumbProximal`);
    const td = bone(`${side}ThumbDistal`);
    if (tm) tm.rotation.set(raise, sgn * (-0.35 * c0 - over + 0.35 * out), sgn * (0.2 * c0 - 0.5 * out), 'YXZ');
    if (tp) tp.rotation.set(0, sgn * -0.45 * c0, 0);
    if (td) td.rotation.set(0, sgn * -0.4 * c0, 0);
  }

  function applyPose(vrm, t) {
    const h = vrm.humanoid;
    if (!h) return;
    const bone = (n) => h.getNormalizedBoneNode(n);

    const awake = 1 - sleepWeight;
    const swayOn = settings.idle_sway ? 1 : 0;
    const armsOn = settings.relaxed_arms ? 1 : 0;
    // In goes quicker than out, and no breath is as deep as the last
    const breath = settings.idle_breathing ? Math.sin(t * 1.7 - 0.45 * Math.cos(t * 1.7)) * (1 + 0.3 * wob(t * 0.23, 8)) : 0;
    const P = {};
    for (const key of POSE_KEYS) P[key] = 0;
    const mix = (key, target, w) => {
      P[key] += (target - P[key]) * w;
    };

    // Relaxed base: arms close to the body, elbows softly bent forward
    P.lUpZ = -1.24 * armsOn;
    P.rUpZ = 1.24 * armsOn;
    P.lCurl = 0.5 + wob(t * 0.5, 3) * 0.1 * swayOn;
    P.rCurl = 0.52 + wob(t * 0.45, 12) * 0.1 * swayOn;
    P.lHandZ = (-0.06 + wob(t * 0.37, 6) * 0.05 * swayOn) * armsOn;
    P.rHandZ = (0.06 + wob(t * 0.34, 14) * 0.05 * swayOn) * armsOn;
    P.lUpX = 0.04 * ARM_FWD * armsOn;
    P.rUpX = 0.04 * ARM_FWD * armsOn;
    P.lLoY = 0.22 * L_ELBOW * armsOn;
    P.rLoY = 0.22 * R_ELBOW * armsOn;

    // Organic idle layer: breathing through chest and shoulders, weight shift, drift
    P.chestX += breath * 0.02;
    P.spineX += breath * 0.01;
    P.lShZ += breath * 0.02;
    P.rShZ -= breath * 0.02;
    P.lUpZ += breath * 0.012 * armsOn;
    P.rUpZ -= breath * 0.012 * armsOn;
    const shift = wob(t * 0.32, 1) * swayOn;
    P.spineZ += shift * 0.028;
    P.chestZ -= shift * 0.012;
    P.neckZ += aim.tilt.x;
    P.spineY += wob(t * 0.21, 9) * 0.03 * swayOn;
    P.neckY += aim.yaw.x;
    P.headX += aim.pitch.x + wob(t * 0.31, 7) * 0.006 * swayOn;
    P.lUpX += wob(t * 0.4, 2) * 0.025 * swayOn * armsOn;
    P.rUpX += wob(t * 0.4, 5) * 0.025 * swayOn * armsOn;
    // On one leg the hips go over it and tip, and her back bends the other way to keep her head level
    const leg = stance.x * (1 - sleepWeight);
    P.hipX += 0.02 * leg + shift * 0.004;
    P.hipZ += 0.05 * leg;
    P.hipY += 0.05 * leg;
    P.spineZ -= 0.03 * leg;
    P.chestZ -= 0.035 * leg;
    P.neckZ += 0.02 * leg;
    P.spineY -= 0.04 * leg;
    P.lUpX -= 0.05 * leg * ARM_FWD * armsOn; // the arm on that side hangs a little further back
    P.rUpX += 0.05 * leg * ARM_FWD * armsOn;

    /** Both arms, or one, in a pose: the same numbers mean the same on either side. */
    const arm = (sides, w, { out, fwd = 0, inward = 0, bend = 0, lift = 0, twist = 0, hand = 0, curl = 0.4, over = 0, raise = 0, point = 0, thumb = 0 }) => {
      if (!armsOn) return;
      for (const s of sides) {
        const sign = s === 'l' ? -1 : 1;
        mix(`${s}UpZ`, out * sign, w); // 1.5 hangs down, 0 straight out to the side
        mix(`${s}UpX`, fwd * ARM_FWD, w);
        mix(`${s}UpY`, inward * (s === 'l' ? L_INWARD : R_INWARD), w);
        mix(`${s}LoY`, bend * (s === 'l' ? L_ELBOW : R_ELBOW), w);
        mix(`${s}LoZ`, -lift * sign, w);
        mix(`${s}LoX`, twist, w);
        mix(`${s}HandZ`, hand * sign, w);
        mix(`${s}Curl`, curl, w);
        mix(`${s}Over`, over, w);
        mix(`${s}Raise`, raise, w);
        mix(`${s}Point`, point, w);
        mix(`${s}Thumb`, thumb, w);
      }
    };

    // At rest: the angles are worked out from where her hands should be
    const free = Math.max(0, Math.min(1, stateW.idle));
    const [together, hold] = [rests.together.x * free, rests.hold.x * free];
    arm('r', together, { out: 1.19, inward: 0.48, bend: 1.34 + breath * 0.012, lift: -0.11, hand: 0.6, curl: 0.3 });
    arm('l', together, { out: 1.25, fwd: 0.16, inward: 0.61, bend: 1.15 + breath * 0.012, lift: -0.13, hand: 0.6, curl: 0.36 });
    arm('r', hold, { out: 1.28, fwd: -0.11, inward: 0.08, bend: 1.02, lift: -0.13, hand: 0.15, curl: 0.45 });
    arm('l', hold, { out: 1.5, fwd: 0.67, inward: 1.05, bend: 1.12, lift: -0.37, twist: -0.43, hand: 0.28, curl: 0.5 });

    // Idle fidget actions
    const wIdle = stateW.idle * idleActionW;
    if (idleAction && wIdle > 0.001) {
      const a = idleAction;
      const s = a.side;
      if (a.name === 'glance') {
        P.neckY += 0.4 * s * wIdle;
        P.headX += -0.04 * wIdle;
      } else if (a.name === 'tilt') {
        P.neckZ += 0.19 * s * wIdle;
        P.headZ += 0.08 * s * wIdle;
        P.headX += -0.05 * wIdle;
      } else if (a.name === 'stretch') {
        // Makes herself small, hands at her mouth, and then pushes them out as far as they go
        const open = smooth01((a.age - 1.45) / 0.32);
        const press = Math.sin(Math.max(0, a.age - 1.8) * 5) * Math.exp(-Math.max(0, a.age - 1.8) * 2);
        arm('lr', wIdle, { out: 1.38, fwd: 0.52, inward: 0.33, bend: 2.4, lift: -0.12, twist: 0.13, hand: -0.37, curl: 0.35 });
        arm('lr', wIdle * open, { out: 1.01, fwd: 0.63, inward: 0.79, bend: 0.85 + press * 0.08, lift: 0.22, twist: 1.05, hand: -0.7, curl: 0.05 });
        const small = wIdle * (1 - open);
        const wide = wIdle * open;
        P.spineX += 0.1 * small - 0.09 * wide;
        P.chestX += 0.06 * small - 0.05 * wide;
        P.headX += 0.24 * small - 0.1 * wide;
        P.neckZ += 0.1 * s * wide;
        P.lShZ += 0.1 * small + 0.05 * wide;
        P.rShZ -= 0.1 * small + 0.05 * wide;
      } else if (a.name === 'shift') {
        P.spineZ += 0.07 * s * wIdle;
        P.chestZ += -0.03 * s * wIdle;
        P.neckZ += -0.05 * s * wIdle;
        P.hipX += 0.015 * s * wIdle;
        P.hipUp += 0.008 * Math.sin(Math.PI * wIdle);
      } else if (a.name === 'hands') {
        mix('lUpX', 0.3 * ARM_FWD, wIdle);
        mix('rUpX', 0.3 * ARM_FWD, wIdle);
        mix('lUpY', 0.3 * L_INWARD, wIdle);
        mix('rUpY', 0.3 * R_INWARD, wIdle);
        mix('lLoY', 1.5 * L_ELBOW, wIdle);
        mix('rLoY', 1.5 * R_ELBOW, wIdle);
        mix('lLoX', PRONATE, wIdle);
        mix('rLoX', PRONATE, wIdle);
        // Checking her nails: fingers flex up and down
        P.lHandZ += (0.35 + Math.sin(t * 2.6) * 0.15) * wIdle;
        mix('lCurl', 0.3, wIdle);
        mix('rCurl', 0.3, wIdle);
        P.rHandZ += (-0.35 - Math.sin(t * 2.6 + 1.2) * 0.15) * wIdle;
        P.headX += 0.3 * wIdle;
        P.neckY += 0.08 * s * wIdle;
      } else if (a.name === 'look_around') {
        P.neckY += Math.sin(a.age * 1.9) * 0.36 * s * wIdle;
        P.headX += (-0.04 + Math.sin(a.age * 1.3) * 0.04) * wIdle;
        P.spineY += Math.sin(a.age * 1.9 - 0.5) * 0.12 * s * wIdle;
      } else if (a.name === 'hair') {
        // A strand behind her ear, then down along her hair
        const h = s > 0 ? 'r' : 'l';
        const down = smooth01((a.age - 0.55) / 1.25);
        arm(h, wIdle, { out: 0.37, fwd: 0.9, inward: 0.48, bend: 2.31, lift: 0.39, twist: -0.65, hand: -0.55, curl: 0.12 });
        arm(h, wIdle * down, { out: 0.8, fwd: 0.74, inward: 0.05, bend: 2.4, hand: -0.5, curl: 0.3 });
        P.neckZ += -0.12 * s * wIdle;
        P.neckY += -0.1 * s * wIdle;
        P.headX += 0.05 * wIdle;
      } else if (a.name === 'neck') {
        // Her head goes round once, shoulders loose
        const turn = smooth01((a.age - 0.35) / (a.dur - 1)) * Math.PI * 2;
        P.neckZ += Math.sin(turn) * 0.24 * s * wIdle;
        P.headX += (0.2 * Math.cos(turn) + 0.06) * wIdle;
        P.lShZ += Math.sin(turn - 0.6) * 0.06 * wIdle;
        P.rShZ += Math.sin(turn - 0.6) * 0.06 * wIdle;
        P.spineZ += Math.sin(turn - 0.4) * 0.03 * s * wIdle;
      } else if (a.name === 'hips') {
        // Hands on her hips, turning from one side to the other
        const turn = Math.sin(a.age * 2.1);
        arm('lr', wIdle, { out: 0.83, fwd: -0.67, inward: 0.61, bend: 1.12, twist: 0.22, hand: -0.67, curl: 0.3 });
        P.hipY += turn * 0.14 * s * wIdle; // from her hips, so her hands stay on them
        P.hipX += turn * 0.014 * s * wIdle;
        P.hipZ += turn * 0.04 * s * wIdle;
        P.neckY -= turn * 0.08 * s * wIdle;
        P.neckZ += 0.08 * s * wIdle;
      } else if (a.name === 'lean') {
        // Comes closer to look at something, first from one side, then from the other
        const from = smooth01((a.age - 1.2) / 0.8) * 2 - 1;
        arm('lr', wIdle, { out: 1.07, fwd: -0.23, inward: 0.41, bend: 0.37, lift: -0.15, twist: 0.09, hand: -0.27, curl: 0.5 });
        P.spineX += 0.2 * wIdle;
        P.chestX += 0.1 * wIdle;
        P.headX += -0.2 * wIdle;
        P.neckZ += 0.13 * from * s * wIdle;
        P.spineZ += 0.05 * from * s * wIdle;
        P.neckY += 0.08 * from * s * wIdle;
      } else if (a.name === 'behind') {
        // Hands behind her back, rocking on her feet
        const rock = Math.sin(a.age * 3);
        arm('lr', wIdle, { out: 1.01, fwd: -1.1, inward: 0.34, bend: 1.35, lift: -0.36, twist: -0.5, hand: 0.33, curl: 0.45 });
        // Round her sides on the way there and back, nearly straight, not through her
        const round = Math.sin(Math.PI * Math.min(1, wIdle));
        for (const [h, sign] of [['l', -1], ['r', 1]]) {
          P[`${h}UpZ`] -= 0.35 * sign * round;
          P[`${h}LoY`] *= 1 - 0.8 * round;
        }
        P.chestX += -0.04 * wIdle;
        P.spineX += rock * 0.03 * wIdle;
        P.hipUp += 0.007 * (1 + rock) * wIdle;
        P.spineY += Math.sin(a.age * 1.5) * 0.1 * s * wIdle;
        P.neckZ += 0.1 * s * wIdle;
      } else if (a.name === 'hum') {
        // A tune in her head: side to side with it, her shoulders after her head
        const beat = a.age * 4.6;
        P.neckZ += Math.sin(beat) * 0.12 * wIdle;
        P.headX += (0.03 + Math.abs(Math.cos(beat)) * 0.05) * wIdle;
        P.spineZ += Math.sin(beat - 0.5) * 0.035 * wIdle;
        P.hipX += Math.sin(beat - 0.9) * 0.008 * wIdle;
        P.lShZ += Math.max(0, Math.sin(beat - 0.5)) * 0.07 * wIdle;
        P.rShZ -= Math.max(0, -Math.sin(beat - 0.5)) * 0.07 * wIdle;
      }
    }

    /** Along a line from -0.5 to 0.5, then quickly back to the next. */
    const along = (p) => (p % 1 < 0.84 ? (p % 1) / 0.84 - 0.5 : 0.5 - smooth01((p % 1 - 0.84) / 0.16));
    const inState = (name) => Math.abs(stateW[name]) > 0.001 || leadW[name] > 0.001;

    // Listening: lean in, head tilted toward the speaker, hands loosely together
    const wL = stateW.listening;
    if (inState('listening')) {
      const hL = leadW.listening;
      const pulse = Math.min(1, Math.max(0, listeningLevel));
      P.neckZ += (-0.068 - pulse * 0.035) * hL;
      P.neckY += Math.sin(t * 1.15) * 0.025 * hL;
      P.headX += (-0.022 + Math.sin(t * 2.5) * (0.012 + pulse * 0.026)) * hL;
      P.spineX += (-0.018 - pulse * 0.014) * hL;
      if (armsOn) {
        mix('lUpZ', -1.32, wL);
        mix('rUpZ', 1.32, wL);
        mix('lUpX', 0.22 * ARM_FWD, wL);
        mix('rUpX', 0.22 * ARM_FWD, wL);
        mix('lUpY', 0.55 * L_INWARD, wL);
        mix('rUpY', 0.55 * R_INWARD, wL);
        mix('lLoY', 1.05 * L_ELBOW, wL);
        mix('rLoY', 1.05 * R_ELBOW, wL);
      }
    }

    // Thinking: hand on chin, other arm folded under it, eyes up, slow side swaps
    const wT = stateW.thinking;
    if (inState('thinking')) {
      const hT = leadW.thinking;
      const side = thinkSideW;
      P.neckZ += 0.11 * side * hT;
      P.neckY += (0.1 * side + Math.sin(t * 0.8) * 0.025) * hT;
      P.headX += (-0.1 + Math.sin(t * 1.1) * 0.015) * hT;
      P.spineX += 0.015 * hT;
      P.spineZ += -0.025 * side * hT;
      if (armsOn) {
        mix('rUpZ', 1.2, wT);
        mix('rUpX', 0.42 * ARM_FWD, wT);
        mix('rUpY', 0.6 * R_INWARD, wT);
        mix('rLoY', 2.3 * R_ELBOW, wT);
        mix('rHandZ', -0.5, wT);
        mix('rCurl', 0.5, wT);
        mix('lCurl', 0.4, wT);
        // Pondering chin tap in short bursts
        P.rHandZ += Math.sin(t * 7.5) * 0.08 * Math.max(0, Math.sin(t * 0.9)) * wT;
        mix('lUpZ', -1.28, wT);
        mix('lUpX', 0.12 * ARM_FWD, wT);
        mix('lUpY', 0.75 * L_INWARD, wT);
        mix('lLoY', 1.45 * L_ELBOW, wT);
      }
    }

    // Working ("terminal"): typing pose, eyes down scanning lines, glancing up
    const wW = stateW.working;
    if (inState('working')) {
      const hW = leadW.working;
      const scan = along(t * 0.42);
      const g = workGlanceW;
      P.headX += (0.26 - 0.32 * g) * hW;
      P.neckY += scan * 0.13 * (1 - g) * hW;
      P.spineX += 0.05 * hW;
      if (armsOn) {
        mix('lUpZ', -1.3, wW);
        mix('rUpZ', 1.3, wW);
        mix('lUpX', 0.35 * ARM_FWD, wW);
        mix('rUpX', 0.35 * ARM_FWD, wW);
        mix('lUpY', 0.35 * L_INWARD, wW);
        mix('rUpY', 0.35 * R_INWARD, wW);
        mix('lLoY', 1.35 * L_ELBOW, wW);
        mix('rLoY', 1.35 * R_ELBOW, wW);
        mix('lLoX', PRONATE, wW);
        mix('rLoX', PRONATE, wW);
        // Key taps: sharp finger-down pulses in bursts, hands out of phase
        const typing = 1 - g * 0.85;
        const tapL = Math.pow(Math.max(0, Math.sin(t * 13)), 3) * Math.max(0, Math.sin(t * 1.7));
        const tapR = Math.pow(Math.max(0, Math.sin(t * 15 + 1)), 3) * Math.max(0, Math.sin(t * 1.7 + 2.2));
        mix('lCurl', 0.28, wW);
        mix('rCurl', 0.28, wW);
        P.lCurl += tapL * 0.12 * typing * wW;
        P.rCurl += tapR * 0.12 * typing * wW;
        P.lHandZ += (0.08 - tapL * 0.22) * typing * wW;
        P.rHandZ += (-0.08 + tapR * 0.22) * typing * wW;
        P.lUpY += Math.sin(t * 0.9) * 0.05 * typing * wW;
        P.rUpY += Math.sin(t * 0.9 + 1.5) * 0.05 * typing * wW;
      }
    }

    // Reading: a book in both hands, eyes along the lines, a page turned now and then
    const wR = stateW.reading;
    if (inState('reading')) {
      const hR = leadW.reading;
      const turning = envelope((stateAge % 3.6) - 2.5, 1, 0.3, 0.3);
      P.headX += (0.17 + Math.sin(t * 0.7) * 0.015) * hR;
      P.neckY += along(t * 0.55) * 0.09 * hR;
      P.neckZ += 0.05 * hR;
      P.spineX += 0.02 * hR;
      arm('lr', wR, { out: 1.28, fwd: 0.24, inward: 0.3, bend: 1.58, twist: -0.35, curl: 0.42 });
      P.rUpY += 0.22 * turning * R_INWARD * wR;
      P.rHandZ += 0.35 * turning * wR;
    }

    // Searching: a hand over her eyes, the other on her hip, looking far and wide
    const wQ = stateW.searching;
    if (inState('searching')) {
      const hQ = leadW.searching;
      const look = Math.sin(stateAge * 0.95);
      P.neckY += look * 0.34 * hQ;
      P.headX += -0.02 * hQ;
      P.spineX += 0.05 * hQ;
      P.hipY += look * 0.1 * hQ;
      P.spineZ += look * 0.02 * hQ;
      arm('r', wQ, { out: 0.02, fwd: 0.1, inward: 0.5, bend: 2.2, lift: 0.7, hand: 0.35, curl: 0.06 });
      arm('l', wQ, { out: 0.83, fwd: -0.67, inward: 0.61, bend: 1.12, twist: 0.22, hand: -0.67, curl: 0.3 });
    }

    // Planning: writes on a clipboard, then looks up for the next step
    const wP = stateW.planning;
    if (inState('planning')) {
      const hP = leadW.planning;
      const up = envelope((stateAge % 6) - 4.1, 1.8, 0.35, 0.4);
      const line = along(stateAge * 0.8);
      const write = 1 - up;
      P.headX += (0.2 - 0.3 * up) * hP;
      P.neckY += (0.1 - 0.24 * up) * hP;
      P.neckZ += (0.03 + 0.07 * up) * hP;
      arm('l', wP, { out: 1.05, inward: 0.13, bend: 1.67, lift: -0.4, twist: -1.23, hand: 0.65, curl: -0.25, over: 0.6, raise: 0.17 });
      arm('r', wP, { out: 1.02, fwd: 0.13, inward: 0.51, bend: 2.01, lift: 0.14, twist: 0.41, hand: 0.6, curl: 0.61, over: 0.59 });
      arm('r', wP * up, { out: 0.94, fwd: 0.6, inward: 0.8, bend: 2.2, lift: 0.16, twist: 0.33, hand: 0.48, curl: 0.67, over: 0.53 }); // the pencil goes up to her chin
      P.rUpY += line * 0.12 * write * wP;
      P.rHandZ += Math.sin(t * 17) * 0.05 * write * wP;
      P.rLoY += Math.sin(t * 11) * 0.012 * write * wP;
    }

    // Waiting for a long command: arms crossed, a finger tapping, now and then a look at her wrist
    const wA = stateW.waiting;
    if (inState('waiting')) {
      const hA = leadW.waiting;
      const watch = envelope((stateAge % 8) - 4.6, 2.6, 0.45, 0.5);
      P.headX += (0.02 + 0.2 * watch) * hA;
      P.neckY += (Math.sin(t * 0.5) * 0.12 * (1 - watch) + 0.14 * watch) * hA;
      P.neckZ += (0.08 - 0.05 * watch) * hA;
      P.spineZ += (0.035 + Math.sin(t * 0.8) * 0.012) * hA;
      P.spineX += -0.02 * hA;
      arm('r', wA, { out: 1.25, fwd: 0.35, inward: 0.95, bend: 1.62, twist: 0.35, curl: 0.35 });
      arm('l', wA, { out: 1.25, fwd: 0.3 + 0.22 * watch, inward: 0.95 - 0.3 * watch, bend: 1.5 + 0.3 * watch, twist: 0.35 + 0.8 * watch, curl: 0.35 + 0.3 * watch });
      P.rHandZ += Math.max(0, Math.sin(t * 9)) * 0.22 * (1 - watch) * wA;
    }

    // Subagents at work: hands them one sheet after another from the pile on her other hand
    const wD = stateW.delegating;
    if (inState('delegating')) {
      const hD = leadW.delegating;
      const { out, turn } = handout(stateAge);
      const high = turn % 2;
      P.neckY += (0.12 - 0.42 * out) * hD;
      P.headX += (0.14 * (1 - out) - 0.05 * high * out) * hD;
      P.neckZ += 0.05 * out * hD;
      P.spineY += (0.05 - 0.12 * out) * hD;
      arm('l', wD, { out: 1.28, fwd: 0.35, inward: 0.28, bend: 1.45, twist: -1.75, curl: -0.25, over: 0.6, raise: 0.35 });
      arm('r', wD, { out: 1.25 - 0.1 * high * out, fwd: 0.36 + (0.1 + 0.25 * high) * out, inward: 0.5 - 0.5 * out, bend: 1.5, twist: -1.6, curl: -0.25, over: 0.6 });
    }

    // Compacting: squeezes a big loose ball of paper until it is tiny
    const wC = stateW.compacting;
    if (inState('compacting')) {
      const hC = leadW.compacting;
      const wide = squeeze(stateAge);
      const strain = (1 - wide) * (0.6 + 0.4 * Math.sin(t * 23));
      P.headX += (0.13 + 0.05 * (1 - wide)) * hC;
      P.neckZ += Math.sin(t * 23) * 0.006 * strain * hC;
      P.spineX += 0.05 * (1 - wide) * hC;
      P.lShZ += 0.07 * (1 - wide) * wC;
      P.rShZ -= 0.07 * (1 - wide) * wC;
      arm('lr', wC, { out: 1.22 - 0.1 * wide, fwd: 0.42, inward: 0.62 - 0.4 * wide + Math.sin(t * 23) * 0.008 * strain, bend: 1.5, curl: 0.3 + 0.15 * wide });
    }

    // Speaking: nods on emphasis, alternating "explaining" hand gestures
    const wS = stateW.speaking;
    if (inState('speaking')) {
      const hS = leadW.speaking;
      P.headX += (-mouthWeight * 0.09 + Math.sin(t * 3.8) * 0.018) * hS;
      P.neckY += wob(t * 0.9, 3) * 0.08 * hS;
      P.neckZ += wob(t * 0.7, 6) * 0.05 * hS;
      P.spineX += -mouthWeight * 0.02 * hS;
      if (armsOn) {
        // Each hand comes up to "explain" for a beat, then drops; right hand leads
        const gr = smooth01(wob(t * 0.6, 11) * 1.8 + 0.15) * wS;
        const gl = smooth01(wob(t * 0.6, 17) * 1.8 - 0.35) * wS;
        mix('rUpX', 0.4 * ARM_FWD, gr);
        mix('rUpY', 0.25 * R_INWARD, gr);
        mix('rLoY', 1.25 * R_ELBOW, gr);
        mix('rLoX', -0.5, gr);
        mix('rUpZ', 1.12, gr);
        P.rHandZ += -0.25 * gr;
        mix('lUpX', 0.35 * ARM_FWD, gl);
        mix('lUpY', 0.25 * L_INWARD, gl);
        mix('lLoY', 1.15 * L_ELBOW, gl);
        mix('lLoX', -0.5, gl);
        mix('rCurl', 0.22, gr);
        mix('lCurl', 0.22, gl);
        P.lHandZ += 0.25 * gl;
      }
    }

    // Transient emotion reactions
    const { sad, happy, relaxed, surprised, angry } = Object.fromEntries(Object.entries(feltS).map(([name, felt]) => [name, felt.x]));
    P.headX += 0.13 * sad + (-0.045 + Math.sin(t * 3.6) * 0.018) * happy + 0.02 * relaxed - 0.08 * surprised + 0.06 * angry;
    P.neckZ += 0.05 * sad - 0.055 * happy + 0.045 * relaxed - 0.03 * angry;
    P.spineX += 0.04 * sad - 0.02 * happy - 0.04 * surprised + 0.05 * angry;
    P.spineZ += Math.sin(t * 3.6) * 0.02 * happy;
    P.lShZ += 0.06 * surprised - 0.05 * sad;
    P.rShZ -= 0.06 * surprised - 0.05 * sad;

    // Head follows the (cursor or state-biased) gaze
    if (awake > 0.05) {
      P.neckY += headGazeX * 0.24 * awake;
      P.neckZ += -headGazeX * 0.035 * awake;
      P.spineY += headGazeX * 0.04 * awake;
      P.headX += -headGazeY * 0.15 * awake;
    }

    // Ducked behind the edge: her head goes from one side to the other, as much as she dares
    if (leadW.peeking > 0.001) P.neckZ += wob(t * 1.1, 2) * 0.13 * leadW.peeking;

    // The mouse is on her: she leans out of its way, shoulders up
    if (shy.x > 0.001) {
      const away = Math.max(-1, Math.min(1, targetGazeX * 3)) * shy.x;
      P.hipX -= 0.02 * away;
      P.spineZ += 0.1 * away;
      P.chestZ += 0.05 * away;
      P.neckZ -= 0.06 * away;
      P.chestX -= 0.05 * shy.x;
      P.headX += 0.05 * shy.x;
      P.lShZ += 0.1 * shy.x;
      P.rShZ -= 0.1 * shy.x;
    }

    // Tired: slumped shoulders, heavy head, slow sway; now and then she nods off or yawns
    if (tiredW > 0.001) {
      const k = tiredW * awake;
      P.spineX += 0.05 * k;
      P.chestX += 0.03 * k;
      P.lShZ -= 0.06 * k;
      P.rShZ += 0.06 * k;
      P.headX += (0.1 + 0.3 * nod - 0.2 * yawnW) * k;
      P.neckZ += (0.1 + 0.07 * nod + Math.sin(t * 0.5) * 0.025) * k;
      P.chestX -= 0.05 * yawnW * k;
    }

    // Sleep pose blended over everything: limp arms, sinking head, dozing sway
    if (sleepWeight > 0.001) {
      const sb = Math.sin(t * 1.15);
      const sink = 1 - sleepJerkTimer / Math.max(1, sleepJerkPeriod);
      const S = {};
      for (const key of POSE_KEYS) S[key] = 0;
      S.headX = 0.26 + sink * 0.12 - sleepJerk * 0.22 + Math.sin(t * 1.15 - 0.55) * 0.03;
      S.headZ = 0.04;
      S.neckZ = 0.14 + Math.sin(t * 0.57) * 0.02;
      S.neckY = 0.04;
      S.spineX = 0.06 + sb * 0.018;
      S.spineZ = Math.sin(t * 0.3) * 0.03;
      S.chestX = sb * 0.034;
      S.lShZ = -0.05 + sb * 0.022;
      S.rShZ = 0.05 - sb * 0.022;
      for (const [h, sign] of [['l', -1], ['r', 1]]) { // her hands beside her, on her shorts
        S[`${h}UpZ`] = 1.23 * sign * armsOn;
        S[`${h}UpX`] = 0.06 * ARM_FWD * armsOn;
        S[`${h}UpY`] = -0.17 * sign * armsOn;
        S[`${h}LoY`] = 0.18 * sign * armsOn;
        S[`${h}LoZ`] = 0.08 * sign * armsOn;
        S[`${h}LoX`] = -0.1 * armsOn;
        S[`${h}HandZ`] = 0.34 * sign * armsOn;
      }
      S.lCurl = 0.62;
      S.rCurl = 0.62;
      for (const key of POSE_KEYS) P[key] += (S[key] - P[key]) * sleepWeight;
    }

    // Procedural gestures: GESTURE_PRESETS and the wake-up stretch
    gestureEnv = 0;
    if (activeGesture) {
      const gElapsed = performance.now() - activeGesture.startedAt;
      if (gElapsed >= activeGesture.durationMs) {
        activeGesture = null;
        if (!currentAction) setActiveAnim('');
      } else {
        const p = gElapsed / activeGesture.durationMs;
        const env = Math.min(smooth01(p / 0.2), smooth01((1 - p) / 0.25));
        gestureEnv = env;
        const g = activeGesture.name;
        if (g === 'wave') {
          // Elbow low, forearm up beside her face, palm out; the hand trails the arm like a loose wrist
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.5, 0.6);
          const swing = envelope(age - 0.3, activeGesture.durationMs / 1000 - 0.6, 0.35, 0.5);
          const beat = age * 11.5;
          mix('rUpZ', 1.1, up);
          mix('rUpX', 0.3 * ARM_FWD, up);
          mix('rUpY', 0.3 * R_INWARD, up);
          P.rUpY += 1.2 * Math.sin(Math.PI * up) * R_INWARD; // comes up in front of her, not out to the side
          mix('rLoY', 0, up);
          mix('rLoX', -1.45, up);
          mix('rLoZ', -2.62 + Math.sin(beat) * 0.24 * swing, up);
          mix('rHandZ', 0, up);
          mix('rHandY', Math.sin(beat - 0.9) * 0.28 * swing, up);
          mix('rCurl', 0.04, up);
          P.rShZ += -0.06 * up;
          P.neckZ += (-0.11 + Math.sin(beat * 0.5) * 0.025 * swing) * up;
          P.headX += -0.03 * up;
          P.spineZ += (0.03 + Math.sin(beat * 0.5) * 0.012 * swing) * up;
          gestureEnv = up;
        } else if (g === 'nod') {
          const dip = Math.sin(p * Math.PI * 4) * (1.15 - 0.6 * p); // the second one smaller
          P.headX += dip * 0.2 * env;
          P.neckX += dip * 0.05 * env;
          P.spineX += Math.max(0, dip) * 0.025 * env;
        } else if (g === 'shake') {
          const turn = Math.sin(p * Math.PI * 6) * (1.2 - 0.6 * p);
          P.neckY += turn * 0.28 * env;
          P.spineY -= turn * 0.03 * env;
          P.headX += 0.05 * env;
        } else if (g === 'bow') {
          arm('lr', env, { out: 1.34, fwd: 0.2, inward: 0.55, bend: 0.75, curl: 0.3 }); // hands together in front
          P.spineX += 0.34 * env;
          P.headX += 0.22 * env;
        } else if (g === 'cheer') {
          // Both fists up beside her face, and two hops
          const hop = Math.max(0, Math.sin((gElapsed / 1000 - 0.25) * 8)) * env;
          arm('lr', env, { out: 0.95 - 0.15 * hop, fwd: 0.35, inward: 0.3, lift: 2.35 + 0.15 * hop, twist: -1.2, curl: 0.95 });
          for (const h of ['l', 'r']) P[`${h}UpY`] += Math.sin(Math.PI * env) * (h === 'l' ? L_INWARD : R_INWARD);
          P.hipUp += 0.03 * hop;
          P.spineX += -0.05 * env;
          P.headX += (-0.06 - 0.05 * hop) * env;
          P.neckZ += Math.sin(gElapsed / 250) * 0.05 * env;
        } else if (g === 'laugh') {
          // A loose fist by her mouth, the other arm on her belly, and her shoulders shake in the rhythm of her "hahaha"
          const shake = Math.max(0, Math.sin((gElapsed / 1000) * 27)) * env;
          arm('r', env, { out: 1.1, fwd: 0.46, inward: 0.62, bend: 2.3, hand: -0.25, curl: 0.6 });
          arm('l', env, { out: 1.28, fwd: 0.18, inward: 0.8, bend: 1.5, curl: 0.4 });
          P.lShZ += 0.07 * shake;
          P.rShZ -= 0.07 * shake;
          P.spineX += (0.07 + 0.025 * shake) * env;
          P.headX += (-0.1 + 0.04 * shake) * env;
          P.neckZ += 0.08 * env;
          P.hipUp += 0.006 * shake;
        } else if (g === 'raise') {
          // An OK is needed: a finger up like in class, her other arm under the elbow, and little hops until someone looks
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.42, 0.5);
          const hop = Math.max(0, Math.sin((age - 0.34) * 9)) * envelope(age - 0.34, 1.75, 0.1, 0.2);
          arm('r', up, { out: 0.95, fwd: 0.4, inward: 0.3, lift: 2.55, twist: -1.35, curl: 0.95, point: 1 });
          P.rUpY += 1.2 * Math.sin(Math.PI * up) * R_INWARD;
          arm('l', up, { out: 1.28, fwd: 0.18, inward: 0.8, bend: 1.5, curl: 0.4 });
          P.rLoZ += Math.sin(age * 9) * 0.06 * up;
          P.hipUp += 0.022 * hop;
          P.rShZ += -0.08 * up;
          P.chestX += -0.05 * up;
          P.headX += (-0.05 - 0.04 * hop) * up;
          P.neckZ += -0.07 * up;
          gestureEnv = up;
        } else if (g === 'ask') {
          // A question: a finger at her chin, then an open hand, over to you
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.36, 0.5);
          const give = smooth01((age - 1.3) / 0.34);
          arm('r', up, { out: 1.2, fwd: 0.42, inward: 0.6, bend: 2.3, hand: -0.4, curl: 0.75, point: 0.75 });
          arm('r', up * give, { out: 1.27, fwd: 0.1, inward: 0.47, bend: 1.99, lift: 0.71, twist: -1.04, hand: -0.6, curl: 0.12 });
          arm('l', up, { out: 1.28, fwd: 0.12, inward: 0.75, bend: 1.45, curl: 0.4 });
          P.neckZ += (0.2 - 0.32 * give) * up;
          P.headX += (-0.05 + 0.03 * give) * up;
          P.spineX += 0.06 * give * up;
          P.spineZ += -0.03 * up;
          gestureEnv = up;
        } else if (g === 'thumbs') {
          // Done: a thumb up, with a nod
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.3, 0.45);
          const push = envelope(age - 0.35, 0.6, 0.18, 0.4);
          arm('r', up, { out: 1.15, fwd: 0.5 + 0.12 * push, inward: 0.45, bend: 1.6 - 0.15 * push, curl: 1, thumb: 1 });
          P.headX += (Math.sin(Math.max(0, Math.min(1, (age - 0.5) / 0.7)) * Math.PI) * 0.16 - 0.03) * up;
          P.neckZ += 0.1 * up;
          P.hipUp += 0.012 * push;
          P.spineZ += -0.025 * up;
          gestureEnv = up;
        } else if (g === 'bye') {
          // Same arm as the wave, but the fingers open and close
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.5, 0.6);
          const folded = 0.5 - 0.5 * Math.cos(Math.max(0, age - 0.45) * 9.5);
          arm('r', up, { out: 1.12, fwd: 0.34, inward: 0.32, lift: 2.6, twist: -1.45, hand: 0.12 * folded, curl: 0.04 + 0.72 * folded });
          P.rUpY += 1.2 * Math.sin(Math.PI * up) * R_INWARD;
          P.neckZ += (0.13 + Math.sin(age * 2.4) * 0.03) * up;
          P.headX += 0.03 * up;
          gestureEnv = up;
        } else if (g === 'perk') {
          // Something is done over there: up straight, then a look to the side
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.14, 0.5);
          const side = envelope(age - 0.3, activeGesture.durationMs / 1000 - 0.35, 0.2, 0.45);
          P.spineX += -0.06 * up;
          P.chestX += -0.05 * up;
          P.headX += (-0.1 * up + 0.04 * side);
          P.neckY += 0.46 * side;
          P.neckZ += -0.06 * side;
          P.lShZ += 0.07 * up;
          P.rShZ -= 0.07 * up;
          gestureEnv = up;
        } else if (g === 'shrug') {
          const up = envelope(gElapsed / 1000, activeGesture.durationMs / 1000, 0.35, 0.5);
          arm('lr', up, { out: 1.2, fwd: 0.42, inward: 0.32, bend: 1.3, lift: 0.35, twist: -1.7, hand: -0.35, curl: 0.12 });
          P.lShZ += 0.2 * up;
          P.rShZ -= 0.2 * up;
          P.neckZ += 0.17 * up;
          P.headX += 0.03 * up;
          gestureEnv = up;
        } else if (g === 'startle') {
          // A jolt back with both hands up, held a moment, then she calms down
          const age = gElapsed / 1000;
          const up = envelope(age, activeGesture.durationMs / 1000, 0.12, 0.6);
          const jolt = Math.exp(-age * 5) * Math.sin(age * 26);
          arm('lr', up, { out: 1.02, fwd: 0.3, inward: 0.32, lift: 2.3, twist: -1.3, curl: 0.08 });
          for (const s of ['l', 'r']) P[`${s}UpY`] += Math.sin(Math.PI * up) * (s === 'l' ? L_INWARD : R_INWARD); // up in front of her
          P.spineX += (-0.13 + jolt * 0.04) * up;
          P.headX += (-0.05 + jolt * 0.05) * up;
          P.lShZ += 0.16 * up;
          P.rShZ -= 0.16 * up;
          gestureEnv = up;
        } else if (g === 'slump') {
          // Everything sinks, with one long breath out
          const age = gElapsed / 1000;
          const down = envelope(age, activeGesture.durationMs / 1000, 0.9, 0.7);
          arm('lr', down, { out: 0.99, inward: 0.08, bend: 0.48, lift: -0.34, twist: -0.64, hand: 0.25, curl: 0.35 });
          P.spineX += (0.17 + Math.sin(age * 2.2) * 0.02) * down;
          P.chestX += 0.08 * down;
          P.headX += 0.26 * down;
          P.neckZ += 0.05 * down;
          P.lShZ -= 0.12 * down;
          P.rShZ += 0.12 * down;
          gestureEnv = down;
        } else if (g === 'wake') {
          // Woken up: right arm stretches overhead, left hand covers the yawn
          mix('rUpZ', -1.05, env);
          mix('rUpX', 0.15 * ARM_FWD, env);
          mix('rLoY', 0.45 * R_ELBOW, env);
          mix('lUpZ', -1.2, env);
          mix('lUpX', 0.42 * ARM_FWD, env);
          mix('lUpY', 0.62 * L_INWARD, env);
          mix('lLoY', 2.35 * L_ELBOW, env);
          mix('lHandZ', 0.5, env);
          mix('rCurl', 0.12, env);
          mix('lCurl', 0.35, env);
          P.chestX += -0.1 * env;
          P.spineX += -0.05 * env;
          P.headX += -0.2 * env;
          P.neckZ += Math.sin(p * Math.PI * 2) * 0.06 * env;
        }
      }
    }

    // A shoulder goes up with its arm, and forward with a bent one
    if (armsOn) {
      for (const [h, sign] of [['l', -1], ['r', 1]]) {
        P[`${h}ShZ`] -= sign * 0.16 * smooth01((1.1 - sign * P[`${h}UpZ`]) / 1.8);
        P[`${h}ShY`] += sign * 0.05 * Math.min(1, Math.abs(P[`${h}LoY`]) / 1.5);
      }
    }

    // One move cut short by another: what is between them fades
    if (activeGesture !== shownGesture || idleAction !== shownIdle) {
      shownGesture = activeGesture;
      shownIdle = idleAction;
      if ('headX' in shown) carried = { since: t, by: Object.fromEntries(POSE_KEYS.map((key) => [key, shown[key] - P[key]])) };
    }
    if (carried) {
      const left = 1 - smooth01((t - carried.since) / 0.35);
      if (left > 0) for (const key of POSE_KEYS) P[key] += carried.by[key] * left;
      else carried = null;
    }
    Object.assign(shown, P);

    const setRot = (node, x, y, z, order = 'XYZ') => {
      if (node) node.rotation.set(x, y, z, order);
    };
    const hips = bone('hips');
    if (hips && hipRest) {
      hips.position.set(hipRest.x + P.hipX, hipRest.y + P.hipUp, hipRest.z);
      setRot(hips, 0, P.hipY, P.hipZ);
      const aside = P.hipX / hipRest.y; // her feet stay where they are
      for (const side of ['left', 'right']) {
        setRot(bone(`${side}UpperLeg`), 0, -P.hipY, -aside - P.hipZ);
        setRot(bone(`${side}Foot`), 0, 0, aside);
      }
    }
    setRot(bone('spine'), P.spineX, P.spineY, P.spineZ);
    setRot(bone('chest'), P.chestX, P.chestY, P.chestZ);
    setRot(bone('neck'), P.neckX, P.neckY, P.neckZ);
    setRot(bone('head'), P.headX, P.headY, P.headZ);
    setRot(bone('leftShoulder'), 0, P.lShY, P.lShZ);
    setRot(bone('rightShoulder'), 0, P.rShY, P.rShZ);
    setRot(bone('leftUpperArm'), P.lUpX, P.lUpY, P.lUpZ);
    setRot(bone('rightUpperArm'), P.rUpX, P.rUpY, P.rUpZ);
    setRot(bone('leftLowerArm'), P.lLoX, P.lLoY, P.lLoZ, 'YZX');
    setRot(bone('rightLowerArm'), P.rLoX, P.rLoY, P.rLoZ, 'YZX');
    setRot(bone('leftHand'), P.lHandX, 0, P.lHandZ);
    setRot(bone('rightHand'), P.rHandX, P.rHandY, P.rHandZ);
    curlHand(bone, 'left', P, t);
    curlHand(bone, 'right', P, t);
  }

  function updateExpressions(vrm, dt) {
    const em = vrm.expressionManager;
    if (!em) return;

    // Determine target emotion: transient reaction > manual override > agent state hint
    let activeExpr = manualExpr;
    let activeGoal = 0.85;
    if (reactionExpr && performance.now() < reactionUntil) {
      activeExpr = reactionExpr;
      activeGoal = reactionIntensity;
    } else {
      reactionExpr = null;
      if (manualExpr === 'neutral') {
        if (GESTURE_FACES[activeGesture?.name]) {
          [activeExpr, activeGoal] = GESTURE_FACES[activeGesture.name];
          activeGoal *= gestureEnv;
        } else if (agentState === 'listening') {
          activeExpr = 'happy';
          activeGoal = 0.14 + Math.min(1, Math.max(0, listeningLevel)) * 0.14;
        } else if (STATE_FACES[agentState]) {
          [activeExpr, activeGoal] = STATE_FACES[agentState];
        } else if (sleepWeight > 0.15) {
          activeExpr = 'relaxed';
          activeGoal = 0.28 * sleepWeight;
        } else if (tiredW > 0.5) {
          // A hint of a sleepy smile; less of it while her lips move
          activeExpr = 'relaxed';
          activeGoal = (agentState === 'speaking' ? 0.06 : 0.1) * tiredW;
        } else if (idleAction && IDLE_FACES[idleAction.name]) {
          [activeExpr, activeGoal] = IDLE_FACES[idleAction.name];
          activeGoal *= idleActionW;
        } else if (boredW > 0.01) {
          // Bored: brows droop a touch (the lids are lowered below, with the blink)
          activeExpr = 'sad';
          activeGoal = 0.3 * boredW;
        }
      }
    }

    const speed = Math.min(1, dt * 8);
    for (const name of Object.keys(exprWeights)) {
      const goal = activeExpr === name ? activeGoal : 0;
      exprWeights[name] += (goal - exprWeights[name]) * speed;
      try {
        em.setValue(name, exprWeights[name]);
      } catch {
        // preset optional
      }
    }

    // Real-time WebAudio AnalyserNode lip-sync (or procedural fallback when TTS audio is inactive)
    speakPulse = Math.max(0, speakPulse - dt * 2.5);
    let targetAa = 0;
    let targetIh = 0;
    let targetOu = 0;
    if (lipTarget.active) {
      const sc = Math.max(0.2, Math.min(1.5, Number(settings.tts_lip_scale ?? 0.85)));
      targetAa = Math.min(0.65, lipTarget.aa * sc);
      targetIh = Math.min(0.45, lipTarget.ih * sc);
      targetOu = Math.min(0.4, lipTarget.ou * sc);
    } else if (mouthFallback && agentState === 'speaking') {
      targetAa = 0.06 + 0.18 * Math.abs(Math.sin(elapsed * 14.5)) * (0.5 + 0.5 * speakPulse);
      targetOu = targetAa * 0.25;
    } else if (sleepWeight > 0.45) {
      const inhale = Math.max(0, Math.sin(elapsed * 1.15));
      targetOu = 0.07 * inhale * sleepWeight;
    }
    if (activeGesture?.name === 'wake') {
      // Yawn: mouth opens wide through the middle of the stretch
      const yawn = gestureEnv * Math.sin(Math.min(1, (performance.now() - activeGesture.startedAt) / activeGesture.durationMs) * Math.PI);
      targetAa = Math.max(targetAa, 0.75 * yawn);
      targetOu = Math.max(targetOu, 0.3 * yawn);
    }
    if (yawnW > 0.001) {
      targetAa = Math.max(targetAa, 0.7 * yawnW);
      targetOu = Math.max(targetOu, 0.3 * yawnW);
    }
    const atkRate = Math.max(4, Math.min(40, Number(settings.tts_lip_attack ?? 18)));
    const relRate = Math.max(2, Math.min(35, Number(settings.tts_lip_release ?? 9.5)));
    const atk = Math.min(1, dt * atkRate);
    const rel = Math.min(1, dt * relRate);
    lipAa += (targetAa - lipAa) * (targetAa > lipAa ? atk : rel);
    lipIh += (targetIh - lipIh) * (targetIh > lipIh ? atk : rel);
    lipOu += (targetOu - lipOu) * (targetOu > lipOu ? atk : rel);
    if (lipAa < 0.002) lipAa = 0;
    if (lipIh < 0.002) lipIh = 0;
    if (lipOu < 0.002) lipOu = 0;
    mouthWeight = lipAa;
    try {
      em.setValue('aa', lipAa);
      em.setValue('ih', lipIh);
      em.setValue('ou', lipOu);
      em.setValue('oh', 0);
    } catch {
      // ignore
    }

    // Natural randomized blink
    let finalBlink = 0;
    if (settings.idle_blink) {
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 0.0001;
      }
      let blinkWeight = 0;
      if (blinkPhase > 0) {
        blinkPhase += dt;
        const blinkTime = BLINK_DURATION * (1 + 1.5 * tiredW); // tired eyes close slowly
        const half = blinkTime * 0.5;
        if (blinkPhase < half) {
          blinkWeight = blinkPhase / half;
        } else if (blinkPhase < blinkTime) {
          blinkWeight = 1 - (blinkPhase - half) / half;
        } else {
          blinkPhase = 0;
          blinkTimer = Math.random() < 0.15 ? 0.12 : 2.2 + Math.random() * 3.8; // now and then twice
        }
      }
      const lidGuard = Math.max(0, 1 - exprWeights.happy * 0.85);
      finalBlink = blinkWeight * lidGuard;
    }
    // Bored idle face: eased in after a few calm seconds, out at once on any activity
    const reactionNow = Boolean(reactionExpr && performance.now() < reactionUntil);
    const boredGoal =
      settings.idle_bored_face && agentState === 'idle' && manualExpr === 'neutral' && !reactionNow &&
      !activeGesture && !lipTarget.active && !IDLE_FACES[idleAction?.name]
        ? 1
        : 0;
    boredW += (boredGoal - boredW) * Math.min(1, dt * (boredGoal ? 0.8 : 6));
    if (boredW > 0.001) {
      // Half-lidded eyes that sag a little lower now and then; normal blinks still close them fully
      const lid = (0.4 + Math.max(0, Math.sin(elapsed * 0.37)) * 0.08) * boredW;
      finalBlink = lid + (1 - lid) * finalBlink;
    }
    if (idleAction) finalBlink = Math.max(finalBlink, (EYES_SHUT[idleAction.name] ?? 0) * smooth01(idleActionW * 1.6 - 0.6));
    if (tiredW > 0.001) {
      // Heavy lids in every state, open wider while she talks or reacts; a smile already narrows them
      const busy = lipTarget.active || agentState === 'speaking' || reactionNow;
      const heavy = Math.max(busy ? 0.3 : 0.46, 0.97 * nod, 0.9 * yawnW) * tiredW * Math.max(0, 1 - exprWeights.happy * 0.85);
      lidW += (heavy - lidW) * Math.min(1, dt * 7);
      finalBlink = Math.max(finalBlink, lidW);
    } else lidW = 0;
    if (sleepWeight > 0.001) {
      finalBlink = Math.max(finalBlink, Math.min(1, sleepWeight * 1.15));
    }
    try {
      em.setValue('blink', finalBlink);
    } catch {
      try {
        em.setValue('blinkLeft', finalBlink);
        em.setValue('blinkRight', finalBlink);
      } catch {
        // ignore
      }
    }
  }

  function updateBehaviorsAndVfx(dt) {
    const reactionActive = Boolean(reactionExpr && performance.now() < reactionUntil);
    const busyNow = agentState !== 'idle' || reactionActive || lipTarget.active;
    if (busyNow) {
      if (isSleeping || forcedSleep) {
        wakeUp();
      } else {
        idleElapsed = 0;
      }
    } else if (settings.idle_sleep_enabled) {
      idleElapsed += dt;
    } else {
      idleElapsed = 0;
      if (isSleeping && !forcedSleep) setSleepingFlag(false);
    }

    const delayS = Math.max(5, Number(settings.idle_sleep_delay_s) || 30);
    const wantSleep = !busyNow && (forcedSleep || (Boolean(settings.idle_sleep_enabled) && idleElapsed >= delayS));
    const targetSleep = wantSleep ? 1 : 0;
    const rate = wantSleep ? 0.65 : 6.5;
    sleepWeight += (targetSleep - sleepWeight) * Math.min(1, dt * rate);
    if (sleepWeight < 0.002 && !wantSleep) sleepWeight = 0;
    if (sleepWeight > 0.998 && wantSleep) sleepWeight = 1;
    setSleepingFlag(sleepWeight > 0.45);

    // Snore audio synced to sleep breathing (~every 3.4s)
    if (isSleeping && settings.idle_sleep_snore && !audioMuted) {
      snoreTimer -= dt;
      if (snoreTimer <= 0) {
        snoreSynth.triggerBreath(audioVolume);
        snoreTimer = 3.2 + Math.random() * 0.6;
      }
    } else {
      snoreTimer = 0.55;
    }

    // Determine active head-anchored VFX
    let activeEffect = null;
    let effectIntensity = 1;
    const vfxExprs = new Set(['angry', 'happy', 'surprised', 'sad']);
    if (isSleeping) {
      activeEffect = 'sleep';
      effectIntensity = sleepWeight;
    } else if (reactionActive && vfxExprs.has(reactionExpr)) {
      activeEffect = reactionExpr;
      effectIntensity = reactionIntensity;
    } else if (vfxExprs.has(manualExpr)) {
      activeEffect = manualExpr;
      effectIntensity = 0.9;
    } else if (agentState === 'thinking') {
      activeEffect = 'thinking';
      effectIntensity = 0.9;
    }

    vfx.update(dt, {
      vrm: currentVrm,
      camera,
      effect: activeEffect,
      intensity: effectIntensity,
      enabled: Boolean(settings.vfx_enabled),
    });
  }

  function updateLookAt(dt) {
    const active = Boolean(settings.look_at_cursor) && !isSleeping;
    // States steer the eyes: thinking looks up to the side, working looks down at the "keys"
    // and whatever is in her hands is looked at
    const { thinking, working, reading, searching, planning, delegating, compacting } = leadW;
    const lookUp = envelope((stateAge % 6) - 4.1, 1.8, 0.35, 0.4); // from her clipboard
    const { out } = handout(stateAge);
    const watch = leadW.waiting * envelope((stateAge % 8) - 4.6, 2.6, 0.45, 0.5);
    const focus = Math.min(0.85, thinking + working * (1 - workGlanceW) + reading + searching + planning + delegating + compacting + watch);
    let biasX = thinking * 0.55 * thinkSideW + reading * (((elapsed * 0.55) % 1) - 0.5) * 0.4 +
      searching * Math.sin(stateAge * 0.95 + 0.4) * 0.7 - planning * 0.5 * lookUp - delegating * 0.7 * out + watch * 0.25;
    let biasY = thinking * 0.6 + working * (-0.55 + workGlanceW * 0.75) - reading * 0.6 + searching * 0.1 +
      planning * (-0.55 + 1.15 * lookUp) - delegating * 0.45 * (1 - out) - compacting * 0.6 - watch * 0.6;
    if (idleAction && (idleAction.name === 'glance' || idleAction.name === 'look_around')) {
      const sweep = idleAction.name === 'glance' ? 1 : Math.sin(idleAction.age * 1.9);
      biasX += idleActionW * stateW.idle * idleAction.side * sweep * 0.8;
    }
    if (isSleeping) {
      biasX = 0;
      biasY = 0;
    }
    const cursorK = active ? 1 - focus : 0;
    const goalX = targetGazeX * cursorK + biasX;
    const goalY = targetGazeY * cursorK + biasY;
    // Eyes jump, the head comes after; on a far look she blinks
    if (Math.hypot(goalX - gazeX, goalY - gazeY) > 0.7 && blinkPhase === 0 && blinkTimer > 0.1 && blinkTimer < 2.8) blinkTimer = 0.04;
    const k = Math.min(1, dt * 14);
    gazeX += (goalX - gazeX) * k;
    gazeY += (goalY - gazeY) * k;
    const slow = Math.min(1, dt * 5);
    headGazeX += (gazeX - headGazeX) * slow;
    headGazeY += (gazeY - headGazeY) * slow;
    if (!currentVrm) return;
    const headBone = currentVrm.humanoid?.getNormalizedBoneNode('head');
    if (headBone) headBone.getWorldPosition(tmpHeadPos);
    else tmpHeadPos.set(0, 1.45, 0);
    camera.matrixWorld.extractBasis(tmpCamRight, tmpCamUp, tmpCamFwd);
    lookTarget.position
      .copy(tmpHeadPos)
      .addScaledVector(tmpCamFwd, 1.8)
      .addScaledVector(tmpCamRight, gazeX * 0.75)
      .addScaledVector(tmpCamUp, gazeY * 0.55);
  }

  /** Nothing quick going on: she only breathes, blinks or sleeps. */
  function isCalm() {
    return agentState === 'idle' && !reactionExpr && !activeGesture && !currentAction && !idleAction && !lipTarget.active &&
      Object.values(rests).every((rest) => Math.abs(rest.v) < 0.1);
  }

  function animate(now = performance.now()) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    // A fast screen asks for far more pictures than she needs, and each one costs the same.
    const step = 1000 / (isCalm() ? CALM_FPS : FPS);
    if (now - drawnAt < step - 1) return;
    drawnAt = Math.max(drawnAt + step, now - step);
    const dt = Math.min(clock.getDelta(), 0.1);
    elapsed += dt;

    if (currentVrm) {
      updateTired(dt);
      updateMotion(dt);
      updateLookAt(dt);
      if (currentAction && mixer) {
        mixer.update(dt);
      } else {
        applyPose(currentVrm, elapsed);
      }
      updateExpressions(currentVrm, dt);
      moveTiredShapes(0); // take last frame's off before the expressions are worked out
      currentVrm.update(dt);
      if (currentAction) props.hide();
      else props.update(currentVrm, stateW, stateAge);
      tiredFaceW += ((reactionExpr || manualExpr !== 'neutral' ? 0 : tiredW) - tiredFaceW) * Math.min(1, dt * 6);
      moveTiredShapes(tiredFaceW);
      eyebags.update(tiredW);
      blush.update(settings.blush_on * (settings.blush / 100) * (0.6 + 0.4 * exprWeights.happy)); // deeper when happy or patted
      updateBehaviorsAndVfx(dt);
    }

    controls.update();
    renderer.render(scene, camera);
    asciiView.draw(dt, agentState === 'working');

    frames += 1;
    fpsAccum += dt;
    if (fpsAccum >= 0.5) {
      onFps?.(Math.round(frames / fpsAccum));
      frames = 0;
      fpsAccum = 0;
    }
  }

  animate();

  return {
    loadUrl,
    loadArrayBuffer,
    setSettings(patch, reframe = false) {
      Object.assign(settings, patch);
      renderer.toneMappingExposure = settings.exposure;
      applyLights();
      asciiView.set({ on: patch.ascii, detail: patch.ascii_detail });
      if (patch.tts_volume !== undefined) audioVolume = Number(patch.tts_volume) || 0.9;
      if (patch.idle_sleep_enabled === false && !forcedSleep) wakeUp();
      if (patch.idle_sleep_snore === false) snoreSynth.stop();
      if (patch.default_expression) manualExpr = patch.default_expression;
      if (['appearance_overrides', 'cross_on', 'lipstick_on', 'outfit'].some((k) => patch[k] !== undefined)) applyAppearanceOverrides();
      if (reframe || patch.outfit !== undefined) applyCameraFraming();
    },
    getAppearanceInfo,
    getSettings() {
      return { ...settings };
    },
    setExpression(name) {
      manualExpr = name || 'neutral';
      if (manualExpr !== 'neutral') wakeUp();
    },
    triggerReaction(name, durationOrOpts = 6000, intensity = 0.9) {
      if (!name || name === 'neutral') {
        reactionExpr = null;
        reactionUntil = 0;
        return;
      }
      wakeUp();
      let dur = 6000;
      let strength = intensity;
      if (durationOrOpts && typeof durationOrOpts === 'object') {
        dur = Number(durationOrOpts.durationMs) || 6000;
        strength = durationOrOpts.intensity ?? 0.9;
      } else {
        dur = Number(durationOrOpts) || 6000;
      }
      reactionExpr = name;
      reactionIntensity = Math.max(0.1, Math.min(1, Number(strength) || 0.9));
      reactionUntil = performance.now() + Math.max(500, dur);
    },
    previewTired(ms = 25000) {
      wakeUp();
      tiredPreviewUntil = performance.now() + ms;
      tiredActTimer = 3;
    },
    setAgentState(nextState) {
      const prev = agentState;
      agentState = nextState in stateW ? nextState : 'idle';
      if (agentState !== prev) stateAge = 0;
      if (agentState !== 'idle') wakeUp();
      else if (prev !== 'idle') idleElapsed = 0;
      if (agentState === 'speaking') speakPulse = 1;
    },
    setListeningLevel(level) {
      listeningLevel = Math.max(0, Math.min(1, Number(level) || 0));
    },
    setAudioState({ muted, volume } = {}) {
      if (muted !== undefined) {
        audioMuted = Boolean(muted);
        if (audioMuted) snoreSynth.stop();
      }
      if (volume !== undefined) audioVolume = Math.max(0, Math.min(1, Number(volume) || 0.9));
    },
    wake() {
      wakeUp();
    },
    forceSleep() {
      stopAnimation();
      reactionExpr = null;
      reactionUntil = 0;
      manualExpr = 'neutral';
      forcedSleep = true;
      idleElapsed = Math.max(5, Number(settings.idle_sleep_delay_s) || 30);
    },
    playVrmaBuffer,
    playGesture,
    /** A gesture for something Claude did: only if that move is on, and never over an animation that plays. */
    cueGesture(name) {
      if (settings[`anim_${name}`] !== false && !currentAction) playGesture(name);
    },
    /** Starts one idle move now, see IDLE_MOVES. */
    fidget(name, side = 1) {
      if (!IDLE_ACTIONS.includes(name)) return;
      startIdle(name, side);
    },
    stopAnimation,
    triggerHeadpat,
    triggerPoke,
    setLipSync(levels) {
      if (!levels || !levels.active) {
        lipTarget = { aa: 0, ih: 0, ou: 0, active: false };
        return;
      }
      lipTarget = {
        aa: Math.max(0, Math.min(1, Number(levels.aa) || 0)),
        ih: Math.max(0, Math.min(1, Number(levels.ih) || 0)),
        ou: Math.max(0, Math.min(1, Number(levels.ou) || 0)),
        active: true,
      };
    },
    setMouthFallback(enabled) {
      mouthFallback = Boolean(enabled);
    },
    pulseSpeak() {
      speakPulse = 1;
    },
    resetCamera() {
      applyCameraFraming();
    },
    /** Where she looks when the cursor does not say: -1 to 1, right and up. */
    lookAt(x, y) {
      targetGazeX = x;
      targetGazeY = y;
    },
    /** Leaning out of the mouse's way while it is on her. */
    shyAway(on) {
      shyGoal = on ? 1 : 0;
    },
    /** How far down the picture her eyes end, from 0 (top) to 1. */
    eyeLine() {
      const bones = currentVrm?.humanoid;
      const eye = bones?.getRawBoneNode('leftEye');
      const bone = eye ?? bones?.getRawBoneNode('head');
      if (!bone) return 1;
      bone.getWorldPosition(tmpHeadPos);
      tmpHeadPos.y += eye ? -0.035 : 0.03;
      return THREE.MathUtils.clamp((1 - tmpHeadPos.project(camera).y) / 2, 0, 1);
    },
    /** Roughly where she is in the picture: thick lines [x1, y1, x2, y2, radius], in picture heights from the top left. */
    bodyShape() {
      const bones = currentVrm?.humanoid;
      const at = name => bones?.getRawBoneNode(name)?.getWorldPosition(new THREE.Vector3());
      const head = at('head');
      const hips = at('hips');
      if (!head || !hips) return [];
      const size = head.distanceTo(hips); // the thickness below is in this unit, so it fits small and tall models
      const perMeter = 1 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const line = (from, to, thick) => {
        if (!from || !to) return [];
        const depth = -from.clone().applyMatrix4(camera.matrixWorldInverse).z;
        const [a, b] = [from, to].map(p => p.clone().project(camera));
        return [[(a.x + 1) / 2 * camera.aspect, (1 - a.y) / 2, (b.x + 1) / 2 * camera.aspect, (1 - b.y) / 2, thick * size * perMeter / Math.max(depth, 0.1)]];
      };
      const skull = head.clone().setY(head.y + size * 0.2);
      return [
        ...line(skull, skull, 0.28),
        ...line(head, hips, 0.3), // with her hair and clothes
        ...['left', 'right'].flatMap(side => [['UpperArm', 'LowerArm', 0.2], ['LowerArm', 'Hand', 0.13], ['UpperLeg', 'LowerLeg', 0.24], ['LowerLeg', 'Foot', 0.18]]
          .flatMap(([from, to, thick]) => line(at(side + from), at(side + to), thick))),
      ];
    },
    setOrbitEnabled(enabled) {
      controls.enabled = Boolean(enabled);
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleWindowPointerMove);
      canvas?.removeEventListener('pointerdown', handleCanvasPointerDown);
      canvas?.removeEventListener('pointerup', handleCanvasPointerUp);
      stopAnimation();
      scene.remove(lookTarget);
      eyebags.clear();
      blush.clear();
      props.dispose();
      vfx.dispose();
      asciiView.dispose();
      snoreSynth.dispose();
      ro.disconnect();
      controls.dispose();
      if (currentVrm) {
        scene.remove(currentVrm.scene);
        VRMUtils.deepDispose(currentVrm.scene);
        currentVrm = null;
      }
      renderer.dispose();
    },
  };
}
