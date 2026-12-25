// What your hands do in a headset (0.11.33, Brian 24 Dec 2026: "actually make it good for the meta quest"), the way Meta
// lays it out: you point with a controller or a hand, a short beam shows which way, and a ring sits where it lands; the
// trigger (or a pinch) picks there. The grip (or a pinch that moves) grabs the table: one hand turns it, or slides it
// when it is zoomed in; two hands pull it bigger, push it smaller and turn it. The controllers and hands are drawn, so
// you can see them. With an Xbox controller, in jet flight and in the Sextant, you aim with your head, as on the phone.
// The page's side (which button does what) is src/xr.js; the two share the object xr.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { xr } from '../xr.js';
import { xrRoom } from './xr-eyes.js';
import { toolsMesh } from './tools-ring.js';
import { gTot } from './guide-card.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const BEAM = 0.35, GRAB_START = 0.03; /* (metres: Meta's own length for a controller's beam; how far a pinch moves before it is a grab, not a pick) */
const hands = {}, room = new THREE.Matrix4(), m1 = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), ray = new THREE.Ray(), plane = new THREE.Plane(), camInv = new THREE.Matrix4();
let made = false, pend = null, shade = null, shadeA = 0, grabKey = '';
const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, fog: false, ...o });

function make() { made = true;
  const strip = new OffscreenCanvas(4, 64), g = strip.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(1, 'rgba(255,255,255,0.9)'); g.fillStyle = f; g.fillRect(0, 0, 4, 64);
  const beamMat = flat(0xf0ebe4, { map: new THREE.CanvasTexture(strip), transparent: true, depthWrite: false }), dark = flat(0x3a342e), mid = flat(0x5a5148), lit = flat(0xc9854a), skin = flat(0xb8aea2), ball = new THREE.SphereGeometry(1, 10, 8);
  for (const h of ['left', 'right']) {
    const s = hands[h] = { seen: false, hold: false, o: new THREE.Vector3(), d: new THREE.Vector3(), at: new THREE.Vector3(), was: new THREE.Vector3(), from: null, body: new THREE.Group(), aim: new THREE.Group(), joints: new THREE.InstancedMesh(ball, skin, 25) };
    // a plain controller (our own shape, not Meta's): the handle along the grip, the round face with its stick, the trigger
    const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; s.body.add(m); };
    add(new THREE.CapsuleGeometry(0.016, 0.075, 4, 12), dark, 0, 0, 0.02, Math.PI / 2); add(new THREE.CylinderGeometry(0.026, 0.024, 0.016, 24), mid, 0, 0.012, -0.045);
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 12), dark, 0, 0.024, -0.05); add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 12), lit, h === 'left' ? 0.012 : -0.012, 0.021, -0.034); add(new THREE.BoxGeometry(0.014, 0.02, 0.012), dark, 0, -0.008, -0.064);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0024, BEAM, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -BEAM / 2 - 0.02), beamMat); beam.renderOrder = 28; s.aim.add(beam);
    s.joints.frustumCulled = false; for (const o of [s.body, s.aim, s.joints]) { o.visible = false; o.matrixAutoUpdate = false; V.scene.add(o); } }
  // Comfort: while you slide over the ground or bank, the rim of the picture darkens (Meta's advice for smooth moving)
  const c = new OffscreenCanvas(256, 256), k = c.getContext('2d'), r = k.createRadialGradient(128, 128, 30, 128, 128, 76); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,1)'); k.fillStyle = r; k.fillRect(0, 0, 256, 256);
  shade = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); shade.position.z = -0.36; shade.renderOrder = 49; shade.visible = false; V.cam.add(shade); }

