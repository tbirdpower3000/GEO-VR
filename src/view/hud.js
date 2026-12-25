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
import { PAD_MAP, schemeWords, schemeNow } from '../padmap.js';
import { gPitch, gYaw, guide, guideMesh } from './guide-card.js';
import { kit, C as KC, cardMesh } from '../hud-kit.js'; /* (0.11.0: the one look for every card and readout) */
import { SOURCES } from '../sources.js';
import { xr } from '../xr.js';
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
const padWords = (t) => schemeWords(V.ctl.with !== 'pad' ? t : String(t).replace('Pinch and move to turn or zoom it.', 'The right stick turns it; the triggers zoom.').replace(/\bpinch\b/g, 'press A').replace(/\bPinch\b/g, 'Press A'));
// (0.11.0) every card in the column is one kit card (src/hud-kit.js): a small capitals kicker saying what kind of thing it
// is, the title, figures with their units, the words, a legend when colours mean something, and, for data, the source
// line (C8: where from, how sure). spec: { kicker, stats: [[value, unit, label]], legend, source, prompts, tone, ms }
function infoCard(title, line, spec = {}) {
  const W = 800, wide = 0.7, meas = kit(new OffscreenCanvas(8, 8).getContext('2d'), W / wide), M = meas.sp(2.5), pad = meas.sp(4), inner = W - 2 * M - 2 * pad;
  const body = line ? meas.wrap('body', line, inner, 4) : [], title1 = meas.wrap('title', title, inner, 2), srcRows = spec.source ? meas.wrap('caption', spec.source, spec.prompts ? inner * 0.6 : inner, 2) : [];
  const parts = [];
  if (spec.kicker) parts.push(['kicker', meas.lineH('kicker') + meas.sp(0.5)]);
  parts.push(['title', title1.length * meas.lineH('title')]);
  if (spec.stats && spec.stats.length) parts.push(['stats', meas.sp(1.5) + meas.lineH('numeral') + meas.lineH('caption')]);
  if (body.length) parts.push(['body', meas.sp(1) + body.length * meas.lineH('body')]);
  if (spec.legend && spec.legend.length) parts.push(['legend', meas.sp(1.5) + meas.lineH('caption')]);
  if (spec.source || spec.prompts) parts.push(['foot', meas.sp(3) + Math.max(srcRows.length * meas.lineH('caption'), spec.prompts ? meas.sp(4.5) : 0)]);
  const H = Math.round(parts.reduce((a, p) => a + p[1], 0) + pad * 1.5 + 2 * M);
  return cardMesh(THREE, wide, W, H, (k) => {
    k.panel(M, M, W - 2 * M, H - 2 * M, { tone: spec.tone === 'alert' ? 'alert' : 'base' }); const x = M + pad; let y = M + pad * 0.75;
    for (const [what, h] of parts) {
      if (what === 'kicker') k.text('kicker', spec.kicker, x, y + k.lineH('kicker') / 2, spec.tone === 'alert' ? KC.white : KC.accentHi);
      else if (what === 'title') title1.forEach((t, i) => k.text('title', t, x, y + (i + 0.5) * k.lineH('title'), KC.white, { max: inner }));
      else if (what === 'stats') { const n = spec.stats.length, cw = inner / n, yy = y + k.sp(1.5);
        spec.stats.forEach(([v, u, l], i) => { const cx = x + i * cw; if (i) { k.g.fillStyle = 'rgba(240,235,228,0.16)'; k.g.fillRect(cx - k.sp(1.5), yy, Math.max(1, k.sp(0.15)), k.lineH('numeral') + k.lineH('caption')); }
          k.value(String(v), u, cx, yy + k.lineH('numeral') / 2, 'numeral', spec.tone === 'alert' ? KC.white : KC.t1); k.text('caption', l, cx, yy + k.lineH('numeral') + k.lineH('caption') / 2, spec.tone === 'alert' ? '#ffe3d9' : KC.t2, { max: cw - k.sp(3) }); }); }
      else if (what === 'body') body.forEach((t, i) => k.text('body', t, x, y + k.sp(1) + (i + 0.5) * k.lineH('body'), spec.tone === 'alert' ? '#fff3ee' : KC.t2));
      else if (what === 'legend') k.legend(spec.legend, x, y + k.sp(1.5) + k.lineH('caption') / 2);
      else if (what === 'foot') { k.rule(x, y + k.sp(1.5), inner); const y0 = y + k.sp(3);
        if (spec.prompts) k.prompts(spec.prompts, x + inner, y0 + k.sp(2.25), 'right', k.sp(4));
        srcRows.forEach((r, i) => k.source(r, x, y0 + (i + 0.5) * k.lineH('caption'), spec.prompts ? inner * 0.6 : inner)); }
      y += h; }
  }); }
