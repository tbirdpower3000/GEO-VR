// (0.7.4) earthquakes
// The page asks USGS for the earthquakes inside the place (src/quakes.js) and sends them here. Each is drawn where it
// started: a ring on the ground above it (the epicentre), a dot at its true depth below (the focus, or hypocentre), and
// a line between them. The dots and lines are drawn through the ground, as if it were glass. Size goes with magnitude
// (each step of one magnitude about 1.6 times wider); colour with age: ember for the past day, glacier blue for the past
// week, grey before that. On the table the heights are drawn 1.5 times, and so are the depths. Rest the ring on one, or
// pinch, for its magnitude, time and depth (and USGS's aftershock forecast, for the large ones).
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint, srcLine } from './hud.js';
import { C as KC, HEX, fmt } from '../hud-kit.js'; /* (0.11.0: the one look for every card and readout) */
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const QMAX = 300, QCOL = [[86400e3, HEX.alert], [7 * 86400e3, HEX.accentHi], [Infinity, HEX.muted]]; /* (0.11.0: ember the last day, light sandstone the last week, muted older: blue is kept for live sensors) */
const QLEGEND = [{ color: KC.alert, label: 'Last day', shape: 'ring' }, { color: KC.accentHi, label: 'Last week', shape: 'ring' }, { color: KC.muted, label: 'Older', shape: 'ring' }, { color: KC.t2, label: 'Dot: depth', shape: 'dot', size: 0.6 }];
let quakes = [], quakeGroup = null, qRings = null, qDots = null, qLines = null, qMark = null, quakeEx = 0, quakeKey = '';
const qm = new THREE.Matrix4(), qq = new THREE.Quaternion(), qs = new THREE.Vector3(), qp = new THREE.Vector3(), qc = new THREE.Color(), FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
function makeQuakes() {
  quakeGroup = new THREE.Group(); V.world.add(quakeGroup);
  qRings = new THREE.InstancedMesh(new THREE.RingGeometry(0.72, 1, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, fog: false }), QMAX);
  qDots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false }), QMAX);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(QMAX * 6), 3)); lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(QMAX * 6), 3));
  qLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, fog: false }));
  qMark = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xf0ebe4, wireframe: true, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, fog: false }));
  qRings.renderOrder = 14; qLines.renderOrder = 15; qDots.renderOrder = 16; qMark.renderOrder = 17; /* (under the panels at your feet, 20) */
  for (const o of [qRings, qDots, qLines, qMark]) { o.frustumCulled = false; quakeGroup.add(o); }
  qRings.count = qDots.count = 0; qLines.geometry.setDrawRange(0, 0); qMark.visible = false;
}
function quakesClear() { quakes = []; quakeKey = ''; V.aimedQuake = null; if (qRings) quakeLayout(); }
function quakesSet(m) { if (m.key !== V.siteKey || !V.frame) return; quakeKey = m.key; const now = Date.now();
  quakes = (m.list || []).map((q) => { const t = V.mercator(q.lat, q.lon, V.frame.z), x = ((t.x - V.frame.x0) / 3 - 0.5) * V.frame.size, z = ((t.y - V.frame.y0) / 3 - 0.5) * V.frame.size;
    return { ...q, x, z, r: Math.min(V.size * 0.05, V.size * 0.006 * 1.6 ** (q.mag - 1.5)), col: QCOL.find(([age]) => now - q.t < age)[1] }; })
    .filter((q) => Math.abs(q.x) <= V.size / 2 && Math.abs(q.z) <= V.size / 2).slice(0, QMAX);
  quakeLayout(); }
