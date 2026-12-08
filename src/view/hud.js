// (0.8.9) the words that float ahead: one column where you look, nothing on top of anything else
// Top to bottom: a weather alert, the hint line, the Listening sign. They lie on one board square to the eye, 1.4 m off,
// stacked by their real heights with a 3 cm gap; the column's foot sits a little above the ring, where you looked when
// the first of them came (a later one joins the column, it does not move it). With the controller card up, the column
// stands on the card. Each card fades in and out (0.18 s, 0.3 s) and the others slide to close the gap; turned more than
// 25 degrees away, the column glides after you. A weather report with no alert is not put in front of you: it waits at
// your feet with the places (calm when calm, ember when it needs you).
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { fwd, textPanel, makePanels } from './panels.js';
import { PAD_MAP } from '../padmap.js';
import { gPitch, gYaw, guide, guideMesh } from './guide-card.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const HUD_R = 1.4, HUD_GAP = 0.03, hud = { yaw: 0, pitch: 0, glide: false, glideP: false, overlaps: 0, worst: 0, on: [] };
const hE = new THREE.Euler(), hDir = new THREE.Vector3(), hY = new THREE.Vector3();
function hudFree(m) { if (!m) return; V.scene.remove(m); m.material.map.dispose(); m.material.dispose(); m.geometry.dispose(); }
function hudAnchor() { /* (only when nothing is up: a card that joins never moves the others) */
  if ([wxMesh, hintMesh, listenMesh].some((m) => m && m.userData.a > 0.02)) return;
  fwd.set(0, 0, -1).applyQuaternion(V.head); hud.yaw = Math.atan2(-fwd.x, -fwd.z); hud.pitch = Math.max(-25, Math.min(30, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D + 4)) * V.D; hud.glide = hud.glideP = false; }
function hudCard(m) { m.userData.a = 0; m.userData.y = null; m.material.opacity = 0; m.visible = false; V.scene.add(m); return m; }
let listenMesh = null;
function makeListen() { if (listenMesh || !V.scene) return; listenMesh = hudCard(textPanel(['Listening', 'Say a command'], 0.46, 0.13, { icon: 'mic', big: 44, small: 30 })); listenMesh.userData.draw('picked'); listenMesh.renderOrder = 21; }
function listenCue(on, ms) { if (!on) { V.listenUntil = 0; return; } makeListen(); if (!listenMesh) return; hudAnchor(); V.listenUntil = performance.now() + (ms || 6000); }
let hintMesh = null;
// (0.8.4) with the controller chosen, the words say its buttons, not a pinch
const padWords = (t) => (V.ctl.with !== 'pad' ? t : String(t).replace('Pinch and move to turn or zoom it.', 'The right stick turns it; the triggers zoom.').replace(/\bpinch\b/g, 'press A').replace(/\bPinch\b/g, 'Press A'));
function hint(title, line) { if (guide.active) return; /* (quiet while the guide talks) */ line = padWords(line); const was = hintMesh && hintMesh.userData.a > 0.02 ? hintMesh.userData : null; hudFree(hintMesh); if (!was) hudAnchor();
  hintMesh = hudCard(textPanel([title, line], 0.7, 0.16, { big: 44, small: 32, bg: 'rgba(20,17,14,0.86)', wrap: true }));
  if (was) { hintMesh.userData.a = was.a; hintMesh.userData.y = was.y; } /* (new words in the same place: no fade out and back in) */ V.hintUntil = performance.now() + 6000; }

// (0.7.2) the weather: alerts from the National Weather Service, worked out on the page (src/weather.js). (0.8.9) An
// alert is the top card of the column, in ember, for 15 s, and again whenever the alerts change; with none in force, the
// weather is a tile at your feet with the places, and picking the tile shows the full line in the column.
let wxMesh = null, wxShown = 0;
function showWeather(b) {
  if (!b.alert) { const had = !!V.wxQuiet; V.wxQuiet = b; V.wxUntil = 0; if (V.ready) makePanels(); if (!had) V.note('the weather is at your feet'); return; }
  V.wxQuiet = null; if (V.ready) makePanels(); hudFree(wxMesh); hudAnchor();
  wxMesh = hudCard(textPanel([b.title, b.line], 0.7, 0.16, { big: 44, small: 32, bg: 'weather', alert: true, wrap: true })); V.wxUntil = performance.now() + 15000; wxShown++; self.postMessage({ wxShown }); V.note('showing the weather'); }