// the source line for a readout, from src/sources.js (C8): "Source: USGS Earthquake Hazards Program · within 1 to 5 km ..."
const SOURCES_BY_ID = Object.fromEntries(SOURCES.map((s) => [s.id, s]));
function srcLine(id) { const s = SOURCES_BY_ID[id]; if (!s) return ''; return 'Source: ' + String(s.from).split(/[,(;]/)[0].trim() + ' \u00b7 ' + s.short; }
function hint(title, line, spec) { if (guide.active) return; /* (quiet while the guide talks) */ line = padWords(line); const was = hintMesh && hintMesh.userData.a > 0.02 ? hintMesh.userData : null; hudFree(hintMesh); if (!was) hudAnchor();
  hintMesh = hudCard(infoCard(title, line, spec)); hintMesh.renderOrder = 20; /* (over the compass band and the labels, as the cards always were) */
  if (was) { hintMesh.userData.a = was.a; hintMesh.userData.y = was.y; } /* (new words in the same place: no fade out and back in) */ V.hintUntil = performance.now() + (spec && spec.ms || 6000); self.postMessage({ sfx: spec && spec.tone === 'alert' ? 'alert' : 'card' }); }

// (0.7.2) the weather: alerts from the National Weather Service, worked out on the page (src/weather.js). (0.8.9) An
// alert is the top card of the column, in ember, for 15 s, and again whenever the alerts change; with none in force, the
// weather is a tile at your feet with the places, and picking the tile shows the full line in the column.
let wxMesh = null, wxShown = 0;
function showWeather(b) {
  if (!b.alert) { const had = !!V.wxQuiet; V.wxQuiet = b; V.wxUntil = 0; if (V.ready) makePanels(); if (!had) V.note('the weather is at your feet'); return; }
  V.wxQuiet = null; if (V.ready) makePanels(); hudFree(wxMesh); hudAnchor();
  wxMesh = hudCard(infoCard(b.title, b.line, { kicker: 'Weather alert', tone: 'alert', source: srcLine('weather') })); wxMesh.renderOrder = 20; self.postMessage({ sfx: 'alert' }); V.wxUntil = performance.now() + 15000; wxShown++; self.postMessage({ wxShown }); V.note('showing the weather'); }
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
  { const tall = shown.reduce((a, [m, w]) => a + (w ? m.geometry.parameters.height + HUD_GAP : 0), 0), look = Math.asin(Math.max(-1, Math.min(1, fwd.y))), over = foot + Math.atan2(tall, HUD_R) - (look + 21 * V.D);
    if (over > 0.5 * V.D && !(guideMesh && guideMesh.visible)) { let pd = hud.yaw - padYaw; pd = Math.atan2(Math.sin(pd), Math.cos(pd));
      const near = padMesh && padMesh.visible && Math.abs(pd) < 40 * V.D, top = () => padPitch + Math.atan2(padMesh.geometry.parameters.height / 2 + HUD_GAP, 1.3), want = Math.max(look - 24 * V.D, foot - over);
      if (near) { const need = top() - want; if (need > 0 && padPitch > -40 * V.D) { padPitch = Math.max(-40 * V.D, padPitch - need); padCardPlace(padYaw); padMesh.lookAt(o); } foot = Math.max(want, top()); } /* (the column never comes down onto the button card: the card steps down first) */
      else foot = want; } } /* (0.11.0: a tall stack, data cards with figures among them, keeps its top in view: the button card under it steps down, or the column does) */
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
  // (0.11.0) drawn with the kit: its glass, its button glyphs (our own style, not the maker's artwork), its type
  const rows = []; for (let q = 0; q < PAD_MAP.length; q += 2) rows.push(PAD_MAP.slice(q, q + 2));
  const W = 1024, M = 20, top = 128, rowH = 100, H = M * 2 + top + rows.length * rowH + 76;
  const m = cardMesh(THREE, 0.8, W, H, (k) => { k.panel(M, M, W - 2 * M, H - 2 * M, {}); const x = M + k.sp(5), inner = W - 2 * M - k.sp(10);
    k.header(x, M + k.sp(3.5), inner, schemeNow() === 'hands' ? { kicker: 'Your hands', title: 'What your hands do' } : { kicker: schemeNow() === 'touch' ? 'Touch controllers' : 'Controller', title: 'What each button does' });
    rows.forEach((r, i) => r.forEach((p, j) => { const cx = x + j * (inner / 2), y = M + top + k.sp(2) + i * rowH + rowH / 2, d = k.sp(6.5);
      k.glyph(p.badge, cx + k.sp(4.5), y, d); k.text('label', p.name, cx + k.sp(11), y - k.sp(2), KC.white, { max: inner / 2 - k.sp(13) }); k.text('caption', p.what, cx + k.sp(11), y + k.sp(2.25), KC.t2, { max: inner / 2 - k.sp(13) }); }));
    k.rule(x, H - M - 70, inner); if (schemeNow() !== 'hands') k.prompts([[PAD_MAP.find((p) => p.act === 'card').badge, 'Show or hide']], x + inner, H - M - 35, 'right', k.sp(4)); }, 1138);
  m.renderOrder = 21; return m; }
