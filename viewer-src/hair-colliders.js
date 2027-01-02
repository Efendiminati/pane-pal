// What her hair bumps into. The bundled models bring colliders for a slim body: the locks in front sink into the loose
// shirt, arms cut through them and fingers touch nothing. These follow the shirt, the whole forearm and the fingers.
import * as THREE from 'three';
import { VRMSpringBoneCollider, VRMSpringBoneColliderShapeCapsule } from '@pixiv/three-vrm';

// The shirt, measured on the models: height, how far it reaches in front and behind (meters). A lock is thicker than its
// bone, so the front is 12 mm short: with the full depth her hair floats off the shirt.
const SHIRT = [
  [1.3, 0.035, 0.088], [1.25, 0.081, 0.09], [1.2, 0.116, 0.088], [1.15, 0.119, 0.087],
  [1.1, 0.119, 0.091], [1.05, 0.117, 0.096], [1, 0.117, 0.104], [0.95, 0.118, 0.114],
];
const ROUND = 0.045; // of the shirt's sides
const SIDE = 0.1; // how far from the middle its flat part goes
const FRONT_LOCKS = /Hair\d_1[12]$/;
const LOCK_THICK = 0.028;

/** Gives her hair the colliders above. Call it before she is posed: the places are measured with her arms out. */
export function fitHair(vrm) {
  const joints = [...(vrm.springBoneManager?.joints ?? [])].filter(joint => /Hair/.test(joint.bone.name));
  if (!joints.length) return;
  const bone = name => vrm.humanoid.getRawBoneNode(name);
  const at = name => bone(name)?.getWorldPosition(new THREE.Vector3());
  const capsule = (name, from, to, radius) => {
    const on = bone(name);
    if (!on || !from || !to) return [];
    const it = new VRMSpringBoneCollider(new VRMSpringBoneColliderShapeCapsule({ offset: on.worldToLocal(from.clone()), tail: on.worldToLocal(to.clone()), radius }));
    on.add(it);
    return [it];
  };
  vrm.scene.updateMatrixWorld(true);

  const arms = ['left', 'right'].flatMap(side => [
    ...capsule(`${side}LowerArm`, at(`${side}LowerArm`), at(`${side}Hand`), 0.05),
    ...capsule(`${side}Hand`, at(`${side}Hand`), at(`${side}MiddleProximal`), 0.032),
    ...['Index', 'Middle', 'Little'].flatMap(finger => [
      ...capsule(`${side}${finger}Proximal`, at(`${side}${finger}Proximal`), at(`${side}${finger}Intermediate`), 0.014),
      ...capsule(`${side}${finger}Intermediate`, at(`${side}${finger}Intermediate`), at(`${side}${finger}Distal`), 0.014),
    ]),
  ]);
  const spine = ['hips', 'spine', 'chest', 'upperChest'].filter(bone);
  const shirt = SHIRT.flatMap(([y, front, back]) => {
    const on = spine.reduce((best, name) => (at(name).y <= y + 0.02 ? name : best));
    return [front - ROUND, ROUND - back].flatMap(z =>
      capsule(on, new THREE.Vector3(-SIDE, y, z), new THREE.Vector3(SIDE, y, z), ROUND));
  });
  // The shirt comes last, so squeezed between the two a lock stays out of it
  for (const joint of joints) {
    joint.colliderGroups = [...joint.colliderGroups, { colliders: arms }, { colliders: shirt }];
    if (FRONT_LOCKS.test(joint.bone.name)) joint.settings.hitRadius = LOCK_THICK;
    // The manager only follows colliders it saw when the joint came in
    vrm.springBoneManager.deleteJoint(joint);
    vrm.springBoneManager.addJoint(joint);
  }
}
