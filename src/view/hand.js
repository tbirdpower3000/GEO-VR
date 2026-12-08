// your hand, as the camera sees it
// The hand finder's 21 points (in parts of the camera's picture) are drawn as joints and bones 45 cm ahead, in
// the direction the camera sees each one, as VR Portal does. The back camera looks the
// same way as your eyes, so the drawn hand sits about where your real hand is.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const BONES = [0, 1, 1, 2, 2, 3, 3, 4, 0, 5, 5, 6, 6, 7, 7, 8, 5, 9, 9, 10, 10, 11, 11, 12, 9, 13, 13, 14, 14, 15, 15, 16, 13, 17, 0, 17, 17, 18, 18, 19, 19, 20];
let handJoints = null, handBones = null;
const hp = new THREE.Vector3(), mtx = new THREE.Matrix4();
function makeHand() {
  handJoints = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0042, 10, 8), new THREE.MeshBasicMaterial({ color: 0x6cc4e6, depthTest: false, transparent: true, opacity: 0.6, fog: false }), 21);
  handJoints.renderOrder = 40; handJoints.frustumCulled = false; handJoints.visible = false; V.cam.add(handJoints);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 3), 3));
  handBones = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x6cc4e6, depthTest: false, transparent: true, opacity: 0.6, fog: false }));
  handBones.renderOrder = 39; handBones.frustumCulled = false; handBones.visible = false; V.cam.add(handBones);
}
const jp = new Float32Array(63);
// With ARKit (the iPhone app), the points come already in metres from the camera, at the distance the LiDAR measured.
const camQi = new THREE.Quaternion();
function placeHand(now) {
  const on = !!(V.handRel || V.handPtsIn) && now - V.handSeen < 300; handJoints.visible = handBones.visible = on; if (!on) return;
  const k = 2 * Math.tan((V.camAcross * V.D) / 2), c = Math.cos(V.rot * V.D), sn = Math.sin(V.rot * V.D), H2 = V.handPtsIn; camQi.copy(V.cam.quaternion).invert();
  for (let i = 0; i < 21; i++) { if (V.handRel) hp.set(V.handRel[i * 3], V.handRel[i * 3 + 1], V.handRel[i * 3 + 2]).applyQuaternion(camQi);
    else { const px = (H2[i * 3] - 0.5) * k, py = (0.5 - H2[i * 3 + 1]) * k * V.picAspect; hp.set(px * c - py * sn, px * sn + py * c, -1).normalize().multiplyScalar(0.45); }
    jp[i * 3] = hp.x; jp[i * 3 + 1] = hp.y; jp[i * 3 + 2] = hp.z; mtx.makeTranslation(hp.x, hp.y, hp.z); handJoints.setMatrixAt(i, mtx); }
  const bp = handBones.geometry.attributes.position.array; for (let b = 0; b < BONES.length; b++) { bp[b * 3] = jp[BONES[b] * 3]; bp[b * 3 + 1] = jp[BONES[b] * 3 + 1]; bp[b * 3 + 2] = jp[BONES[b] * 3 + 2]; }
  handBones.geometry.attributes.position.needsUpdate = true; handJoints.instanceMatrix.needsUpdate = true;
  const col = V.pinch ? V.ACCENT : V.CHALK; /* (chalk, flashing sandstone at the moment of a pinch: sandstone is the action) */ handJoints.material.color.set(col); handBones.material.color.set(col);
}

 /* (set here and read in src/view/panels.js) */

 /* (set here and read in src/view/hud.js) */

 /* (set here and read in src/view/sources-card.js) */

 /* (set here and read in src/view/tools-ring.js) */

 /* (set here and read in src/view/guide-card.js) */

export { camQi, hp, makeHand, placeHand, handJoints, handBones };
