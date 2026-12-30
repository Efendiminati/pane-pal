// What she holds: a book, a clipboard with a pencil, a ball of paper and sheets to hand out.
// They are not part of her model, so every frame they are put in her hands, turned the way the hands are.
import * as THREE from 'three';

export const SQUEEZE_S = 4.2; // one ball of paper, from loose to tiny
/** How far apart her hands are while she squeezes the paper: 1 loose, 0 tiny. */
export function squeeze(age) {
  const p = (age % SQUEEZE_S) / SQUEEZE_S;
  if (p < 0.14) return THREE.MathUtils.smoothstep(p, 0, 0.14); // a new one
  if (p > 0.82) return 0;
  const k = (p - 0.14) / 0.68; // four hard squeezes, each springing back a little
  return Math.max(0, 1 - k + Math.sin(k * Math.PI * 8) * 0.09 * (1 - k));
}

export const HANDOUT_S = 2.4; // one sheet, from the pile to somebody
/** How far her arm is out with a sheet, and how far that sheet has flown. */
export function handout(age) {
  const p = (age % HANDOUT_S) / HANDOUT_S;
  const out = THREE.MathUtils.smoothstep(p, 0.18, 0.45) * (1 - THREE.MathUtils.smoothstep(p, 0.68, 0.95));
  return { out, held: p > 0.1 && p < 0.5, flown: THREE.MathUtils.clamp((p - 0.5) / 0.3, 0, 1), turn: Math.floor(age / HANDOUT_S) };
}

const material = color => new THREE.MeshToonMaterial({ color, side: THREE.DoubleSide });

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
  mesh.position.set(x, y, z);
  return mesh;
}

function group(...parts) {
  const made = new THREE.Group();
  made.add(...parts);
  made.visible = false;
  return made;
}

function makeBook() {
  const W = 0.105;
  const H = 0.155;
  const half = side => {
    const it = new THREE.Group();
    it.add(box(W, H, 0.005, 0xb8324a, (side * W) / 2), box(W * 0.94, H * 0.93, 0.012, 0xf6efe0, (side * W) / 2, 0, -0.008));
    it.add(box(W * 0.5, 0.006, 0.001, 0xf2c14e, (side * W) / 2, H * 0.27, 0.003), box(W * 0.5, 0.006, 0.001, 0xf2c14e, (side * W) / 2, -H * 0.27, 0.003));
    it.rotation.y = side * 0.42; // open towards her
    return it;
  };
  const page = new THREE.Group();
  page.add(box(W * 0.92, H * 1.04, 0.001, 0xffffff, W * 0.46, 0.006));
  const book = group(half(1), half(-1), page);
  book.userData.page = page;
  return book;
}

function makeClipboard() {
  return group(
    box(0.165, 0.225, 0.006, 0xc9a472),
    box(0.146, 0.196, 0.002, 0xfbfaf4, 0, -0.008, -0.005),
    box(0.06, 0.022, 0.014, 0xc3c9d2, 0, 0.11, 0),
    box(0.024, 0.016, 0.01, 0xc3c9d2, 0, 0.126, 0),
  );
}

function makePencil() {
  const at = (mesh, y) => { mesh.position.y = y; return mesh; };
  return group(
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.1, 6), material(0xf2b632)), 0.03),
    at(new THREE.Mesh(new THREE.ConeGeometry(0.0045, 0.014, 6).rotateX(Math.PI), material(0x3a3128)), -0.027),
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.0047, 0.0047, 0.013, 6), material(0xef8a9d)), 0.086),
  );
}

function makeBall() {
  const shape = new THREE.IcosahedronGeometry(1, 2);
  const at = shape.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    // The same corner always moves the same way, so the paper has no holes.
    const dent = Math.sin(v.x * 9.1 + v.y * 5.3) * Math.sin(v.y * 8.7 - v.z * 6.1) * Math.cos(v.z * 7.9 + v.x * 3.7);
    v.multiplyScalar(1 + dent * 0.24);
    at.setXYZ(i, v.x, v.y, v.z);
  }
  shape.computeVertexNormals();
  return group(new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ color: 0xf4f1e8, flatShading: true })));
}

