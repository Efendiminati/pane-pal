// Tired shadows under the eyes and blush on the cheeks: soft patches laid on the face, following the head.
import * as THREE from 'three';

const EYE_GAP = 0.083; // between the eyes of the model the sizes below were drawn for, in meters
const COLUMNS = 12;

// A patch takes its color away from the skin (skin x (1 - patch)), so it looks right in any light and
// black means no change. Sizes and distances from the eye are in meters; `out` is away from the nose.
const EYEBAGS = {
  width: 0.046, height: 0.026, out: -0.003, down: 0.0195, blur: 6, color: '#578a69',
  strength: 0.13, // 1 looks like a black eye
  // A crescent along the lower lid that sags toward the nose
  draw(q, side) {
    q.moveTo(14, 16);
    q.quadraticCurveTo(48, 32, 82, 16);
    q.quadraticCurveTo(side > 0 ? 40 : 56, 66, 14, 16);
  },
};
const BLUSH = {
  width: 0.05, height: 0.032, out: 0.006, down: 0.034, blur: 9, color: '#007a46',
  strength: 0.4,
  draw(q) {
    q.ellipse(48, 32, 25, 12, 0, 0, Math.PI * 2);
  },
};

function patch(kind, side) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const q = c.getContext('2d');
  q.fillStyle = '#000000';
  q.fillRect(0, 0, 96, 64);
  q.filter = `blur(${kind.blur}px)`;
  q.fillStyle = kind.color;
  q.beginPath();
  kind.draw(q, side);
  q.fill();
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, toneMapped: false,
    side: THREE.DoubleSide, blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, // the window behind her is see-through
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(kind.width, kind.height, COLUMNS, 6), material);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  return mesh;
}

// Where the drawn eye is: the middle of the vertices its bone moves (the bone itself can sit elsewhere).
function eyeCenter(root, bone) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { skinIndex, skinWeight } = o.geometry.attributes;
    const mine = o.skeleton.bones.indexOf(bone);
    if (mine < 0) return;
    // attributes can be shared between meshes, so only look at the vertices this one draws
    const index = o.geometry.index;
    const n = index ? index.count : skinIndex.count;
    for (let i = 0; i < n; i++) {
      const k = index ? index.getX(i) : i;
      for (let j = 0; j < 4; j++) {
        if (skinIndex.getComponent(k, j) === mine && skinWeight.getComponent(k, j) > 0.5) {
          box.expandByPoint(o.localToWorld(o.getVertexPosition(k, v)));
          break;
        }
      }
    }
  });
  return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
}

export const createEyebags = (scene) => createPatches(scene, EYEBAGS);
export const createBlush = (scene) => createPatches(scene, BLUSH);

function createPatches(scene, kind) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  let head = null;
  const turn = new THREE.Quaternion(); // VRM 0.x heads face the other way

  function clear() {
    head = null;
    group.visible = false;
    for (const m of [...group.children]) {
      group.remove(m);
      m.geometry.dispose();
      m.material.map.dispose();
      m.material.dispose();
    }
  }
  function follow() {
    head.getWorldPosition(group.position);
    head.getWorldQuaternion(group.quaternion).multiply(turn);
  }

  // Lays the patches on the face. An avatar without eye bones or a face to hit gets none.
  function fit(vrm) {
    clear();
    const h = vrm.humanoid;
    head = h?.getNormalizedBoneNode('head');
    const eyes = ['rightEye', 'leftEye'].map((n) => h?.getRawBoneNode(n));
    if (!head || !eyes[0] || !eyes[1]) return clear();
    turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), vrm.meta?.metaVersion === '0' ? Math.PI : 0);
    vrm.scene.updateMatrixWorld(true);
    follow();
    group.updateMatrixWorld(true);
    const at = eyes.map((e) => eyeCenter(vrm.scene, e));
    if (!at[0] || !at[1]) return clear();
    at.forEach((e) => group.worldToLocal(e));
    const size = Math.abs(at[1].x - at[0].x) / EYE_GAP;
    if (!(size > 0.2 && size < 5)) return clear();
    const face = [];
    vrm.scene.traverse((o) => o.isMesh && o.visible && o.morphTargetInfluences?.length && face.push(o));
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(group.quaternion);
    const ray = new THREE.Raycaster();
    const from = 0.3 * size;
    for (const [k, eye] of at.entries()) {
      const mesh = patch(kind, k ? 1 : -1);
      const p = mesh.geometry.attributes.position;
      let missed = 0;
      // From the cheek up: a ray into the eye opening goes deep, so a row stays near the one below it
      for (let i = p.count - 1; i >= 0; i--) {
        const x = eye.x + (p.getX(i) + (k ? kind.out : -kind.out)) * size;
        const y = eye.y + (p.getY(i) - kind.down) * size;
        ray.set(group.localToWorld(new THREE.Vector3(x, y, eye.z + from)), dir);
        const hit = ray.intersectObjects(face, false)[0];
        const below = i + COLUMNS + 1 < p.count ? p.getZ(i + COLUMNS + 1) - 0.0008 * size : -Infinity;
        if (!hit) missed++;
        const z = Math.max(hit ? eye.z + from - hit.distance + 0.0015 * size : -Infinity, below);
        p.setXYZ(i, x, y, Number.isFinite(z) ? z : eye.z);
      }
      p.needsUpdate = true;
      group.add(mesh);
      if (missed > p.count / 4) return clear();
    }
  }

  return {
    fit,
    clear,
    update(strength) {
      group.visible = Boolean(head) && strength > 0.01;
      if (!group.visible) return;
      follow();
      for (const m of group.children) m.material.color.setScalar(strength * kind.strength);
    },
  };
}
