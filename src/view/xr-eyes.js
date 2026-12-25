// The headset's eyes (WebXR: Meta Quest and others), the view's side; the page's side is src/xr.js. Each picture, the
// head's place and turn come from the headset (xrHead), and the scene is drawn once for each eye with the eye's own place
// and picture shape (xrRender), straight to the headset. Each eye is drawn with a plain camera, the way the phone's lens
// view draws them, not with three.js's camera for both eyes at once: that one cuts the table's edges (clipTable) as seen
// from between the eyes, so they would be about 3 cm off in each eye.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { xr } from '../xr.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const xrv = { jump: false, on: false, eyes: [], w: 0, h: 0, lost: 0 };
const headM = new THREE.Matrix4(), headInv = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), rig = new THREE.Matrix4(), rigT = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0); let rigged = false, session = null, near = 0, far = 0;

async function xrBegin(s, draw, ended) { const r = V.renderer, x = r.xr;
  x._useLayers = false; /* (three.js's older of its two ways, one picture for both eyes: the one the emulated headset of the checks can run too) */
  x.setReferenceSpaceType('local'); /* (nought is your head when it starts, as with ARKit) */
  s.addEventListener('end', () => { setTimeout(() => smooth(0)); /* (a moment later: three.js, told of the same end just after this, puts that kept picture away itself, and stops part way if it is gone) */ r.setAnimationLoop(null); xrv.on = false; session = null; ended(); }, { once: true });
  await r.setAnimationLoop(draw); /* (before the session: three.js then calls it with each of the headset's pictures) */
  await x.setSession(s); x.enabled = false; /* (three.js keeps the session and its pictures; the eyes are drawn here) */
  x.setFoveation(xr.slow ? 1 : 0.5); /* (the picture's rim, where the lenses blur, drawn coarser: smooth before sharp) */ session = s; rig.identity(); rigged = false; near = far = 0; xrv.on = true;
 }
// the look's smoothing of edges, as in the lens view: set after the session is made, so the headset's own picture is not
// smoothed a second time. three.js keeps the picture it draws into, so that is made again when the smoothing changes.
function smooth(n) { const r = V.renderer; if (r._samples === n) return; r._samples = n; if (r._frameBufferTarget) { r._frameBufferTarget.dispose(); r._frameBufferTarget = null; } }

// where the head is now, in metres from where it was at the start; false when the headset has lost it for a moment
function xrHead(q, p) { const x = V.renderer.xr, f = x.getFrame && x.getFrame(), pose = f && f.getViewerPose(x.getReferenceSpace());
  if (!pose) { xrv.lost++; return false; }
  headM.fromArray(pose.transform.matrix); headInv.copy(headM).invert(); xrv.jump = false;
  // (0.11.33) a turn made with the stick: you turn on the spot where you stand (rig), and the head's own readings go on
  // from there. Off the ground's full size it is undone, so the table is where it was in your room.
  if (xr.turn && xr.mode === 'stand') { p.setFromMatrixPosition(headM).applyMatrix4(rig); rigT.makeRotationAxis(UP, xr.turn).setPosition(p.x, 0, p.z).multiply(new THREE.Matrix4().makeTranslation(-p.x, 0, -p.z)); rig.premultiply(rigT); rigged = true; }
  else if (rigged && xr.mode !== 'stand') { rig.identity(); rigged = false; xrv.jump = true; } xr.turn = 0;
  headM.premultiply(rig).decompose(p, q, one); return true; }
// from the headset's own room to the view's, for a controller or a hand: by way of the head, as the eyes go
function xrRoom(out) { return out.copy(V.cam.matrixWorld).multiply(headInv); }

function xrRender() { const r = V.renderer, out = r.getOutputRenderTarget(), cams = r.xr.getCamera().cameras; if (!out) return; smooth(V.looks.samples);
  const c = V.cam; if (c.near !== near || c.far !== far) { near = c.near; far = c.far; session.updateRenderState({ depthNear: near, depthFar: far }); } /* (the eyes' picture shapes come back with these from the next picture on) */
  r.setScissorTest(true); out.scissorTest = true;
  cams.forEach((e, i) => { const eye = xrv.eyes[i] || (xrv.eyes[i] = new THREE.PerspectiveCamera()), v = e.viewport; eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
    eye.near = near; eye.far = far; eye.coordinateSystem = r.coordinateSystem;
    eye.matrixWorld.copy(c.matrixWorld).multiply(headInv).multiply(e.matrix); eye.matrix.copy(eye.matrixWorld); eye.matrixWorldInverse.copy(eye.matrixWorld).invert(); /* (the view's own camera, which flying leans, and the eye's place in the head) */
    eye.projectionMatrix.copy(e.projectionMatrix); eye.projectionMatrixInverse.copy(e.projectionMatrixInverse);
    r.setViewport(v.x, v.y, v.z, v.w); r.setScissor(v.x, v.y, v.z, v.w); out.scissor.copy(v); xrv.w = v.z; xrv.h = v.w;
    r.render(V.scene, eye); });
  r.setScissorTest(false); }

export { xrv, xrBegin, xrHead, xrRender, xrRoom };