// each picture: what is wanted, the fades, the stack, and the glide after the head
function hudStep(now, dt) {
  const t = performance.now(), cards = [[wxMesh, t < V.wxUntil && !V.menuOn], [hintMesh, t < V.hintUntil && !V.menuOn], [listenMesh, t < V.listenUntil]];
  const live = cards.filter(([m]) => m); for (const [m, want] of live) { const u = m.userData; u.a = want ? Math.min(1, u.a + dt / 0.18) : Math.max(0, u.a - dt / 0.3); }
  const shown = live.filter(([m]) => m.userData.a > 0); hud.on = shown.filter(([m, w]) => w && m.userData.a > 0.5).map(([m]) => (m === wxMesh ? 'weather' : m === hintMesh ? 'hint' : 'listening'));
  for (const [m] of live) m.visible = m.userData.a > 0; if (!shown.length) return;
  fwd.set(0, 0, -1).applyQuaternion(V.head); let dy = Math.atan2(-fwd.x, -fwd.z) - hud.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  if (Math.abs(dy) > 25 * V.D) hud.glide = true; else if (Math.abs(dy) < 2 * V.D) hud.glide = false; if (hud.glide) hud.yaw += dy * Math.min(1, dt * 5);
  const tp = Math.max(-25, Math.min(30, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D + 4)) * V.D, dp = tp - hud.pitch; /* (and up or down: a look far above or below brings it along) */
  if (Math.abs(dp) > 20 * V.D) hud.glideP = true; else if (Math.abs(dp) < 2 * V.D) hud.glideP = false; if (hud.glideP) hud.pitch += dp * Math.min(1, dt * 5);
  let foot = hud.pitch; const o = V.cam ? V.cam.position : V.UP.clone().setY(0);
  if (padMesh && padMesh.visible) { let pd = hud.yaw - padYaw; pd = Math.atan2(Math.sin(pd), Math.cos(pd)); /* (stand on the controller card where the two meet) */
    if (Math.abs(pd) < 40 * V.D) foot = Math.max(foot, padPitch + Math.atan2(padMesh.geometry.parameters.height / 2 + HUD_GAP, 1.3)); }
  if (guideMesh && guideMesh.visible) { let gd = hud.yaw - gYaw; gd = Math.atan2(Math.sin(gd), Math.cos(gd)); if (Math.abs(gd) < 40 * V.D) foot = Math.max(foot, gPitch + Math.atan2(guideMesh.geometry.parameters.height / 2 + HUD_GAP, 1.3)); } /* (and on the guide's card) */
  hE.set(foot, hud.yaw, 0, 'YXZ'); hDir.set(0, 0, -1).applyEuler(hE); hY.set(0, 1, 0).applyEuler(hE);
  // only cards still wanted take room; a fading card keeps its place until it is gone, and the rest slide (12 a second)
  let y = 0; const k = 1 - Math.exp(-dt * 12);
  for (let i = shown.length - 1; i >= 0; i--) { const [m, want] = shown[i], h = m.geometry.parameters.height, u = m.userData, target = y + h / 2;
    u.y = u.y == null ? target : u.y + (target - u.y) * k; if (want) y += h + HUD_GAP;
    const e = u.a * u.a * (3 - 2 * u.a); m.material.opacity = e; /* (smoothstep: no snap at either end) */
    m.position.copy(hDir).multiplyScalar(HUD_R).add(o).addScaledVector(hY, u.y - (1 - e) * 0.02); m.rotation.copy(hE); }
}
// (0.8.9) for the checks: how many pairs of the cards in front of you (and the controller card) cover each other, as
// seen from the eye. Worked out only while two or more are up.
const hudV = new THREE.Vector3(), hudBox = [];
function hudOverlaps() { const ms = [wxMesh, hintMesh, listenMesh, padMesh, guideMesh].filter((m) => m && m.visible && m.material.opacity > 0.5);
  if (ms.length < 2) { hud.overlaps = 0; return; } hudBox.length = 0; V.cam.updateMatrixWorld();
  for (const m of ms) { m.updateMatrixWorld(); const g = m.geometry.parameters; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hudV.set((sx * g.width) / 2, (sy * g.height) / 2, 0).applyMatrix4(m.matrixWorld).applyMatrix4(V.cam.matrixWorldInverse);
      const ax = Math.atan2(hudV.x, -hudV.z), ay = Math.atan2(hudV.y, Math.hypot(hudV.x, hudV.z)); x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); y0 = Math.min(y0, ay); y1 = Math.max(y1, ay); }
    hudBox.push([x0, x1, y0, y1]); }
  let n = 0; const eps = 0.2 * V.D; for (let i = 0; i < hudBox.length; i++) for (let j = i + 1; j < hudBox.length; j++) { const A = hudBox[i], B = hudBox[j];
    if (Math.min(A[1], B[1]) - Math.max(A[0], B[0]) > eps && Math.min(A[3], B[3]) - Math.max(A[2], B[2]) > eps) n++; }
  hud.overlaps = n; hud.worst = Math.max(hud.worst, n); }