function padCardPlace(yaw) { fwd.set(0, 0, -1).applyQuaternion(V.head); if (yaw == null) { padYaw = Math.atan2(-fwd.x, -fwd.z); padPitch = Math.max(-40, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 17)) * V.D; } const hp = padPitch, o = V.cam ? V.cam.position : V.UP.clone().setY(0);
  padMesh.position.set(o.x - Math.sin(padYaw) * Math.cos(hp) * 1.3, o.y + Math.sin(hp) * 1.3, o.z - Math.cos(padYaw) * Math.cos(hp) * 1.3); padMesh.rotation.set(hp, padYaw, 0, 'YXZ'); }
// (0.11.33) other controls picked up on a headset: the card is made again in their words
function padCardNew() { if (padMesh) { hudFree(padMesh); padMesh = null; } }
function padCardStep(now, dt = 0) {
  if (V.padWant && V.ready && !V.fadeAct) { const w = V.padWant; V.padWant = null; const on = w === 'show' || (w === 'toggle' && !(padMesh && now < padUntil));
    if (on) { if (!padMesh) { padMesh = padCardMesh(); padMesh.userData.a = 0; padMesh.material.opacity = 0; V.scene.add(padMesh); } padCardPlace(); padUntil = w === 'show' ? now + 12000 : now + 600000; V.padShown++; } else padUntil = 0; }
  if (!padMesh) return; const u = padMesh.userData, want = now < padUntil && !V.menuOn && !(xr.session && V.toolsNow.open); /* (0.8.9: it fades in and out, never pops) */
  u.a = want ? Math.min(1, u.a + dt / 0.22) : Math.max(0, u.a - dt / 0.3); padMesh.material.opacity = u.a * u.a * (3 - 2 * u.a); padMesh.visible = u.a > 0;
  if (padMesh.visible) { fwd.set(0, 0, -1).applyQuaternion(V.head); let dy = Math.atan2(-fwd.x, -fwd.z) - padYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (Math.abs(dy) > 25 * V.D) padGlide = true; else if (Math.abs(dy) < 2 * V.D) padGlide = false;
    if (padGlide) { padYaw += dy * 0.08; padCardPlace(padYaw); } /* (turned away, it glides after you, never jumps) */ padMesh.lookAt(V.cam ? V.cam.position : V.UP.clone().setY(0)); } } /* (it faces the eye, level, so its words stay square on) */

export { infoCard, srcLine, hint, wxShown, showWeather, padCardStep, padCardNew, hudStep, hudOverlaps, padMesh, hud, listenCue, hintMesh, makeListen, listenMesh };