// (again when the ground changes under them: a detail patch, or the table's heights drawn 1.5 times)
function quakeLayout() { if (!qRings) return; quakeEx = V.mode === 'table' ? V.tableEx() : 1; const lp2 = qLines.geometry.attributes.position.array, lc = qLines.geometry.attributes.color.array; let n = 0;
  for (const q of quakes) { const g = V.hAt(q.x, q.z); if (Number.isNaN(g)) { q.hide = true; continue; } q.hide = false;
    q.gy = g + q.r * 0.12; q.fy = -q.depth * 1000 - V.base; /* (heights here are metres above the place's lowest point, base; the depth is below sea level) */
    qm.compose(qp.set(q.x, q.gy, q.z), FLAT, qs.set(q.r, q.r, q.r / quakeEx)); qRings.setMatrixAt(n, qm);
    qm.compose(qp.set(q.x, q.fy, q.z), qq.identity(), qs.set(q.r * 0.55, (q.r * 0.55) / quakeEx, q.r * 0.55)); qDots.setMatrixAt(n, qm);
    qc.set(q.col); qRings.setColorAt(n, qc); qDots.setColorAt(n, qc);
    lp2.set([q.x, q.gy, q.z, q.x, q.fy, q.z], n * 6); lc.set([qc.r, qc.g, qc.b, qc.r, qc.g, qc.b], n * 6); n++; }
  qRings.count = qDots.count = n; qLines.geometry.setDrawRange(0, n * 2);
  qRings.instanceMatrix.needsUpdate = qDots.instanceMatrix.needsUpdate = true; if (qRings.instanceColor) qRings.instanceColor.needsUpdate = qDots.instanceColor.needsUpdate = true;
  qLines.geometry.attributes.position.needsUpdate = qLines.geometry.attributes.color.needsUpdate = true; }
// the quake the ring is on: its focus near the line of sight (within its size, or within about 0.7 degrees when far off), or
// the ground under the ring inside its epicentre's ring; the nearest such
const qv = new THREE.Vector3();
function quakeHit() { if (!V.quakesOn || !quakes.length || !V.heights) return null; V.inv.copy(V.world.matrixWorld).invert(); V.lo3.copy(V.rayO).applyMatrix4(V.inv); V.ld3.copy(V.rayO).add(V.rayD).applyMatrix4(V.inv).sub(V.lo3).normalize();
  let best = null, bs = 1;
  for (const q of quakes) { if (q.hide) continue;
    for (const y of [q.fy, q.gy]) { qv.set(q.x - V.lo3.x, y - V.lo3.y, q.z - V.lo3.z); const t = qv.dot(V.ld3); if (t <= 0) continue; const d = qv.addScaledVector(V.ld3, -t).length(), lim = Math.max(q.r * 1.1, t * 0.012), sc = d / lim; if (sc < bs) { bs = sc; best = q; } } }
  return best; }
const qAgo = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 90 ? m + ' minutes ago' : m < 48 * 60 ? Math.round(m / 60) + ' hours ago' : Math.round(m / 1440) + ' days ago'; };
function showQuake(q) { V.quakePicks++; const d = new Date(q.t);
  let more = ''; const wk = q.oaf && (q.oaf.find((w) => /week/.test(w.label)) || q.oaf[0]);
  if (wk) { const pc = (m) => { const b = wk.bins.find((x) => x.mag === m); return b ? 'magnitude ' + m + ' or more ' + (b.p < 0.01 ? 'under 1%' : Math.round(b.p * 100) + '%') : null; };
    more = '. Aftershocks in the next ' + (wk.label || 'week') + ' (USGS forecast): ' + [pc(3), pc(5)].filter(Boolean).join(', '); }
  hint(fmt.mag(q.mag) + ' earthquake', qAgo(q.t) + ', ' + d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (more ? more.replace(/^\. /, '. ') : '') + '.',
    { kicker: 'Earthquake', stats: [[q.mag.toFixed(1), '', 'Magnitude'], [q.depth < 1 ? '<1' : String(Math.round(q.depth)), 'km', 'Deep'], [qAgo(q.t).split(' ')[0], qAgo(q.t).split(' ')[1], 'Ago']], legend: QLEGEND, source: srcLine('quakes'), ms: 9000 }); } /* (0.10.1, C8: where it is from and how sure; LB, Sources for more) */

export { QLEGEND, quakesClear, quakeLayout, quakes, quakeEx, showQuake, makeQuakes, quakeHit, qMark, quakeGroup, quakesSet, qv, qRings, qLines, qDots, qc };