// (0.8.4) the controller card: what each button does, drawn as the buttons look (A green, B red, X blue, Y yellow), in
// the same glass as the panels. It shows 12 s at Start with the controller chosen, and the View button shows or hides
// it. It sits a little below where you look, 1.3 m off, and glides after you when you turn more than 25 degrees from it.
let padMesh = null, padUntil = 0, padYaw = 0, padPitch = 0, padGlide = false;
function padCardMesh() {
  const W = 1024, H = 150 + Math.ceil(PAD_MAP.length / 2) * 96 - 30, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), F = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, sans-serif';
  const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, 'rgba(64,54,44,0.95)'); fill.addColorStop(1, 'rgba(28,24,20,0.95)');
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 40); g.fillStyle = fill; g.fill();
  const shine = g.createLinearGradient(0, 0, 0, H * 0.4); shine.addColorStop(0, 'rgba(255,255,255,0.10)'); shine.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = shine; g.fill();
  g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 38); g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = F(600, 46); g.fillText('Controller', 48, 62);
  g.fillStyle = '#b8afa4'; g.font = F(500, 28); g.textAlign = 'right'; g.fillText('View button: show or hide this', W - 48, 64);
  // a badge: a round button with its letter, a stick, a trigger, the D-pad, or the two small buttons
  const badge = (kind, x, y) => { g.save(); g.lineWidth = 3; g.textAlign = 'center'; g.font = F(700, 30);
    const round = (col, t) => { g.beginPath(); g.arc(x, y, 27, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.fillStyle = '#120e0b'; g.fillText(t, x, y + 1); };
    if (kind === 'A') round('#5fbf5a', 'A'); else if (kind === 'B') round('#e0584f', 'B'); else if (kind === 'X') round('#4a90e2', 'X'); else if (kind === 'Y') round('#e6c74c', 'Y'); /* C1: the controller's own colours */
    else if (kind === 'LS' || kind === 'RS') { g.beginPath(); g.arc(x, y, 27, 0, Math.PI * 2); g.strokeStyle = '#d9d1c7'; g.stroke(); g.beginPath(); g.arc(x, y, 15, 0, Math.PI * 2); g.fillStyle = '#d9d1c7'; g.fill(); g.fillStyle = '#120e0b'; g.font = F(700, 18); g.fillText(kind[0], x, y + 1); }
    else if (kind === 'T') { g.font = F(700, 22); for (const [dx, t] of [[-16, 'LT'], [18, 'RT']]) { g.beginPath(); g.roundRect(x + dx - 17, y - 22, 34, 44, [14, 14, 6, 6]); g.strokeStyle = '#d9d1c7'; g.stroke(); g.fillStyle = '#f0ebe4'; g.fillText(t[0], x + dx, y + 1); } }
    else if (kind === 'D') { g.fillStyle = '#d9d1c7'; g.fillRect(x - 9, y - 27, 18, 54); g.fillRect(x - 27, y - 9, 54, 18); }
    else if (kind === 'M') { g.beginPath(); g.arc(x, y, 22, 0, Math.PI * 2); g.strokeStyle = '#d9d1c7'; g.stroke(); g.fillStyle = '#f0ebe4'; for (const dy of [-7, 0, 7]) g.fillRect(x - 10, y + dy - 1.5, 20, 3); }
    else if (kind === 'LB') { g.beginPath(); g.roundRect(x - 30, y - 18, 60, 36, [18, 8, 8, 8]); g.strokeStyle = '#d9d1c7'; g.stroke(); g.fillStyle = '#f0ebe4'; g.font = F(700, 22); g.fillText('LB', x, y + 1); }
    else if (kind === 'RB') { g.beginPath(); g.roundRect(x - 30, y - 18, 60, 36, [8, 18, 8, 8]); g.strokeStyle = '#d9d1c7'; g.stroke(); g.fillStyle = '#f0ebe4'; g.font = F(700, 22); g.fillText('RB', x, y + 1); }
    else if (kind === 'S') { g.beginPath(); g.roundRect(x - 16, y - 22, 32, 44, 10); g.strokeStyle = '#d9d1c7'; g.stroke(); g.beginPath(); g.moveTo(x, y + 9); g.lineTo(x, y - 11); g.moveTo(x - 7, y - 4); g.lineTo(x, y - 11); g.lineTo(x + 7, y - 4); g.strokeStyle = '#f0ebe4'; g.lineWidth = 3; g.stroke(); } /* (Share: the upload arrow) */
    else if (kind === 'V') { g.beginPath(); g.arc(x, y, 22, 0, Math.PI * 2); g.strokeStyle = '#d9d1c7'; g.stroke(); g.strokeStyle = '#f0ebe4'; g.lineWidth = 2.5; g.strokeRect(x - 10, y - 8, 13, 11); g.strokeRect(x - 4, y - 3, 13, 11); }
    g.restore(); };
  // (0.9.5) drawn from src/padmap.js, so the card always matches what the buttons do: two to a row
  const rows = []; for (let k = 0; k < PAD_MAP.length; k += 2) rows.push(PAD_MAP.slice(k, k + 2).map((p) => [p.badge, p.name, p.what]));
  rows.forEach((r, i) => r.forEach(([k, name, what], j) => { const x = 48 + j * 488, y = 150 + i * 96; badge(k, x + 34, y);
    g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = F(600, 32); g.fillText(name, x + 86, y - 15, 380); g.fillStyle = '#d9d1c7'; g.font = F(500, 26); g.fillText(what, x + 86, y + 20, 380); }));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, (0.8 * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 21; return m; }
function padCardPlace(yaw) { fwd.set(0, 0, -1).applyQuaternion(V.head); if (yaw == null) { padYaw = Math.atan2(-fwd.x, -fwd.z); padPitch = Math.max(-40, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 17)) * V.D; } const hp = padPitch, o = V.cam ? V.cam.position : V.UP.clone().setY(0);
  padMesh.position.set(o.x - Math.sin(padYaw) * Math.cos(hp) * 1.3, o.y + Math.sin(hp) * 1.3, o.z - Math.cos(padYaw) * Math.cos(hp) * 1.3); padMesh.rotation.set(hp, padYaw, 0, 'YXZ'); }
