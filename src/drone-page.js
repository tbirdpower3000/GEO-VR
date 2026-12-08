// (0.11.5) My drones (drones.html): add a drone's 3D model, see it turning at its true size, fix which way is up and
// which way the nose points, and keep it on this device (src/drones.js). Flying it over the ground comes next (the spec's
// step 2). The file is checked first (src/drone-file.js), then opened with three.js's own loaders (pinned, r178).
// window.dronePage is what tests/quick/28-drones.cjs reads.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.module.js';
import { sniff, guessUnits, upAxis, spanOf, factsLine, ACCEPT, FORMATS, MAX_BYTES } from './drone-file.js';
import { listDrones, getDrone, saveDrone, removeDrone } from './drones.js';
const EX = 'https://cdn.jsdelivr.net/npm/three@0.178.0/examples/jsm/';
const $ = (id) => document.getElementById(id);
const st = window.dronePage = { mode: 'list', problem: '', facts: null, ms: 0, count: 0, add: (f) => addFile(f) };

// ---------- the turning model ----------
let renderer = null, scene, camera, holder, turn, upr, grid, arrow, raw = null, radius = 0.3, yaw = 0.6, pitch = 0.42, drag = null, spin = true, raf = 0;
function view() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); $('model').prepend(renderer.domElement);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x1c1814);
  camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3128, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(0.5, 1, 0.7); scene.add(sun);
  holder = new THREE.Group(); turn = new THREE.Group(); upr = new THREE.Group(); holder.add(turn); turn.add(upr); scene.add(holder);
  const c = renderer.domElement;
  c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch }; spin = false; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => { if (!drag) return; yaw = drag.yaw - (e.clientX - drag.x) * 0.01; pitch = Math.max(0.05, Math.min(1.4, drag.pitch + (e.clientY - drag.y) * 0.01)); });
  c.addEventListener('pointerup', () => { drag = null; });
}
function ground(span) {
  // squares of 10 cm under it (1 m for a big one), and the nose arrow: the drone's front faces -z, as GEO-VR looks
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  if (arrow) scene.remove(arrow);
  const cell = span > 2 ? 1 : 0.1, n = Math.max(4, Math.ceil((span * 1.6) / cell / 2) * 2);
  grid = new THREE.GridHelper(n * cell, n, 0x5a4a3a, 0x3a3128); scene.add(grid);
  arrow = new THREE.Mesh(new THREE.ConeGeometry(span * 0.05, span * 0.14, 3), new THREE.MeshBasicMaterial({ color: 0xc9854a }));
  arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, 0.002, -(span / 2 + span * 0.16)); scene.add(arrow);
}
function frame() {
  if (!renderer) return;
  const el = $('model'), w = el.clientWidth, h = el.clientHeight;
  if (w && h && (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio()) || renderer.domElement.height !== Math.round(h * renderer.getPixelRatio()))) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (spin) yaw += 0.006;
  const half = (camera.fov * Math.PI) / 360, d = (radius / Math.sin(Math.min(half, Math.atan(Math.tan(half) * camera.aspect)))) * 1.15;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d + radius * 0.3, Math.cos(yaw) * Math.cos(pitch) * d); camera.lookAt(0, radius * 0.3, 0);
  renderer.render(scene, camera); st.frames = (st.frames || 0) + 1;
  raf = $('editor').hidden ? 0 : requestAnimationFrame(frame);
}

