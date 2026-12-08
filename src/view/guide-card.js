// the guided first 30 seconds (src/guide.js): five steps that teach the controller by doing
// On the first run with the controller, the page asks for it in place of the button card. Its card sits where the button
// card does (a little below where you look, glides after you), says the step and its button, and shows how far along you
// are. Other words ahead (hint) wait until it is over, so only one thing talks at a time.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { makeGuide, GUIDE_STEPS } from '../guide.js';
import { fwd } from './panels.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const guide = makeGuide(); const gTot = { turned: 0, walked: 0, tableMoved: 0 }; let guideMesh = null, gYaw = 0, gPitch = 0, gGlide = false, gLastYaw = null, gLastT = 0;
function guideCard(st, idx) {
  const W = 1024, H = 440, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), F = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, sans-serif';
  const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, 'rgba(64,54,44,0.95)'); fill.addColorStop(1, 'rgba(28,24,20,0.95)');
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 44); g.fillStyle = fill; g.fill();
  const glow = g.createRadialGradient(150, 60, 0, 150, 60, 420); glow.addColorStop(0, 'rgba(201,133,74,0.22)'); glow.addColorStop(1, 'rgba(201,133,74,0)'); g.fillStyle = glow; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(201,133,74,0.75)'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 42); g.stroke();
  const n = GUIDE_STEPS.length, end = st.key === 'end';
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#9fd6ee'; g.font = F(600, 34); g.fillText(end ? 'Getting started · done' : 'Getting started · ' + (idx + 1) + ' of ' + n, 56, 64);
  // the button to use, drawn as it looks; the head and the View button as plain outlines
  const x = 136, y = 222; g.save(); g.lineWidth = 5; g.textAlign = 'center';
  const round = (col, t) => { g.beginPath(); g.arc(x, y, 62, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.fillStyle = '#120e0b'; g.font = F(700, 64); g.fillText(t, x, y + 3); };
  if (st.badge === 'A') round('#5fbf5a', 'A'); else if (st.badge === 'B') round('#e0584f', 'B');
  else if (st.badge === 'LS' || st.badge === 'RS') { g.beginPath(); g.arc(x, y, 62, 0, Math.PI * 2); g.strokeStyle = '#d9d1c7'; g.stroke(); g.beginPath(); g.arc(x, y, 36, 0, Math.PI * 2); g.fillStyle = '#d9d1c7'; g.fill(); g.fillStyle = '#120e0b'; g.font = F(700, 34); g.fillText(st.badge[0], x, y + 2);
    g.strokeStyle = '#c9854a'; g.lineWidth = 6; g.lineCap = 'round'; const a = st.badge === 'LS' ? [[0, -1]] : [[-1, 0], [1, 0]]; for (const [dx, dy] of a) { g.beginPath(); g.moveTo(x + dx * 76, y + dy * 76); g.lineTo(x + dx * 96, y + dy * 96); g.stroke(); } }
  else if (st.badge === 'head') { g.strokeStyle = '#d9d1c7'; g.beginPath(); g.arc(x, y - 6, 40, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(x - 50, y + 62); g.quadraticCurveTo(x, y + 30, x + 50, y + 62); g.stroke();
    g.strokeStyle = '#c9854a'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(x, y - 6, 68, -2.6, -0.55); g.stroke(); g.beginPath(); g.moveTo(x + 50, y - 58); g.lineTo(x + 64, y - 34); g.lineTo(x + 38, y - 36); g.stroke(); }
  else { g.beginPath(); g.arc(x, y, 62, 0, Math.PI * 2); g.strokeStyle = '#d9d1c7'; g.stroke(); g.lineWidth = 5; g.strokeStyle = '#f0ebe4'; g.strokeRect(x - 26, y - 20, 32, 26); g.strokeRect(x - 8, y - 6, 32, 26); }
  g.restore();
  g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = F(650, 60); g.fillText(st.title, 252, 160, W - 296);
  g.fillStyle = '#d9d1c7'; g.font = F(500, 42); { const rows = []; let cur = ''; for (const w of st.line.split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && g.measureText(t).width > W - 300) { rows.push(cur); cur = w; } else cur = t; } rows.push(cur); rows.slice(0, 2).forEach((r, k) => g.fillText(r, 252, 232 + k * 52, W - 296)); }
  // how far along: one bar a step, blue when done
  const bw = (W - 112 - (n - 1) * 14) / n; for (let k = 0; k < n; k++) { g.beginPath(); g.roundRect(56 + k * (bw + 14), H - 62, bw, 10, 5); g.fillStyle = end || k < idx ? '#c9854a' : k === idx ? 'rgba(201,133,74,0.45)' : 'rgba(255,255,255,0.14)'; g.fill(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, (0.9 * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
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
