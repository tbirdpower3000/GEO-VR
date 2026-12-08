// (0.11.11) See-through: the phone's back camera in both eyes, so you can see the room and walk about with the viewer on.
// Brian, 8 Dec 2026: "we need to add a camera pass through view", "so we can walk around with it". Tools, See-through
// steps Room, Walk, Off:
// - Room: the camera picture is behind everything, in place of the sky; the table, the place and the cards float in
//   your room.
// - Walk: the camera picture is over the terrain (70%), with the terrain faint behind it, so you can see where you
//   step; the cards, the ring and the Tools stay on top.
// The picture is drawn at its true size (the camera's own field of view, camAcross degrees across its long side), straight
// ahead of the head, so what you see through it is where it really is (only the few centimetres between the camera and
// your eyes are not made up for). It is one picture in both eyes, as a phone has one back camera: it looks flat, at a
// distance. The page sends the camera's pictures (src/main.js passFrame), at most 30 a second, a little smaller than taken.
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint } from './hud.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
export const PASS_STEPS = ['room', 'walk', 'off'];
const DIST = 20, WALK_A = 0.7; /* (metres ahead: inside the near and far of both the table and the full-size view; it is drawn with no depth, so the distance only sets how far apart the two eyes see it) */
const pass = { across: null, on: 'off', frames: 0, shown: 0, w: 0, h: 0, steps: 0, why: '', skipped: 0 };
let early = null, quad = null, back = null, roomMat = null, walkMat = null, tex = null, oldBmp = null, newBmp = null, rotNow = null, aspNow = 0, acrossNow = 0;
function make() {
  tex = new THREE.Texture(); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const g = new THREE.PlaneGeometry(1, 1), uvs = g.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setY(i, 1 - uvs.getY(i)); /* (a picture's first row is its top) */
  const mat = (walk) => new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, fog: false, transparent: walk, opacity: walk ? WALK_A : 1, toneMapped: false });
  roomMat = mat(false); walkMat = mat(true); /* (two, made once: an opaque one is drawn first of all, a see-through one after the ground; switching a material's kind would rebuild its graphics-chip program, a stall) */
  quad = new THREE.Mesh(g, roomMat);
  quad.frustumCulled = false; quad.position.z = -DIST; quad.visible = false; V.cam.add(quad);
  back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, depthWrite: false, fog: false }));
  back.frustumCulled = false; back.position.z = -DIST * 1.05; back.scale.setScalar(DIST * 40); back.renderOrder = -21; back.visible = false; V.cam.add(back); }
// the picture's size and turn: its long side spans the camera's field of view across; a page held upright with the
// view turned on it (V.rot) turns the picture with it
function fitQuad() { const across = pass.across || V.camAcross, asp = pass.w && pass.h ? pass.h / pass.w : 0.5625, r = V.rot;
  if (across === acrossNow && asp === aspNow && r === rotNow) return; acrossNow = across; aspNow = asp; rotNow = r;
  const long = 2 * DIST * Math.tan((across * V.D) / 2); if (asp <= 1) quad.scale.set(long, long * asp, 1); else quad.scale.set(long / asp, long, 1);
  quad.rotation.z = r * V.D; }
// Tools, See-through (or the voice): the next step, or a given one. Returns what the page must do with the camera.
function passSet(want, by) { const next = PASS_STEPS.includes(want) ? want : PASS_STEPS[(PASS_STEPS.indexOf(pass.on) + 1) % PASS_STEPS.length];
  if (!V.cam) { early = [want, by]; return; } /* (asked for before the view is built, as at a Start straight into it: done with the first picture) */
  if (!quad) make();
  pass.on = next; pass.steps++; pass.why = '';
  const walk = next === 'walk';
  quad.renderOrder = walk ? 19 : -20; quad.material = walk ? walkMat : roomMat; back.visible = next === 'room';
  if (next === 'off') { quad.visible = false; if (V.mode !== 'scan') V.looks.setMode(V.looks.mode, V.looks.far, V.scene.background); } /* (the sky back as the look has it) */
  if (by !== 'quiet') hint('See-through: ' + { room: 'Room', walk: 'Walk', off: 'Off' }[next], next === 'room' ? 'The camera behind the place: the table floats in your room.' : next === 'walk' ? 'The camera over the terrain, so you can see where you step.' : 'The camera is off.', { kicker: 'See-through' });
  self.postMessage({ passOn: next }); }
// the page could not open the camera (refused, no camera, or ARKit has it in the iPhone app)
function passRefused(why) { if (pass.on !== 'off') passSet('off', 'quiet'); pass.why = why; hint('See-through is off', why, { kicker: 'See-through', tone: 'alert', ms: 12000 }); } /* (0.11.13: 12 s and the alert sound, so it is not missed) */
// a camera picture from the page (an ImageBitmap, handed over): it replaces the one not yet drawn
function passFrame(bmp) { pass.frames++; if (pass.on === 'off' || !tex) { bmp.close(); return; }
  if (newBmp) { newBmp.close(); pass.skipped++; } newBmp = bmp; }
// each picture, before drawing: the newest camera picture onto the graphics chip, and the sky kept away
function passStep() { if (early) { const [w, b] = early; early = null; passSet(w, b); }
  if (pass.on === 'off' || !quad) return;
  if (newBmp) { const b = newBmp; newBmp = null; if (b.width !== pass.w || b.height !== pass.h) { pass.w = b.width; pass.h = b.height; tex.dispose(); } tex.image = b; tex.needsUpdate = true; if (oldBmp) oldBmp.close(); oldBmp = b; pass.shown++; } /* (the one before is let go once this one is in: it has been drawn from) */
  quad.visible = !!oldBmp; if (quad.visible) fitQuad();
  if (V.looks.dome.visible) V.looks.dome.visible = false; }
function passStats() { return { on: pass.on, frames: pass.frames, shown: pass.shown, skipped: pass.skipped, w: pass.w, h: pass.h, steps: pass.steps, why: pass.why, across: pass.across || V.camAcross }; }
const passAcross = (deg) => { pass.across = deg || null; }; /* (the page's own camera: its field of view across; none: the hand finder's camera, V.camAcross) */
export { passAcross, pass, passSet, passRefused, passFrame, passStep, passStats };