// ---------- opening a file with three.js's loaders ----------
async function parse(format, buf) {
  if (format === 'glb' || format === 'gltf') {
    const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([import(EX + 'loaders/GLTFLoader.js'), import(EX + 'loaders/DRACOLoader.js'), import(EX + 'libs/meshopt_decoder.module.js')]);
    const l = new GLTFLoader(), draco = new DRACOLoader(); draco.setDecoderPath(EX + 'libs/draco/gltf/'); l.setDRACOLoader(draco); l.setMeshoptDecoder(MeshoptDecoder); /* (compressed files, as Sketchfab and gltf-transform make them) */
    return new Promise((ok, bad) => l.parse(buf, '', (g) => ok(g.scene), (e) => bad(e)));
  }
  if (format === 'obj') { const { OBJLoader } = await import(EX + 'loaders/OBJLoader.js'); return new OBJLoader().parse(new TextDecoder().decode(buf)); }
  const { STLLoader } = await import(EX + 'loaders/STLLoader.js'), g = new STLLoader().parse(buf); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: g.hasColors ? 0xffffff : 0x8f8a84, vertexColors: !!g.hasColors, roughness: 0.6, metalness: 0.2 }));
}
function triangles(o) { let n = 0; o.traverse((m) => { if (m.isMesh && m.geometry) { const g = m.geometry; n += (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3; } }); return Math.round(n); }
// the model's box in its own units, once stood up (up: which of its axes is up)
function standUp(up) { upr.rotation.set(up === 2 ? -Math.PI / 2 : 0, 0, up === 0 ? Math.PI / 2 : 0); }
function unitBox(up) { const s = turn.scale.x, q = turn.rotation.y; turn.scale.setScalar(1); turn.rotation.y = 0; holder.position.set(0, 0, 0); standUp(up); holder.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(upr); turn.scale.setScalar(s); turn.rotation.y = q; return b.getSize(new THREE.Vector3()).toArray(); }
// cur: the drone being looked at, { name, file, up, quarter, scale, span (file units), unit, sure, tris, source, licence }
let cur = null;
function place() {
  standUp(cur.up); turn.rotation.y = (cur.quarter * Math.PI) / 2; turn.scale.setScalar(cur.scale); holder.position.set(0, 0, 0); holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(turn), c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
  holder.position.set(-c.x, -b.min.y, -c.z); cur.size = size.toArray().map((v) => Math.round(v * 10000) / 10000);
  const span = spanOf(cur.size); radius = Math.max(0.05, size.length() / 2); ground(span);
  $('facts').textContent = factsLine(cur) + '. ' + FORMATS[cur.file.format] + '.';
  $('width').value = (span * 100).toFixed(1);
  $('unitNote').textContent = cur.sure ? 'Its size comes from the file (glTF is in metres).' : 'This file does not say its units, so they were guessed as ' + ({ mm: 'millimetres', cm: 'centimetres', in: 'inches', m: 'metres' })[cur.unit] + '. If the width is wrong, type the real one.';
  st.facts = { size: cur.size, span, tris: cur.tris, format: cur.file.format, unit: cur.unit, sure: cur.sure, up: cur.up, quarter: cur.quarter };
}
function guess() { const s = unitBox(cur.up); cur.span = spanOf(s); const u = guessUnits(cur.file.format, cur.span); cur.unit = u.unit; cur.sure = u.sure; cur.scale = u.m; }

function say(t, bad) { $('msg').textContent = t || ''; $('msg').classList.toggle('bad', !!bad); }
function close() { $('editor').hidden = true; cur = null; if (raw) { upr.remove(raw); raw = null; } }
async function show(c, fresh) {
  view(); if (raw) upr.remove(raw);
  raw = await parse(c.file.format, c.file.bytes); upr.add(raw); cur = c; cur.tris = triangles(raw);
  if (fresh) guess(); else { const s = unitBox(cur.up); cur.span = spanOf(s); }
  place(); $('name').value = cur.name || ''; $('source').value = cur.source || ''; $('licence').value = cur.licence || '';
  $('editor').hidden = false; spin = true; if (!raf) raf = requestAnimationFrame(frame);
  $('editor').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

async function addFile(f) {
  if (!f) return; close(); st.problem = ''; const t0 = performance.now();
  if (!(f.size > 0) || f.size > MAX_BYTES) return problem(sniff(null, f.size).problem); /* (empty, or too big: not even read) */
  st.mode = 'loading'; say('Opening ' + f.name + '...');
  let bytes; try { bytes = await f.arrayBuffer(); } catch (e) { return problem('This file could not be read: ' + ((e && e.message) || e)); }
  const s = sniff(new Uint8Array(bytes), f.size); if (!s.ok) return problem(s.problem);
  const up = upAxis(s.format, [1, 1, 1]);
  try { await show({ name: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'My drone', file: { format: s.format, bytes, fileName: f.name }, up, quarter: 0, scale: 1 }, true); }
  catch (e) { return problem('This ' + FORMATS[s.format] + ' file could not be opened: ' + String((e && e.message) || e).replace(/\.$/, '') + '.'); }
  if (s.format === 'obj' || s.format === 'stl') { cur.up = upAxis(s.format, unitBox(1)); guess(); place(); } /* (no up in these files: the thinnest side is up) */
  st.ms = Math.round(performance.now() - t0); st.mode = 'ready'; say('Check the size and that the arrow points at the nose, then keep it.');
}
function problem(t) { st.mode = 'problem'; st.problem = t; say(t, true); close(); }

async function refresh() {
  const list = await listDrones().catch(() => []), ul = $('list'); ul.textContent = ''; st.count = list.length; $('none').hidden = list.length > 0;
  for (const d of list) {
    const li = document.createElement('li'), b = document.createElement('b'), sm = document.createElement('small'), sm2 = document.createElement('small'), row = document.createElement('div');
    b.textContent = d.name; sm.textContent = factsLine(d);
    // C8: where it came from and its licence, with a link to the source where there is one
    const src = d.source || 'Not given', isUrl = /^https?:\/\//i.test(src);
    sm2.append('From: '); if (isUrl) { const a = document.createElement('a'); a.href = src; a.target = '_blank'; a.rel = 'noopener'; a.textContent = src.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48); sm2.append(a); } else sm2.append(src);
    sm2.append('. Licence: ' + (d.licence || 'not given') + '.');
    row.className = 'row'; const look = document.createElement('button'), rm = document.createElement('button');
    look.textContent = 'Look and change'; look.onclick = async () => { try { await show(await getDrone(d.id), false); st.mode = 'ready'; say(''); } catch (e) { say('It could not be opened: ' + ((e && e.message) || e), true); } };
    rm.textContent = 'Remove'; rm.onclick = async () => { if (!confirm('Remove ' + d.name + ' from this device?')) return; await removeDrone(d.id); if (cur && cur.id === d.id) close(); refresh(); };
    row.append(look, rm); li.append(b, sm, sm2, row); ul.append(li);
  }
}

$('file').accept = ACCEPT;
$('add').onclick = () => $('file').click();
$('file').onchange = () => { const f = $('file').files[0]; $('file').value = ''; addFile(f); };
$('nose').onclick = () => { if (!cur) return; cur.quarter = (cur.quarter + 1) % 4; place(); };
$('upright').onclick = () => { if (!cur) return; cur.up = (cur.up + 1) % 3; guess(); place(); };
$('width').onchange = () => { if (!cur) return; const w = parseFloat($('width').value) / 100; if (!(w >= 0.01 && w <= 5)) { say('Type a width between 1 and 500 cm.', true); place(); return; } cur.scale = w / cur.span; cur.unit = 'typed'; cur.sure = true; place(); $('unitNote').textContent = 'Sized to the width you typed.'; say(''); };
$('cancel').onclick = () => { close(); st.mode = 'list'; say(''); };
$('save').onclick = async () => {
  if (!cur) return;
  const { span, unit, sure, ...keep } = cur; keep.name = $('name').value.trim() || 'My drone'; keep.source = $('source').value.trim(); keep.licence = $('licence').value.trim();
  try { await saveDrone(keep); } catch (e) { say('It could not be kept: ' + ((e && e.message) || e), true); return; }
  close(); st.mode = 'saved'; say(keep.name + ' is kept on this device.'); await refresh();
};
refresh();
