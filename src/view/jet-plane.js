// (F-104) Jet flight's plane: the F-104 from assets/models (made in Blender by scripts/blender/f104.py, to the mesh
// standard), drawn where jet flight is, with the view behind it (3rd person, the start) or from the pilot's seat (1st
// person); D-pad up while flying switches between them. Its exhaust burns brighter, with shock diamonds, with the throttle
// past 85% (the afterburner), and it leaves a faint smoke trail.
// Brian, 8 Dec 2026: "can we add a model in for the plane. Can we make a model of a F-104 starfighter in blender then
// import it"; "1st and 3rd person view"; "can we add the jet exhaust and make it realistic". This supersedes the
// camera-only part of C10 for the plane itself (CORRECTIONS.md); still no cockpit panel, HUD or sound here.
// How it flies (src/flight.js) is the jet flight thread's; the figures that set it are in assets/models/f104.json, the
// aircraft standard (docs/AIRCRAFT.md, src/aircraft-std.js), read here and handed to the flight as planePerf().
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { glbMesh } from '../glb-mesh.js';
import { flightPerf } from '../aircraft-std.js';
import { V } from './state.js';

const MODEL = new URL('../../assets/models/f104.glb', import.meta.url), SPEC = new URL('../../assets/models/f104.json', import.meta.url);
const BACK = 19, UP = 3.8; /* (3rd person: the eye 19 m behind the plane's middle and 3.8 m above it: the whole plane in view, a little below the middle) */
const ST = { loaded: false, ms: 0, tris: 0, err: '', views: { third: 0, first: 0 }, ab: 0 };
let plane = null, rig = null, flame = null, diamonds = [], trail = null, spec = null, perf = null, view = 'third', loading = null, mid = 2, eye = null, nozzle = null, abNow = 0;
const LIN = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

// the model and its spec, fetched once (about 1 MB at most; kept by the service worker for no signal)
export function planeLoad() {
  if (loading) return loading;
  const t0 = performance.now();
  loading = Promise.all([fetch(MODEL).then((r) => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); }), fetch(SPEC).then((r) => (r.ok ? r.json() : null)).catch(() => null)])
    .then(([buf, s]) => { spec = s; perf = s ? flightPerf(s) : null; build(glbMesh(buf)); ST.loaded = true; ST.ms = Math.round(performance.now() - t0); })
    .catch((e) => { ST.err = (e && e.message) || String(e); });
  return loading;
}
// the real figures (and the game's own choices) for the flight sums, once loaded; null until then
export const planePerf = () => perf;

function build(m) {
  const g = new THREE.BufferGeometry(), n = m.pos.length / 3, c = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) c[i] = LIN(m.col[(i / 3 | 0) * 4 + (i % 3)]);
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  if (m.nrm) g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3)); else g.computeVertexNormals();
  g.computeBoundingBox(); const bb = g.boundingBox; mid = (bb.max.y - bb.min.y) / 2; ST.tris = m.tris;
  // the pilot's eye: from the spec's seat if it gives one, else a little under the top of the canopy, a fifth of the way back
  const seat = spec && spec.seat && Array.isArray(spec.seat.value) ? spec.seat.value : null;
  if (seat) eye = new THREE.Vector3(...seat);
  else { const z = bb.min.z + (bb.max.z - bb.min.z) * 0.29; let top = 0; const p = m.pos; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - z) < 0.4 && Math.abs(p[i]) < 0.3) top = Math.max(top, p[i + 1]); eye = new THREE.Vector3(0, top - 0.12, z); }
  // the jet pipe: the back of the body, round its middle line
  let ys = 0, k = 0, r = 0; const p = m.pos; for (let i = 0; i < p.length; i += 3) if (p[i + 2] > bb.max.z - 0.35 && Math.abs(p[i]) < 1.2 && p[i + 1] < bb.max.y * 0.6) { ys += p[i + 1]; k++; }
  const ny = k ? ys / k : mid; for (let i = 0; i < p.length; i += 3) if (p[i + 2] > bb.max.z - 0.35 && Math.abs(p[i + 1] - ny) < 1.2) r = Math.max(r, Math.abs(p[i]));
  nozzle = { y: ny, z: bb.max.z, r: Math.max(0.3, Math.min(0.7, r * 0.8)) };
  plane = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.42 }));
  plane.rotation.order = 'YXZ'; plane.frustumCulled = false; plane.visible = false;
  // its own light: only this plane is lit (the place's ground and cards are unlit, so nothing else changes): sky from
  // above and a high sun, which stays put as the plane turns, since the rig does not turn with it
  rigMake();
  exhaust();
}

