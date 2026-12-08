// (0.11.7) Fly drone: your drone from My drones (drones.html), at its true size on the ground in front of you, flown with
// the controller in the usual drone layout (src/drone.js has the sums and the sticks). Tools ring (LB), Fly drone; again
// or B: stop. Brian, 8 Dec 2026: "build a way to import 3-d model drones and have the ability to test them in the engine".
// - It lands 3 m ahead of where you look (further for a big one), nose away from you.
// - The view: behind it (chase, the start), from its own camera (D-pad up), or from where you stood (D-pad down). In
//   chase and its own camera the place turns with it, as jet flight does, so the compass, the sun and picks stay right.
// - The model comes baked by My drones (one coloured mesh in metres, nose to -z, on y = 0), read here from this browser's
//   own storage (src/drones.js); nothing is sent anywhere.
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { droneToFly } from '../drones.js';
import { droneFly } from '../drone.js';
import { hint } from './hud.js';
import { fwd } from './panels.js';
import { V } from './state.js';

const d = droneFly(), ST = { starts: 0, stops: 0, views: { chase: 0, fpv: 0, watch: 0 }, err: '' };
let mesh = null, meshId = '', name = '', tris = 0, span = 0.35, cam = 'chase', bodyYaw = 0, from = null, stick2 = [0, 0], busy = false;
const LIN = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function build(m) {
  const g = new THREE.BufferGeometry(), n = m.pos.length / 3, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = LIN(m.col[i * 4 + k]);
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeVertexNormals(); g.computeBoundingBox();
  // its light baked into its colours (sky from above, a little from the sun's side): the view has no lights of its own to spare
  const nr = g.attributes.normal; for (let i = 0; i < n; i++) { const ny = nr.getY(i), nx = nr.getX(i), l = 0.42 + 0.4 * Math.max(0, ny) + 0.18 * Math.abs(nx) + 0.08 * Math.max(0, -ny); for (let k = 0; k < 3; k++) c[i * 3 + k] *= l; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const s = g.boundingBox.getSize(new THREE.Vector3()); span = Math.max(0.05, s.x, s.z);
  const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); o.rotation.order = 'YXZ'; o.frustumCulled = false; return o;
}
export const droneOn = () => d.on;
export function droneInput(s) { stick2 = [s[0] || 0, s[1] || 0]; }

async function start() {
  if (busy) return; busy = true;
  let rec = null; try { rec = await droneToFly(); } catch (e) { ST.err = (e && e.message) || String(e); }
  busy = false;
  if (!rec) { hint('Fly drone', 'No drone yet. On the start page: Settings, My drones, Add a drone.'); return; }
  if (!rec.mesh) { hint('Fly drone', rec.name + ' was kept before drones could fly. Open My drones, Look and change, and keep it again.'); return; }
  if (V.mode !== 'stand' && V.mode !== 'table') { hint('Fly drone', 'Open a place first: the drone flies over the ground.'); return; }
  if (meshId !== rec.id) { if (mesh) { V.world.remove(mesh); mesh.geometry.dispose(); } mesh = build(rec.mesh); meshId = rec.id; tris = rec.mesh.tris || rec.mesh.idx.length / 3; }
  name = rec.name;
  const go = () => { const ax = V.mode === 'stand' ? V.spot.x : V.aimed ? V.aimed.x : V.tv.cx, az = V.mode === 'stand' ? V.spot.z : V.aimed ? V.aimed.z : V.tv.cz;
    if (V.mode !== 'stand') V.setMode('stand', ax, az);
    fwd.set(0, 0, -1).applyQuaternion(V.head); bodyYaw = Math.atan2(-fwd.x, -fwd.z);
    const hdg = bodyYaw - V.northYaw, ahead = Math.max(3, span * 8), x = V.spot.x - Math.sin(hdg) * ahead, z = V.spot.z - Math.cos(hdg) * ahead;
    from = { x: V.spot.x, z: V.spot.z, yaw: V.northYaw }; d.start(x, z, V.hAt(x, z), hdg); cam = 'chase'; ST.starts++; ST.views.chase++;
    if (!mesh.parent) V.world.add(mesh); mesh.visible = true; place(); self.postMessage({ droneOn: true });
    hint('Fly drone: ' + name, 'Left stick: up, down and turn. Right stick: fly. D-pad up: its camera; down: watch it. B: stop.'); };
  V.pulse('panel'); if (V.mode === 'table') V.blink(go, 'Fly drone'); else go();
}
function stop() { if (!d.on) return; d.stop(); ST.stops++; stick2 = [0, 0]; if (mesh) mesh.visible = false; V.camYOver = null; self.postMessage({ droneOn: false });
  if (from) { const f = from; V.blink(() => { V.northYaw = f.yaw; V.setMode('stand', f.x, f.z); }); } }

