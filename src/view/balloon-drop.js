// (hab, 14 Dec 2026) Balloon drop in the view: the space project's balloon-launched glider, flown from launch to
// landing on one card that floats ahead of you. Tools ring (LB), Fly, Balloon drop; again or B: stop.
// Brian's picks (14 Dec, "go with those"): time 20 times faster with a skip to release; the autopilot flies it home and
// the left stick takes over at any time (5 s let go and the autopilot has it back). The long track on the Earth globe
// and the terrain for the landing are the next steps; this card shows the whole flight from the side.
// - A: let go now (while it climbs). X: skip the climb, let go at the release height (28 km).
// - Left stick, after release: steer (left and right) and fly slower (back) or faster (forward).
// - The card: the side view of the flight (height against distance from home), and its readouts: height, distance
//   home, airspeed, sink, the air (temperature, how much air is still above it, the Pfotzer zone where cosmic rays
//   peak), who flies it, the motor battery. On landing it turns into the report.
// The sums are src/hab/drop.js (the same as src/hab/mission.js, a step at a time); the glider's figures are
// assets/models/hab-glider.json. Winds: the typical winter preset from October to March, summer from April to September (not a forecast).
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { drop } from '../hab/drop.js';
import { PRESETS } from '../hab/winds.js';
import { C as KC, cardMesh } from '../hud-kit.js';
import { hint } from './hud.js';
import { fwd } from './panels.js';
import { schemeWords } from '../padmap.js';
import { V } from './state.js';

const SPEC = new URL('../../assets/models/hab-glider.json', import.meta.url);
const ST = { starts: 0, stops: 0, releases: 0, skips: 0, landings: 0, err: '' };
let f = null, spec = null, season = 'winter', card = null, cYaw = 0, cPitch = 0, glide = false, paintT = 0, stick = { x: 0, y: 0 }, busy = false, lastStage = '';
const W = 1100, H = 660, WIDE = 1.0;
export const habOn = () => !!f;
export function habInput(s) { stick = { x: (s && s.x) || 0, y: (s && s.y) || 0 }; }

async function start() {
  if (busy) return; busy = true;
  try { if (!spec) { const r = await fetch(SPEC); if (!r.ok) throw new Error('glider figures ' + r.status); spec = await r.json(); } }
  catch (e) { ST.err = (e && e.message) || String(e); busy = false; hint('Balloon drop', 'The glider\'s figures did not load (' + ST.err + '). Try again with a signal.'); return; }
  busy = false;
  const m = new Date().getMonth(); season = m >= 3 && m <= 8 ? 'summer' : 'winter';   // April to September: summer winds
  f = drop({ spec, wind: PRESETS[season] }); ST.starts++; lastStage = 'climb';
  if (!card) { card = cardMesh(THREE, WIDE, W, H, paint); card.renderOrder = 21; }
  if (!card.parent) V.scene.add(card); card.visible = true; place(true); V.pulse('panel');
  hint('Balloon drop', 'Climbing under the balloon at 20 times real speed. A: let go now. X: skip to 28 km. B: stop.');
}
function stop() { if (!f) return; f = null; ST.stops++; stick = { x: 0, y: 0 }; if (card) card.visible = false; }

// commands from the page: 'balloon' (the Tools ring), 'detail' (X: skip to release), 'table' (B: stop)
export function habCmd(c) {
  if (c === 'balloon') { if (f && f.stage !== 'landed') { V.pulse('back'); stop(); } else { stop(); start(); } return true; }
  if (!f) return false;
  if (c === 'detail') { if (f.stage === 'climb') { f.skip(); ST.skips++; V.pulse('panel'); hint('Balloon drop', 'Skipped to ' + km(f.releasedM) + ', ' + km(Math.hypot(f.e, f.n)) + ' downwind. Gliding home.'); } return true; }
  if (c === 'table') { V.pulse('back'); stop(); return true; }
  return false;
}
// A while it flies: let go (climbing). Returns true when it used the press.
export function habPick() { if (!f) return false; if (f.stage === 'climb') { f.release(); ST.releases++; V.pulse('panel'); hint('Balloon drop', 'Let go at ' + km(f.releasedM) + '. The autopilot heads home: the left stick takes over.'); } return true; }

