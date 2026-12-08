// (0.11.12) Ring run in the view: the game's rings over the ground, its cards, and the reaction timing (src/ring-run.js
// has the sums). Tools ring, Ring run: takes off if you are not flying, then a round of ten rings; again: a new round.
// Landing (B) ends a round. Only a ring is added round you: no cockpit and no sound (C10); a ring glides in, and
// glows as you fly through it. Also times your reaction to a flight warning, when the jet shows one (fl.warn).
// (What this part needs from the view's thread comes through V: src/draw-worker.js.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint } from './hud.js';
import { HEX } from '../hud-kit.js';
import { V } from './state.js';
import { ringRun, RADIUS } from '../ring-run.js';

const game = ringRun(Date.now()); let mesh = null, beacon = null, shownT = 0, goneT = 0, wantRound = false;
function ringMake() { if (mesh || !V.world) return;
  mesh = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 7, 12, 72), new THREE.MeshBasicMaterial({ color: V.ACCENT, transparent: true, opacity: 0.95, fog: false, depthWrite: false }));
  mesh.renderOrder = 7; mesh.visible = false; V.world.add(mesh);
  // (0.11.16) a beacon in the ring's middle, kept about 3 degrees across however far away: Brian's first run (0.11.12) got
  // 0 of 5 through with 1.7 s to react; a ring 3 km off was a hair-thin line on the phone. It fades as you close in.
  beacon = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: HEX.accentHi, transparent: true, opacity: 0.9, fog: false, depthWrite: false }));
  beacon.renderOrder = 7; beacon.visible = false; V.world.add(beacon); }
const sideWord = (s) => (s > 0 ? 'right' : 'left'), secs = (ms) => (ms / 1000).toFixed(2) + ' s';
// the Tools ring's Ring run: flying already, a new round now; on the ground, take off first and start when flying
function ringStart() { if (V.mode !== 'stand' && V.mode !== 'table') { hint('Ring run', 'Open a place first: the rings are over the ground.'); return; }
  wantRound = true; if (!V.fl.on) V.flyStart(); else ringGo(); }
function ringGo() { wantRound = false; ringMake(); game.start(); hint('Ring run', 'Ten rings, one at a time. Steer for each as soon as you see it: your reaction is timed. B: land.'); }
// each picture while flying (src/draw-worker.js, controls)
function ringStep(dt, now) {
  const fl = V.fl, w = V.walkIn || { x: 0, y: 0 }, t = V.flyIn || [0, 0], inp = { sx: w.x, sy: w.y, thr: t[1] || 0, brk: t[0] || 0 };
  if (!fl.on) { if (beacon) beacon.visible = false; if (game.on) { game.stop(); if (mesh) mesh.visible = false; hint('Ring run ended', 'Landed after ' + game.i + ' of ' + game.n + ' rings.'); } return; }
  game.warn(fl.warn && fl.warn.text ? fl.warn.text : '', inp, now); /* (0.11.12: a warning to your first move; the jet's warnings come with src/view/flight-warn.js) */
  if (wantRound) ringGo();
  const prev = game.ring, thr0 = game.through;
  const ev = !game.on ? '' : game.step(dt, { x: fl.x, y: fl.y, z: fl.z, hdg: fl.hdg, v: fl.v }, inp, V.hAt, V.size / 2, now), R = game.ring; /* (after a round: '' and no ring, the last one fading) */
  if (ev === 'show') { shownT = now; mesh.position.set(R.x, R.y, R.z); mesh.rotation.set(0, Math.atan2(R.nx, R.nz), 0); mesh.material.color.set(V.ACCENT); mesh.visible = true;
    hint('Ring ' + (game.i + 1) + ' of ' + game.n, 'Off to the ' + sideWord(R.side) + '.'); }
  else if (ev === 'through' || ev === 'missed' || ev === 'done') { const last = prev ? prev.react : null, went = game.through > thr0; goneT = now;
    if (went) { mesh.material.color.set(HEX.accentHi); V.pulse('panel'); }
    if (ev === 'done') { const r = game.lastRound; hint('Ring run: ' + r.through + ' of ' + r.of + ' through', r.timed ? 'Reaction: middle ' + secs(r.mid) + ', best ' + secs(r.best) + '. Tools, Ring run: again.' : 'No reaction timed. Tools, Ring run: again.'); }
    else hint(went ? 'Through' : 'Missed', last != null && last >= 0 ? 'Reaction ' + secs(last) : 'Next ring coming.'); }
  // the ring glides in over 0.3 s and out over 0.4 s (smooth before sharp)
  if (beacon) { const r = game.ring; beacon.visible = !!(r && mesh && mesh.visible);
    if (beacon.visible) { const d = Math.hypot(r.x - fl.x, r.y - fl.y, r.z - fl.z); beacon.position.set(r.x, r.y, r.z); beacon.scale.setScalar(Math.max(4, d * 0.026)); beacon.rotation.y = now / 600; beacon.material.opacity = 0.9 * Math.min(1, Math.max(0, (d - 250) / 500)); } }
  if (mesh && mesh.visible) { const a = game.ring ? Math.min(1, (now - shownT) / 300) : Math.max(0, 1 - (now - goneT) / 400); mesh.material.opacity = 0.95 * a; mesh.scale.setScalar(0.6 + 0.4 * a); if (!game.ring && a <= 0) mesh.visible = false; }
}
function ringStats() { return game.sum(); }
export { ringStart, ringStep, ringStats };