// commands from the page: 'drone' (the Tools ring: start, or stop when flying), 'droneCam' with 'fpv' or 'watch' (D-pad)
export function droneCmd(c, arg) {
  if (c === 'drone') { if (d.on) { V.pulse('back'); stop(); } else start(); return true; }
  if (c === 'droneCam' && d.on) { const want = arg === cam ? 'chase' : arg; cam = want === 'fpv' || want === 'watch' ? want : 'chase'; ST.views[cam]++; V.pulse('panel');
    if (cam === 'watch' && from) { V.camYOver = null; V.northYaw = from.yaw; V.setMode('stand', from.x, from.z); }
    hint('Fly drone', cam === 'fpv' ? 'Its own camera. D-pad up again: behind it.' : cam === 'watch' ? 'Watching from where you stood. D-pad down again: behind it.' : 'Behind it.'); return true; }
  if (c === 'table' && d.on) { V.pulse('back'); stop(); return true; } /* (B stops the flight, back where you stood) */
  return false;
}

// where the drone is drawn and where the view is, each picture
function place() {
  const t = d.tilt(); mesh.position.set(d.x, d.y, d.z); mesh.rotation.set(t.pitch, d.hdg, t.roll); mesh.visible = cam !== 'fpv';
  if (cam === 'watch') return;
  let cx = d.x, cz = d.z, cy = d.y + Math.max(0.05, span * 0.15);
  if (cam === 'chase') { const back = Math.max(1.2, span * 4); cx += Math.sin(d.hdg) * back; cz += Math.cos(d.hdg) * back; cy = d.y + back * 0.22; const g = V.hAt(cx, cz); if (!Number.isNaN(g)) cy = Math.max(cy, g + 0.4); }
  V.northYaw = bodyYaw - d.hdg; V.camYOver = cy; V.setMode('stand', cx, cz);
}
export function droneStep(dt) {
  if (!d.on) return;
  if (V.mode !== 'stand') { d.stop(); ST.stops++; if (mesh) mesh.visible = false; V.camYOver = null; self.postMessage({ droneOn: false }); return; } /* (another view took over: the flight ends) */
  const w = V.walkIn || { x: 0, y: 0 };
  d.step(dt, { lx: w.x, ly: w.y, rx: stick2[0], ry: stick2[1] }, V.hAt, V.size / 2); place();
}
export function droneStats() {
  const g = d.on ? V.hAt(d.x, d.z) : NaN;
  return { on: d.on, name: d.on ? name : '', cam, tris, span: Math.round(span * 1000) / 1000, above: d.on && !Number.isNaN(g) ? Math.round((d.y - g) * 10) / 10 : null, landed: d.landed,
    v: Math.round(Math.hypot(d.vf, d.vs, d.vy) * 10) / 10, top: Math.round(d.top * 10) / 10, high: Math.round(d.high * 10) / 10, air: Math.round(d.air), flown: Math.round(d.flown), takeoffs: d.takeoffs,
    starts: ST.starts, stops: ST.stops, views: { ...ST.views }, err: ST.err };
}