const km = (m) => (m == null ? '-' : m >= 9500 ? Math.round(m / 1000) + ' km' : (m / 1000).toFixed(1) + ' km');
const STAGE = { climb: 'Climbing under the balloon', glide: 'Gliding home', motor: 'Motor on, flying home', landed: 'Landed' };
// the card: a side view of the flight and the readouts; after landing, the report
function paint(k) {
  const g = k.g; if (!f) return; const M = 18, r = f.report(), a = f.air(), done = f.stage === 'landed';
  k.panel(M, M, W - 2 * M, H - 2 * M, { state: 'focus', focusT: 1 });
  k.text('kicker', 'Balloon drop · ' + f.speed + '× time · typical ' + season + ' winds', 50, 62, KC.accentHi);
  k.text('title', done ? 'Landed ' + km(r.fromHome) + ' from home' : STAGE[f.stage], 50, 112, KC.white, { max: W - 100 });
  // the side view: height (0 to 30 km) against distance from home (0 at the left)
  const X0 = 120, X1 = W - 60, Y0 = 150, Y1 = 380, far = Math.max(20e3, ...f.track.map((p) => Math.hypot(p.e, p.n)), Math.hypot(f.e, f.n)) * 1.05;
  const sx = (d) => X0 + (d / far) * (X1 - X0), sy = (h) => Y1 - (h / 30000) * (Y1 - Y0);
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 2; for (const h of [0, 10000, 20000, 30000]) { g.beginPath(); g.moveTo(X0, sy(h)); g.lineTo(X1, sy(h)); g.stroke(); k.text('caption', h / 1000 + ' km', X0 - 8, sy(h), KC.t3, { align: 'right' }); }
  g.fillStyle = 'rgba(201,133,74,0.10)'; g.fillRect(X0, sy(20000), X1 - X0, sy(15000) - sy(20000)); k.text('caption', 'Pfotzer zone', X1 - 6, sy(17500), KC.t3, { align: 'right' });
  k.text('caption', 'home', X0, Y1 + 22, KC.t2, { align: 'center' }); k.text('caption', km(far), X1, Y1 + 22, KC.t3, { align: 'right' });
  const pts = f.track.concat([{ e: f.e, n: f.n, h: f.h, stage: f.stage }]);
  for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i]; g.strokeStyle = q.stage === 'climb' ? KC.t2 : q.stage === 'motor' ? KC.alert : KC.accentHi; g.lineWidth = q.stage === 'climb' ? 3 : 5; g.setLineDash(q.stage === 'climb' ? [6, 8] : []);
    g.beginPath(); g.moveTo(sx(Math.hypot(p.e, p.n)), sy(p.h)); g.lineTo(sx(Math.hypot(q.e, q.n)), sy(q.h)); g.stroke(); } g.setLineDash([]);
  g.beginPath(); g.arc(sx(Math.hypot(f.e, f.n)), sy(f.h), 10, 0, 2 * Math.PI); g.fillStyle = KC.white; g.fill();
  // the readouts, three columns of two
  const rows = done
    ? [['Flight', Math.round(r.minutes) + ' min'], ['Let go at', km(r.releasedM)], ['Glide ended', r.glideEnd ? km(r.glideEnd.dist) + ' out' : '-'],
       ['Motor flew', km(r.motorM)], ['Battery used', r.batteryUsedWh.toFixed(0) + ' of ' + f.batteryWh + ' Wh'], ['You flew it', r.takeovers ? r.takeovers + (r.takeovers > 1 ? ' times' : ' time') : 'never: autopilot']]
    : [['Height', km(f.h)], ['From home', km(Math.hypot(f.e, f.n))], [f.stage === 'climb' ? 'Climb' : 'Airspeed', f.stage === 'climb' ? '5 m/s' : Math.round(f.v) + ' m/s'],
       ['Outside', Math.round(a.T) + ' °C, ' + (a.p >= 10 ? Math.round(a.p) : a.p.toFixed(1)) + ' hPa'], ['Air above it', Math.round(a.above) + ' g/cm²' + (a.pfotzer ? ' · Pfotzer' : '')], ['Flying', f.stage === 'climb' ? 'the balloon' : f.auto ? 'autopilot' : 'you']];
  rows.forEach(([l, v], i) => { const x = 50 + (i % 3) * 340, y = 448 + Math.floor(i / 3) * 84; k.text('caption', l, x, y, KC.t3); k.text('label', v, x, y + 32, KC.t1, { max: 320 }); });
  const foot = done ? 'Balloon drop again: a new flight. B: close.' : f.stage === 'climb' ? 'A: let go now · X: skip to 28 km · B: stop' : 'Left stick: steer, slower, faster (let go 5 s: autopilot) · B: stop';
  k.text('caption', schemeWords(foot), 50, H - 46, KC.t2, { max: W - 100 });
}
function place(fresh) {
  fwd.set(0, 0, -1).applyQuaternion(V.head); if (fresh) { cYaw = Math.atan2(-fwd.x, -fwd.z); cPitch = -12 * V.D; }
  const o = V.cam.position, d = 1.5; card.position.set(o.x - Math.sin(cYaw) * Math.cos(cPitch) * d, o.y + Math.sin(cPitch) * d, o.z - Math.cos(cYaw) * Math.cos(cPitch) * d); card.lookAt(o);
}
// each picture: fly it, keep the card ahead (it glides after you when you look more than 30 degrees away), repaint 4 times a second
export function habStep(dt, now) {
  if (!f) return;
  f.step(Math.min(dt, 0.1), f.stage === 'glide' ? stick : {});
  if (f.stage !== lastStage) { if (f.stage === 'landed') { ST.landings++; V.pulse('panel'); hint('Balloon drop: landed', km(f.report().fromHome) + ' from home after ' + Math.round(f.report().minutes) + ' minutes.'); }
    else if (f.stage === 'motor') hint('Balloon drop', 'Down to ' + f.motorH + ' m and ' + km(Math.hypot(f.e, f.n)) + ' short: motor on.'); lastStage = f.stage; }
  if (!card) return; card.visible = !V.menuOn && !V.fadeAct;
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z); let dy = yaw - cYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  if (Math.abs(dy) > 30 * V.D) glide = true; else if (Math.abs(dy) < 2 * V.D) glide = false; if (glide) cYaw += dy * 0.08; place(false);
  if (now - paintT > 250) { paintT = now; card.userData.repaint(paint); }
}
export function habStats() {
  if (!f) return { on: false, ...ST };
  const r = f.report(); return { on: true, ...ST, season, stage: f.stage, auto: f.auto, h: Math.round(f.h), fromHome: Math.round(r.fromHome), minutes: Math.round(r.minutes * 10) / 10,
    releasedM: r.releasedM == null ? null : Math.round(r.releasedM), overHomeM: r.overHomeM == null ? null : Math.round(r.overHomeM), motorM: Math.round(r.motorM), batteryUsedWh: Math.round(r.batteryUsedWh * 10) / 10, takeovers: r.takeovers };
}