export function createProps(scene) {
  const book = makeBook();
  const clipboard = makeClipboard();
  const pencil = makePencil();
  const ball = makeBall();
  const pile = group(...[0, 1, 2, 3].map(i => box(0.1, 0.0025, 0.135, i % 2 ? 0xffffff : 0xdfe6f2, (i % 3) * 0.003, i * 0.003, (i % 2) * 0.004)));
  const sheet = group(box(0.1, 0.135, 0.002, 0xffffff), ...[0, 1, 2].map(i => box(0.066, 0.007, 0.003, 0x8fa3c4, 0, 0.035 - i * 0.03)));
  const all = [book, clipboard, pencil, ball, pile, sheet];
  scene.add(...all);
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const turned = new THREE.Matrix4();
  const lean = new THREE.Quaternion();
  let size = 1;

  /** The middle of a palm: between the wrist and the root of the middle finger. */
  function palm(vrm, side, out) {
    const hand = vrm.humanoid.getRawBoneNode(`${side}Hand`);
    if (!hand) return false;
    hand.getWorldPosition(out);
    const finger = vrm.humanoid.getRawBoneNode(`${side}MiddleProximal`);
    if (finger) out.lerp(finger.getWorldPosition(tmp), 0.85);
    return true;
  }

  /** Which way a hand points: `along` its fingers, `across` to the thumb and `out` of the palm. */
  function frame(vrm, side) {
    const at = name => vrm.humanoid.getRawBoneNode(side + name)?.getWorldPosition(new THREE.Vector3());
    const [wrist, index, middle, little] = ['Hand', 'IndexProximal', 'MiddleProximal', 'LittleProximal'].map(at);
    if (!wrist || !index || !middle || !little) return null;
    const along = middle.clone().sub(wrist).normalize();
    const out = along.clone().cross(index.sub(little)).normalize().multiplyScalar(side === 'left' ? 1 : -1);
    const across = out.clone().cross(along).multiplyScalar(side === 'left' ? 1 : -1);
    return { root: middle, along, across, out };
  }

  /** Puts a prop on a hand, measured from the root of the middle finger. `y` and `z` are where its own top and front go. */
  function hold(it, hand, [along, across, out], y, z) {
    it.position.copy(hand.root).addScaledVector(hand.along, along * size)
      .addScaledVector(hand.across, across * size).addScaledVector(hand.out, out * size);
    it.quaternion.setFromRotationMatrix(turned.makeBasis(tmp.crossVectors(y, z), y, z));
  }

  /** The end of a finger; the last bone stops one joint before it. */
  function tip(vrm, name, before) {
    const last = vrm.humanoid.getRawBoneNode(name);
    const joint = vrm.humanoid.getRawBoneNode(before);
    if (!last || !joint) return null;
    const end = last.getWorldPosition(new THREE.Vector3());
    return end.add(end.clone().sub(joint.getWorldPosition(tmp)).multiplyScalar(0.8));
  }

  return {
    /** The props are made for her height; a taller or smaller model gets bigger or smaller ones. */
    fit(vrm) {
      const head = vrm.humanoid.getRawBoneNode('head');
      if (head) size = THREE.MathUtils.clamp(head.getWorldPosition(tmp).y / 1.35, 0.3, 3);
    },
    /** `weights` say how much she is in each pose, `age` for how long she has been in this one. */
    update(vrm, weights, age) {
      for (const it of all) it.visible = false;
      if (!palm(vrm, 'left', L) || !palm(vrm, 'right', R)) return;
      const show = (it, w) => {
        const k = THREE.MathUtils.smoothstep(w, 0.45, 0.95) * size;
        it.visible = k > 0.01;
        it.scale.setScalar(Math.max(k, 0.001));
        return it.visible;
      };
      if (show(book, weights.reading)) {
        book.position.addVectors(L, R).multiplyScalar(0.5);
        book.position.y += 0.035 * size;
        book.position.z += 0.006 * size;
        book.rotation.set(0.42, 0, Math.atan2(L.y - R.y, L.x - R.x));
        const p = THREE.MathUtils.smoothstep((age % 3.6) / 3.6, 0.72, 0.94);
        book.userData.page.rotation.y = 0.5 + p * (Math.PI - 1); // over her side, from one half to the other
        book.userData.page.visible = p > 0 && p < 1;
      }
      const left = frame(vrm, 'left');
      const right = frame(vrm, 'right');
      if (left && show(clipboard, weights.planning)) {
        // Its back on her fingers, its edge between them and the thumb
        const { across, out } = left;
        hold(clipboard, left, [0.08, 0.02, 0.02], across, out.clone().negate());
      }
      const thumb = tip(vrm, 'rightThumbDistal', 'rightThumbProximal');
      const index = tip(vrm, 'rightIndexDistal', 'rightIndexIntermediate');
      if (right && thumb && index && show(pencil, weights.planning)) {
        // Between thumb and index finger, leaning on the root of the index finger
        pencil.position.addVectors(thumb, index).multiplyScalar(0.5);
        const rest = vrm.humanoid.getRawBoneNode('rightIndexProximal').getWorldPosition(new THREE.Vector3())
          .addScaledVector(right.across, 0.012 * size);
        pencil.quaternion.setFromUnitVectors(tmp.set(0, 1, 0), rest.sub(pencil.position).normalize());
      }
      if (show(ball, weights.compacting)) {
        ball.position.addVectors(L, R).multiplyScalar(0.5);
        const wide = Math.max(0.022 * size, L.distanceTo(R) / 2 - 0.012 * size);
        const k = ball.scale.x / size;
        ball.scale.set(wide * k, (0.03 * size + wide * 0.75) * k, (0.03 * size + wide * 0.7) * k);
        ball.rotation.set(age * 0.5, Math.floor(age / SQUEEZE_S) * 1.7, 0);
      }
      if (left && show(pile, weights.delegating)) {
        // Flat on her palm and fingers, the thumb on top
        hold(pile, left, [0.06, -0.01, 0.021], left.out, left.along);
        pile.quaternion.multiply(lean.setFromAxisAngle(tmp.set(1, 0, 0), 0.09));
      }
      const { held, flown, turn } = handout(age);
      if (right && (held || (flown > 0 && flown < 1)) && show(sheet, weights.delegating)) {
        // Its lower end between her thumb and fingers, until it flies off
        hold(sheet, right, [0.075, -0.008, 0.016], right.along, right.out);
        sheet.position.add(tmp.set(-flown * 0.08 * size, flown * (turn % 2 ? 0.16 : 0.02) * size, 0));
        sheet.rotateZ(flown * 1.4);
        sheet.scale.multiplyScalar(1 - flown * flown);
      }
    },
    hide() {
      for (const it of all) it.visible = false;
    },
    dispose() {
      for (const it of all) {
        scene.remove(it);
        it.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
      }
    },
  };
}