function padCardStep(now, dt = 0) {
  if (V.padWant && V.ready && !V.fadeAct) { const w = V.padWant; V.padWant = null; const on = w === 'show' || (w === 'toggle' && !(padMesh && now < padUntil));
    if (on) { if (!padMesh) { padMesh = padCardMesh(); padMesh.userData.a = 0; padMesh.material.opacity = 0; V.scene.add(padMesh); } padCardPlace(); padUntil = w === 'show' ? now + 12000 : now + 600000; V.padShown++; } else padUntil = 0; }
  if (!padMesh) return; const u = padMesh.userData, want = now < padUntil && !V.menuOn; /* (0.8.9: it fades in and out, never pops) */
  u.a = want ? Math.min(1, u.a + dt / 0.22) : Math.max(0, u.a - dt / 0.3); padMesh.material.opacity = u.a * u.a * (3 - 2 * u.a); padMesh.visible = u.a > 0;
  if (padMesh.visible) { fwd.set(0, 0, -1).applyQuaternion(V.head); let dy = Math.atan2(-fwd.x, -fwd.z) - padYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (Math.abs(dy) > 25 * V.D) padGlide = true; else if (Math.abs(dy) < 2 * V.D) padGlide = false;
    if (padGlide) { padYaw += dy * 0.08; padCardPlace(padYaw); } /* (turned away, it glides after you, never jumps) */ padMesh.lookAt(V.cam ? V.cam.position : V.UP.clone().setY(0)); } } /* (it faces the eye, level, so its words stay square on) */

export { hint, wxShown, showWeather, padCardStep, hudStep, hudOverlaps, padMesh, hud, listenCue, hintMesh, makeListen, listenMesh };
