// (0.11.25) Microscope in the view: the Pi microscope's live picture on a screen ahead of you, in both eyes. Brian,
// 15 Dec 2026: view a Raspberry Pi's camera and control it, "for my microscope build". The page fetches the pictures
// and drives the motors (src/microscope.js); this only draws: a screen 56 degrees across (its long side), straight
// ahead of the head, with a dark frame round it, over the place and under the cards. A snapshot (A) flashes the frame.
// It moves with the head (like See-through), so it is always in front of you and never lags behind a turn.
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint, srcLine } from './hud.js';
import { V } from './state.js';
const DIST = 3, ACROSS = 56, FRAME = 0x14110e, FLASH = 0xc9854a; /* (metres ahead, degrees across; the frame is the app's warm dark, the flash its sandstone) */
const sc = { on: false, name: '', cam: 0, cams: 0, frames: 0, shown: 0, skipped: 0, w: 0, h: 0, opened: 0, flashes: 0 };
let screen = null, frame = null, tex = null, oldBmp = null, newBmp = null, flashUntil = 0, aspNow = 0;
function make() {
  tex = new THREE.Texture(); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const g = new THREE.PlaneGeometry(1, 1), uvs = g.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setY(i, 1 - uvs.getY(i)); /* (a picture's first row is its top) */
  screen = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: FRAME, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  for (const [m, z, o] of [[frame, -DIST * 1.001, 17], [screen, -DIST, 18]]) { m.frustumCulled = false; m.position.z = z; m.renderOrder = o; m.visible = false; V.cam.add(m); } /* (over the place, under the cards at 19 and up) */
}
function fit() { const asp = sc.w && sc.h ? sc.h / sc.w : 0.5625; if (asp === aspNow) return; aspNow = asp;
  const long = 2 * DIST * Math.tan((ACROSS * V.D) / 2); screen.scale.set(long, long * asp, 1); frame.scale.set(long * 1.04, long * asp + long * 0.04, 1); }
// the page: the microscope opened (with its name and camera), or closed (false)
function scopeOn(m) { if (!V.cam) return; if (!screen) make();
  if (!m) { sc.on = false; screen.visible = frame.visible = false; if (oldBmp) { oldBmp.close(); oldBmp = null; } if (newBmp) { newBmp.close(); newBmp = null; } return; }
  if (!sc.on) sc.opened++; sc.on = true; sc.name = m.name || 'Microscope'; if (m.cam != null) sc.cam = m.cam; if (m.cams != null) sc.cams = m.cams; frame.visible = true;
  if (m.loading) hint('Microscope', 'Reaching the microscope...', { kicker: 'Microscope', source: srcLine('microscope') }); }
// a picture from the page (an ImageBitmap, handed over): it replaces the one not yet drawn
function scopeFrame(bmp) { sc.frames++; if (!sc.on || !tex) { bmp.close(); return; } if (newBmp) { newBmp.close(); sc.skipped++; } newBmp = bmp; }
function scopeHint([title, line, tone]) { hint(title, line, { kicker: 'Microscope', tone: tone || undefined, ms: tone === 'alert' ? 12000 : 5000, source: srcLine('microscope') }); }
const scopeFlash = () => { flashUntil = performance.now() + 250; sc.flashes++; };
// each picture, before drawing: the newest microscope picture onto the graphics chip
function scopeStep() { if (!sc.on || !screen) return;
  if (newBmp) { const b = newBmp; newBmp = null; if (b.width !== sc.w || b.height !== sc.h) { sc.w = b.width; sc.h = b.height; tex.dispose(); } tex.image = b; tex.needsUpdate = true; if (oldBmp) oldBmp.close(); oldBmp = b; sc.shown++; }
  screen.visible = !!oldBmp; fit(); frame.material.color.setHex(performance.now() < flashUntil ? FLASH : FRAME); }
const scopeStats = () => ({ on: sc.on, name: sc.name, cam: sc.cam, cams: sc.cams, frames: sc.frames, shown: sc.shown, skipped: sc.skipped, w: sc.w, h: sc.h, opened: sc.opened, flashes: sc.flashes, across: ACROSS });
export { scopeOn, scopeFrame, scopeHint, scopeFlash, scopeStep, scopeStats };