// the exhaust: an afterburner flame (two glowing cones), shock diamonds in it, and a faint smoke trail behind
function exhaust() {
  const add = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  flame = new THREE.Group(); flame.position.set(0, nozzle.y, nozzle.z);
  const outer = new THREE.Mesh(new THREE.ConeGeometry(nozzle.r * 0.95, 1, 18, 1, true), add(0xff8a3a)); outer.rotation.x = -Math.PI / 2; outer.geometry.translate(0, -0.5, 0); /* (the cone's point away from the jet pipe) */
  const core = new THREE.Mesh(new THREE.ConeGeometry(nozzle.r * 0.6, 1, 14, 1, true), add(0x9ec8ff)); core.rotation.x = -Math.PI / 2; core.geometry.translate(0, -0.5, 0);
  flame.add(outer, core); flame.userData = { outer, core };
  diamonds = []; for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), add(0xffe6f2)); d.scale.set(nozzle.r * 0.42, nozzle.r * 0.42, nozzle.r * 0.7); flame.add(d); diamonds.push(d); }
  plane.add(flame);
  // the smoke trail: two crossed ribbons through the last 48 places of the jet pipe, fading out behind (in the place's frame)
  const N = 48, g = new THREE.BufferGeometry(), pos = new Float32Array(N * 4 * 3), col = new Float32Array(N * 4 * 4), idx = [];
  for (let i = 0; i < N - 1; i++) for (const o of [0, 2]) { const a = i * 4 + o, b = (i + 1) * 4 + o; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setIndex(idx);
  trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); trail.frustumCulled = false; trail.visible = false;
  trail.userData = { N, pts: [], t: 0 };
}

// (0.11.12) the plane's lights are in the scene from the start and never taken out or hidden: in three.js every object's
// graphics-chip program is keyed on the scene's lights, so adding or hiding a light remade the program of everything
// drawn, in the middle of a picture (Brian's 0.11.9 run on the phone: 2.6 s frozen as a flight began, 1.4 s and 0.75 s
// as detail was placed). Nothing else in the place is lit, so lights that stay put change nothing else.
function rigMake() {
  if (rig) return rig;
  rig = new THREE.Group(); const sun = new THREE.DirectionalLight(0xfff4e6, 2.4); sun.position.set(0.35, 1, 0.25).multiplyScalar(100); rig.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0f2, 0x6b5f50, 1.5));
  return rig;
}
// once, as the scene is built (before the first picture's programs are made)
export function planeLights(world) { world.add(rigMake()); }
// (0.11.12) the plane's programs made as it will be drawn, off the picture, before it is first shown, so the first flight
// does not pay for them: planeWarm(compile) once at the start hands over the view's compileAsDrawn; planeWarm() starts
// it (the Tools ring opening, or a take-off), and the plane is drawn only once it is ready (till then the camera flies
// alone). Not at the start itself: fetching and making it there slowed the first seconds of every run.
let compileFn = null, warmP = null, ready = false;
export function planeWarm(compile) {
  if (compile) { compileFn = compile; return null; }
  if (warmP || !compileFn) return warmP || planeLoad();
  warmP = planeLoad().then(() => (plane ? Promise.all([compileFn(plane), compileFn(trail)]) : null)).catch(() => {}).then(() => { ready = true; });
  return warmP;
}
export const planeView = () => view;
// starting and landing: shown, or put away (the flight itself is in src/draw-worker.js's jet flight section)
let shown = false;
export function planeShow(on) {
  if (on) { planeWarm(); ST.views[view]++; } shown = on;
  if (!plane) return; /* (still loading: planeStep puts it in once it is here) */
  if (on) trail.userData.pts = [];
  plane.visible = trail.visible = on; /* (the lights stay as they are: rigMake) */
}
// D-pad up while flying: behind the plane, or in the pilot's seat
export function planeCmd(c) {
  if (c !== 'jetView') return false;
  view = view === 'third' ? 'first' : 'third'; ST.views[view]++;
  return true;
}

