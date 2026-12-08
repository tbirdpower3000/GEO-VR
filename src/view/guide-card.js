// the guided first 30 seconds (src/guide.js): five steps that teach the controller by doing
// On the first run with the controller, the page asks for it in place of the button card. Its card sits where the button
// card does (a little below where you look, glides after you), says the step and its button, and shows how far along you
// are. Other words ahead (hint) wait until it is over, so only one thing talks at a time.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { makeGuide, GUIDE_STEPS } from '../guide.js';
import { fwd } from './panels.js';
import { C as KC, cardMesh } from '../hud-kit.js'; /* (0.11.0: the one look for every card and readout) */
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const guide = makeGuide(); const gTot = { turned: 0, walked: 0, tableMoved: 0 }; let guideMesh = null, gYaw = 0, gPitch = 0, gGlide = false, gLastYaw = null, gLastT = 0;
function guideCard(st, idx) {
  // (0.11.0) the kit's card: the step's button drawn large on the left, the step in the kicker, progress pips along the foot
  const W = 1024, H = 460, M = 20, n = GUIDE_STEPS.length, end = st.key === 'end';
  const m = cardMesh(THREE, 0.9, W, H, (k) => { k.panel(M, M, W - 2 * M, H - 2 * M, { state: 'focus', focusT: 1 }); const g = k.g, x = 136 + M / 2, y = 222;
    k.text('kicker', end ? 'Getting started \u00b7 done' : 'Getting started \u00b7 ' + (idx + 1) + ' of ' + n, 56 + M / 2, 72, KC.accentHi);
    const glow = g.createRadialGradient(x, y, 0, x, y, 120); glow.addColorStop(0, 'rgba(201,133,74,0.25)'); glow.addColorStop(1, 'rgba(201,133,74,0)'); g.fillStyle = glow; g.fillRect(x - 130, y - 130, 260, 260);
    k.glyph(st.badge === 'head' ? 'head' : st.badge || 'V', x, y, 124);
    if (st.badge === 'LS' || st.badge === 'RS') { g.save(); g.strokeStyle = KC.accent; g.lineWidth = 6; g.lineCap = 'round'; for (const [dx, dy] of st.badge === 'LS' ? [[0, -1]] : [[-1, 0], [1, 0]]) { g.beginPath(); g.moveTo(x + dx * 76, y + dy * 76); g.lineTo(x + dx * 96, y + dy * 96); g.stroke(); } g.restore(); }
    k.text('display', st.title, 262, 160, KC.white, { max: W - 310 });
    k.wrap('body', st.line, W - 310, 2).forEach((r, q) => k.text('label', r, 262, 236 + q * 48, KC.t2, { max: W - 310 }));
    const bw = (W - 2 * M - 112 - (n - 1) * 14) / n; for (let q = 0; q < n; q++) { g.beginPath(); g.roundRect(56 + M / 2 + q * (bw + 14), H - M - 56, bw, 10, 5); g.fillStyle = end || q < idx ? KC.accent : q === idx ? 'rgba(201,133,74,0.45)' : 'rgba(255,255,255,0.14)'; g.fill(); } }, 1138);
  m.renderOrder = 22; return m; }
function guidePlace(yaw) { fwd.set(0, 0, -1).applyQuaternion(V.head); if (yaw == null) { gYaw = Math.atan2(-fwd.x, -fwd.z); gPitch = Math.max(-40, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 15)) * V.D; } const o = V.cam ? V.cam.position : V.UP.clone().setY(0);
  guideMesh.position.set(o.x - Math.sin(gYaw) * Math.cos(gPitch) * 1.3, o.y + Math.sin(gPitch) * 1.3, o.z - Math.cos(gYaw) * Math.cos(gPitch) * 1.3); guideMesh.lookAt(o); }
function guideDraw(fresh) { if (guideMesh) { V.scene.remove(guideMesh); guideMesh.material.map.dispose(); guideMesh.material.dispose(); guideMesh.geometry.dispose(); guideMesh = null; }
  const st = guide.step; if (!st) return; guideMesh = guideCard(st, guide.index); guideMesh.material.opacity = 0; guideMesh.userData.t0 = performance.now(); V.scene.add(guideMesh); guidePlace(fresh ? null : gYaw); }
function guideStep(now) {
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z);
  if (gLastYaw != null) { let d = yaw - gLastYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); gTot.turned += Math.abs(d) / V.D; } gLastYaw = yaw;
  const dt = gLastT ? Math.min(0.1, (now - gLastT) / 1000) : 0; gLastT = now; if (V.walkIn && Math.hypot(V.walkIn.x, V.walkIn.y) > 0.3 && V.mode === 'stand') gTot.walked += dt;
  if (V.guideWant && V.ready && !V.fadeAct) { V.guideWant = false; guide.begin(now, { ...gTot, mode: V.mode }); guideDraw(true); V.hintUntil = 0; V.note('the guide began'); self.postMessage({ guideAt: 0 }); }
  if (!guide.active) { if (guideMesh) { guideDraw(); self.postMessage({ guide: guide.line(), guideDone: true }); } return; }
  if (guide.tick(now, { ...gTot, mode: V.mode })) { guideDraw(false); if (!guide.active) { self.postMessage({ guide: guide.line(), guideDone: true }); V.note('the guide ended'); return; } self.postMessage({ feel: 'panel', guideAt: guide.index }); }
  if (!guideMesh) return; guideMesh.visible = !V.menuOn && !V.fadeAct; guideMesh.material.opacity = Math.min(1, (now - guideMesh.userData.t0) / 220); /* (each card fades in over 0.22 s) */
  let dy = yaw - gYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (Math.abs(dy) > 25 * V.D) gGlide = true; else if (Math.abs(dy) < 2 * V.D) gGlide = false;
  if (gGlide) { gYaw += dy * 0.08; guidePlace(gYaw); } }

export { gPitch, guide, guideMesh, gYaw, gTot, guideStep };