// where the controllers and hands are in this picture, and the line you point along. True when a hand points; false when
// you aim with your head (rayO, rayD are left alone then).
export function handsPoint(aimHead) {
  if (!made) make(); const x = V.renderer.xr, f = x.getFrame && x.getFrame(), ref = x.getReferenceSpace(), pad = xr.scheme === 'pad'; xrRoom(room); xr.mode = V.mode;
  for (const h in hands) { hands[h].seen = hands[h].hold = false; }
  if (f && !pad) for (const src of xr.session ? xr.session.inputSources : []) { const s = hands[src.handedness], pose = s && f.getPose(src.targetRaySpace, ref); if (!pose) continue;
    s.seen = true; m1.fromArray(pose.transform.matrix).premultiply(room); s.aim.matrix.copy(m1); s.o.setFromMatrixPosition(m1); s.d.set(0, 0, -1).transformDirection(m1); s.at.copy(s.o);
    const grip = src.gripSpace && f.getPose(src.gripSpace, ref); if (grip) { m1.fromArray(grip.transform.matrix).premultiply(room); s.at.setFromMatrixPosition(m1); s.body.matrix.copy(m1); }
    let n = 0; if (src.hand && f.getJointPose) for (const js of src.hand.values()) { const j = f.getJointPose(js, ref); if (!j || n > 24) continue; m1.fromArray(j.transform.matrix).premultiply(room).scale(v1.setScalar(Math.min(0.009, j.radius || 0.007))); s.joints.setMatrixAt(n++, m1); }
    s.joints.count = n; if (n) s.joints.instanceMatrix.needsUpdate = true; s.body.visible = !!grip && !src.hand;
    // held: a controller's grip, or a hand's pinch once it has moved. A pinch keeps pointing where it began, so closing
    // the fingers does not shake the aim off what you meant.
    const p = xr.pinch[src.handedness], btn = src.gamepad && src.gamepad.buttons[1];
    if (p) { if (!p.o) { p.o = s.o.clone(); p.d = s.d.clone(); p.at = s.at.clone(); } if (!p.moved && p.at.distanceTo(s.at) > GRAB_START) p.moved = true; if (p.moved) s.hold = true; else { s.o.copy(p.o); s.d.copy(p.d); } }
    else if (!src.hand && btn && btn.pressed) s.hold = true; }
  if (!hands[xr.hand].seen) { const o = xr.hand === 'left' ? 'right' : 'left'; if (hands[o].seen) xr.hand = o; }
  const now = hands[xr.hand], points = now.seen && !aimHead;
  for (const h in hands) { const s = hands[h]; s.joints.visible = s.seen && s.joints.count > 0 && !xr.fly; s.body.visible = s.body.visible && s.seen && !xr.fly; s.aim.visible = points && s === now && !s.hold; for (const o of [s.body, s.aim, s.joints]) o.matrixWorldNeedsUpdate = true; }
  xr.wheel = null; if (points) { V.rayO.copy(now.o); V.rayD.copy(now.d); if (toolsMesh && V.toolsNow.open) wheel(); }
  return points; }

// what is pointed at on the Tools wheel: a place on it (its number), 'mid' (back) or 'out' (off the wheel: close)
function wheel() { xr.wheel = 'out'; toolsMesh.updateMatrixWorld(); plane.setFromNormalAndCoplanarPoint(v1.set(0, 0, 1).applyQuaternion(toolsMesh.quaternion), toolsMesh.position); ray.set(V.rayO, V.rayD);
  if (!ray.intersectPlane(plane, v2)) return; v3.copy(v2); toolsMesh.worldToLocal(v3); const R = toolsMesh.geometry.parameters.width / 2, r = Math.hypot(v3.x, v3.y) / R; if (r > 1) return;
  xr.wheelAt = v2.clone(); if (r < 0.34) { xr.wheel = 'mid'; return; }
  const n = V.toolsNow.items.length, a = Math.atan2(v3.x, v3.y); xr.wheel = ((Math.round((a * n) / (2 * Math.PI)) % n) + n) % n; } /* (the first is at the top, and they go round clockwise) */

// the ring, put where the line lands and kept one size to the eye; with nothing there, no ring (the beam still shows the
// way). at: that spot, in the view's own metres, or null. Aiming with the head it is back in the middle of the view.
export function handsRing(points, at, ring, pulse) {
  if (points && xr.wheel != null) at = xr.wheel === 'out' ? null : xr.wheelAt;
  if (!points) { ring.position.set(0, 0, -1.25); ring.scale.setScalar(1); ring.visible = true; pulse.position.copy(ring.position); return; }
  ring.visible = !!at; if (!at) return; camInv.copy(V.cam.matrixWorld).invert(); v1.copy(at).applyMatrix4(camInv); if (v1.z > -0.06) { ring.visible = false; return; }
  ring.position.copy(v1).multiplyScalar(0.99); ring.scale.setScalar(Math.max(0.2, v1.length()) / 1.25); pulse.position.copy(ring.position); }
export const ringScale = (ring) => ring.scale.x;
// where a panel is met by the line (its hit is known already: this is only the spot)
export function onPanel(p) { plane.setFromNormalAndCoplanarPoint(v1.set(0, 0, 1).applyQuaternion(p.quaternion), p.position); ray.set(V.rayO, V.rayD); return ray.intersectPlane(plane, v2) ? v2 : null; }