const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3();
// each picture while flying: the plane put where the flight is, and where the eye goes. f: the flight (src/flight.js:
// x, y, z, hdg, bank, pitch, v); thr: the triggers held [left, right]; dt seconds. Returns { x, y, z } for the eye.
export function planeStep(f, thr, dt) {
  const ax = -Math.sin(f.hdg), az = -Math.cos(f.hdg);
  if (!plane || !ready) { return { x: f.x, y: f.y, z: f.z }; } /* (still loading, or its programs still being made: the camera flies alone, as before) */
  if (!plane.parent) V.world.add(plane, trail); if (!rig.parent) V.world.add(rig); if (!plane.visible) { trail.userData.pts = []; plane.visible = trail.visible = shown; }
  /* (in the seat too: the nose and the wings are seen from the pilot's eye; the canopy's inside faces are not drawn) */
  plane.position.set(f.x, f.y - mid, f.z); plane.rotation.set(f.pitch || 0, f.hdg, -(f.bank || 0)); plane.updateMatrix();
  rig.position.set(f.x, f.y, f.z);
  // exhaust: dull red at cruise; with the right trigger pulled past half, the afterburner lights: longer, brighter, with diamonds
  const want = (f.thr != null ? f.thr > 0.85 : thr && thr[1] > 0.5) ? 1 : 0; /* (the flight's own throttle, held where the triggers leave it: past 85%, afterburner) */ abNow += Math.max(-dt * 2.5, Math.min(dt * 4, want - abNow)); if (want) ST.ab += dt;
  const fo = flame.userData.outer, fc = flame.userData.core, L = 1.2 + abNow * 5.5, flick = 1 + 0.06 * Math.sin(performance.now() * 0.05);
  fo.scale.set(1, L * flick, 1); fo.material.opacity = 0.18 + 0.5 * abNow; fc.scale.set(1, L * 0.7, 1); fc.material.opacity = 0.1 + 0.55 * abNow;
  diamonds.forEach((d, i) => { d.position.set(0, 0, 0.55 * nozzle.r + i * L / 5.5); d.material.opacity = abNow * (0.55 - i * 0.09); d.visible = abNow > 0.05; });
  smoke(f, dt);
  if (view === 'first' && eye) {
    e.set(f.pitch || 0, f.hdg, -(f.bank || 0)); q.setFromEuler(e); v.copy(eye).applyQuaternion(q);
    return { x: plane.position.x + v.x, y: plane.position.y + v.y, z: plane.position.z + v.z };
  }
  let cy = f.y + UP; const cx = f.x - ax * BACK, cz = f.z - az * BACK, g = V.hAt(cx, cz); if (!Number.isNaN(g)) cy = Math.max(cy, g + 3);
  return { x: cx, y: cy, z: cz };
}
function smoke(f, dt) {
  const u = trail.userData, N = u.N; u.t += dt; if (u.t < 0.06 && u.pts.length) return; u.t = 0;
  v.set(0, nozzle.y, nozzle.z + 0.5).applyQuaternion(plane.quaternion).add(plane.position); u.pts.unshift([v.x, v.y, v.z]); if (u.pts.length > N) u.pts.length = N;
  const pos = trail.geometry.attributes.position.array, col = trail.geometry.attributes.color.array, w0 = nozzle.r * 0.6;
  for (let i = 0; i < N; i++) { const p = u.pts[Math.min(i, u.pts.length - 1)], w = w0 + i * 0.12, a = i < u.pts.length && i > 2 ? 0.07 * (1 - i / N) : 0; /* (faint, and not right at the jet pipe, where the flame is) */
    const k = i * 12; pos[k] = p[0] - w; pos[k + 1] = p[1]; pos[k + 2] = p[2]; pos[k + 3] = p[0] + w; pos[k + 4] = p[1]; pos[k + 5] = p[2];
    pos[k + 6] = p[0]; pos[k + 7] = p[1] - w; pos[k + 8] = p[2]; pos[k + 9] = p[0]; pos[k + 10] = p[1] + w; pos[k + 11] = p[2];
    for (let j = 0; j < 4; j++) { const c = i * 16 + j * 4; col[c] = col[c + 1] = col[c + 2] = 0.42; col[c + 3] = a; } }
  trail.geometry.attributes.position.needsUpdate = true; trail.geometry.attributes.color.needsUpdate = true;
}
export function planeStats() {
  return { loaded: ST.loaded, ms: ST.ms, tris: ST.tris, err: ST.err, view, views: { ...ST.views }, afterburnerS: Math.round(ST.ab * 10) / 10, spec: spec ? spec.name : '' };
}