// a pick asked for by the page: made in the next picture, once the line of the hand that asked is known
export function handsTap(by, h) { if (h && hands[h] && h !== xr.hand) { xr.hand = h; xr.n.swaps++; } pend = { by }; }
export function handsTaken() { const p = pend; pend = null; if (p) xr.n.picks++; return p; }

// grabbing, once a picture
export function handsGrab(slideLim, TABLE_W, TABLE_AT) {
  const on = ['left', 'right'].filter((h) => hands[h].hold), ok = on.length && (V.mode === 'table' || V.mode === 'globe') && !V.fadeAct && !V.menuOn && !V.toolsNow.open, key = ok ? on.join('+') : '';
  xr.held = key; if (!key) { grabKey = ''; return; }
  if (key !== grabKey) { if (!grabKey) { xr.n.grabs++; if (V.mode === 'table') gTot.tableMoved++; V.note('a grab'); } grabKey = key; for (const h of on) hands[h].was.copy(hands[h].at); return; } /* (a hand joins or lets go: start again from here, so nothing jumps) */
  const a = hands[on[0]], b = on[1] && hands[on[1]], tv = V.tv, globe = V.mode === 'globe'; let zoom = 1, turn = 0; v1.copy(a.at).sub(a.was);
  if (b) { v1.add(b.at).sub(b.was).multiplyScalar(0.5); v2.copy(b.at).sub(a.at); v3.copy(b.was).sub(a.was); zoom = Math.max(0.8, Math.min(1.25, Math.max(0.05, v2.length()) / Math.max(0.05, v3.length()))); if (Math.hypot(v2.x, v2.z) > 0.08 && Math.hypot(v3.x, v3.z) > 0.08) turn = Math.atan2(v2.x, v2.z) - Math.atan2(v3.x, v3.z); }
  else if (!globe && tv.zoom <= 1.02) { v2.copy(a.at).sub(TABLE_AT); v3.copy(a.was).sub(TABLE_AT); if (Math.hypot(v2.x, v2.z) > 0.12 && Math.hypot(v3.x, v3.z) > 0.12) turn = Math.atan2(v2.x, v2.z) - Math.atan2(v3.x, v3.z); }
  turn = Math.atan2(Math.sin(turn), Math.cos(turn)); for (const h of on) hands[h].was.copy(hands[h].at);
  if (globe) { const g = V.globe, z = g.view.zoom; if (b) { g.zoomBy(zoom * zoom); g.spinBy(turn / z); } else { g.spinBy((v1.x * 2.5) / z); g.tiltBy((v1.y * 2.5) / z); } return; }
  tv.zoom = Math.max(0.5, Math.min(8, tv.zoom * zoom)); tv.yaw += turn;
  if (tv.zoom > 1.02) { const s = (TABLE_W / V.size) * tv.zoom; v1.y = 0; v1.divideScalar(s).applyAxisAngle(V.UP, -V.world.rotation.y); tv.cx -= v1.x; tv.cz -= v1.z; } else tv.cx = tv.cz = 0;
  const lim = slideLim(); tv.cx = Math.max(-lim, Math.min(lim, tv.cx)); tv.cz = Math.max(-lim, Math.min(lim, tv.cz)); V.setMode('table'); }

// the rim, darkened as you move (Comfort)
export function handsShade(dt) { if (!shade) return; const w = V.walkIn, on = V.mode === 'stand' && xr.comfort && !V.fadeAct; let k = 0;
  if (on && xr.fly === 'jet') k = Math.min(0.6, Math.abs(V.fl.lean()) * 2); else if (on && !xr.fly && w) k = Math.min(0.85, Math.hypot(w.x, w.y));
  shadeA += (k - shadeA) * Math.min(1, dt * 6); shade.visible = shadeA > 0.02; shade.material.opacity = shadeA; }
// the session has ended: nothing of the hands is left in the scene's picture
export function handsAway(ring, pulse) { if (!made) return; for (const h in hands) for (const o of [hands[h].body, hands[h].aim, hands[h].joints]) o.visible = false; shade.visible = false; shadeA = 0; pend = null; grabKey = ''; handsRing(false, null, ring, pulse); }
export const handsStats = () => ({ scheme: xr.scheme, hand: xr.hand, fly: xr.fly, held: xr.held, wheel: xr.wheel, beam: made && hands[xr.hand].aim.visible, shade: Math.round(shadeA * 100) / 100, ...xr.n });
