// Scan a rock (iPhone app only): each finished LiDAR scan is kept on the phone as a true-size 3D file, with where and
// when it was made and a note, to look at again later. The files are glTF binary (.glb), which Blender, Windows' 3D
// Viewer and most 3D tools open, in metres, y up, -z toward true north (ARKit's own world), set on the ground at 0.
// Beside each is a small .json with the same name: the time, the GPS position, the size and the note. They live in the
// app's own folder, which the Files app shows (On My iPhone, GEO-VR, Scans); nothing is sent anywhere. The native part
// is ScanFilesPlugin in app/ios/App/App/CapacitorView.swift.
import { inApp } from './barometer.js';
import { stdHeader, geoPose } from './mesh-std.js'; /* (0.11.3: every .glb follows the GEO-VR mesh standard, docs/MESHES.md) */
const cap = typeof window !== 'undefined' ? window.Capacitor : null;
const call = (m, o) => cap.nativePromise('ScanFiles', m, o || {});

// ---------- the pieces of the scan in progress, in ARKit's own world ----------
const raw = new Map();
export function rawClear() { raw.clear(); }
export const rawPieces = () => raw.entries(); /* (in the same order as rawMesh joins them: 0.10.6, scan and compare) */
export function rawKeep(pieces, removed) { for (const id of removed || []) raw.delete(id); for (const p of pieces) raw.set(p.id, { pos: p.pos.slice(), col: p.col.slice(), idx: p.idx.slice(), dif: p.dif ? p.dif.slice() : null }); } /* (dif: each point's height above the map, step 5) */

// all pieces as one mesh, moved so the scan's middle is at x = z = 0 and its lowest point at y = 0
export function rawMesh() {
  let n = 0, t = 0; for (const p of raw.values()) { n += p.pos.length / 3; t += p.idx.length; }
  if (!n) return null;
  const pos = new Float32Array(n * 3), col = new Uint8Array(n * 4), idx = new Uint32Array(t), hasDif = [...raw.values()].some((p) => p.dif), dif = hasDif ? new Float32Array(n).fill(NaN) : null; let vo = 0, io = 0;
  for (const p of raw.values()) { pos.set(p.pos, vo * 3); col.set(p.col, vo * 4); if (dif && p.dif) dif.set(p.dif, vo); for (let i = 0; i < p.idx.length; i++) idx[io + i] = p.idx[i] + vo; vo += p.pos.length / 3; io += p.idx.length; }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
  for (let i = 0; i < n; i++) { pos[i * 3] -= cx; pos[i * 3 + 1] -= lo[1]; pos[i * 3 + 2] -= cz; }
  for (let i = 0; i < n; i++) if (!col[i * 4 + 3]) { col[i * 4] = 110; col[i * 4 + 1] = 112; col[i * 4 + 2] = 118; col[i * 4 + 3] = 255; } /* (parts no camera picture saw: grey) */
  return { pos, col, idx, dif, centre: [cx, lo[1], cz], size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

// ---------- (step 4) smaller files: meshoptimizer ----------
// ARKit's mesh has many points where a surface is flat and a seam of doubled points between its pieces. The scan is
// welded along those seams and simplified by meshoptimizer (Arseny Kapoulkine's library, its own small wasm build,
// pinned) to within 5 mm of the scan's shape, keeping the colours. If the library cannot load (no signal), the whole
// mesh is kept.
export const MESHOPT = 'https://cdn.jsdelivr.net/npm/meshoptimizer@1.3.0/meshopt_simplifier.js';
export async function decimate(m, errM = 0.005) {
  const { MeshoptSimplifier: S } = await import(MESHOPT); await S.ready;
  const n = m.pos.length / 3, remap = S.generatePositionRemap(m.pos, 3), welded = m.idx.map((v) => remap[v]);
  const attr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { attr[i * 3] = m.col[i * 4] / 255; attr[i * 3 + 1] = m.col[i * 4 + 1] / 255; attr[i * 3 + 2] = m.col[i * 4 + 2] / 255; }
  const [idx, err] = S.simplifyWithAttributes(welded, m.pos, 3, attr, 3, [0.02, 0.02, 0.02], null, 0, errM, ['ErrorAbsolute']);
  const [rm, k] = S.compactMesh(idx); const pos = new Float32Array(k * 3), col = new Uint8Array(k * 4), dif = m.dif ? new Float32Array(k) : null;
  for (let i = 0; i < n; i++) { const j = rm[i]; if (j === 0xffffffff || j >= k) continue; pos[j * 3] = m.pos[i * 3]; pos[j * 3 + 1] = m.pos[i * 3 + 1]; pos[j * 3 + 2] = m.pos[i * 3 + 2]; col.set(m.col.subarray(i * 4, i * 4 + 4), j * 4); if (dif) dif[j] = m.dif[i]; }
  return { pos, col, idx, dif, centre: m.centre, size: m.size, err, before: { points: n, triangles: m.idx.length / 3 } };
}

// ---------- glTF binary ----------
// (0.11.3) a .glb never holds the place, whatever a caller passes: the GPS position stays in the .json beside it
const noPlace = (x) => { const { gps, geopose, ...keep } = x || {}; return keep; };
export function toGlb(m, extras) {
  const n = m.pos.length / 3, pad = (x) => (x + 3) & ~3;
  const pb = m.pos.byteLength, cb = m.col.byteLength, ib = m.idx.byteLength, db = m.dif ? m.dif.byteLength : 0, bin = new Uint8Array(pad(pb) + pad(cb) + pad(ib) + pad(db));
  bin.set(new Uint8Array(m.pos.buffer, m.pos.byteOffset, pb), 0); bin.set(new Uint8Array(m.col.buffer, m.col.byteOffset, cb), pad(pb)); bin.set(new Uint8Array(m.idx.buffer, m.idx.byteOffset, ib), pad(pb) + pad(cb)); if (db) bin.set(new Uint8Array(m.dif.buffer, m.dif.byteOffset, db), pad(pb) + pad(cb) + pad(ib));
  const lo = [0, 1, 2].map((k) => { let v = Infinity; for (let i = 0; i < n; i++) v = Math.min(v, m.pos[i * 3 + k]); return v; }), hi = [0, 1, 2].map((k) => { let v = -Infinity; for (let i = 0; i < n; i++) v = Math.max(v, m.pos[i * 3 + k]); return v; });
  const json = { asset: { version: '2.0', generator: 'GEO-VR', extras: { ...noPlace(extras), geovr: stdHeader((extras && extras.kind) || 'scan', extras && extras.time) } }, extensionsUsed: ['KHR_materials_unlit'], scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'scan' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true, extensions: { KHR_materials_unlit: {} } }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pb, target: 34962 }, { buffer: 0, byteOffset: pad(pb), byteLength: cb, target: 34962 }, { buffer: 0, byteOffset: pad(pb) + pad(cb), byteLength: ib, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5121, normalized: true, count: n, type: 'VEC4' }, { bufferView: 2, componentType: 5125, count: m.idx.length, type: 'SCALAR' }] };
  if (db) { /* (step 5) each point's height above the map, in metres, as a custom attribute (glTF allows ones starting "_"; other tools skip it) */
    json.bufferViews.push({ buffer: 0, byteOffset: pad(pb) + pad(cb) + pad(ib), byteLength: db, target: 34962 }); json.accessors.push({ bufferView: 3, componentType: 5126, count: n, type: 'SCALAR' }); json.meshes[0].primitives[0].attributes._MAPDIFF = 3; }
  let jb = new TextEncoder().encode(JSON.stringify(json)); const jl = pad(jb.length), out = new Uint8Array(12 + 8 + jl + 8 + bin.byteLength), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.byteLength, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); out.fill(0x20, 20, 20 + jl); out.set(jb, 20);
  dv.setUint32(20 + jl, bin.byteLength, true); dv.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl);
  return out;
}
// reads back a file this page wrote: { pos, col, idx, extras }
export function fromGlb(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Not a glTF binary file.');
  const jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl))), bin = u8.subarray(28 + jl), pr = json.meshes[0].primitives[0];
  const view = (a, T) => { const ac = json.accessors[a], bv = json.bufferViews[ac.bufferView], size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[ac.type];
    return new T(bin.slice(bv.byteOffset + (ac.byteOffset || 0), bv.byteOffset + (ac.byteOffset || 0) + ac.count * size * T.BYTES_PER_ELEMENT).buffer); };
  const pos = view(pr.attributes.POSITION, Float32Array), n = pos.length / 3;
  let col = pr.attributes.COLOR_0 != null ? view(pr.attributes.COLOR_0, Uint8Array) : null;
  if (!col) { col = new Uint8Array(n * 4); for (let i = 0; i < n; i++) col.set([150, 148, 145, 255], i * 4); } /* (a photo scan has a picture instead of colours: grey where only colours are drawn) */
  const im = json.images && json.images[0], bv = im && json.bufferViews[im.bufferView];
  return { pos, col, idx: view(pr.indices, Uint32Array), dif: pr.attributes._MAPDIFF != null ? view(pr.attributes._MAPDIFF, Float32Array) : null, extras: json.asset.extras || {},
    uv: pr.attributes.TEXCOORD_0 != null ? view(pr.attributes.TEXCOORD_0, Float32Array) : null, image: bv ? { bytes: bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), type: im.mimeType || 'image/jpeg' } : null };
}

// ---------- on the phone ----------
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const stamp = (d) => d.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
export const scansHere = () => inApp;
// what is kept beside a scan: its name (from the time), the GPS position, its size and a note
export function scanInfo(m, geo, note) {
  const now = new Date(), g = geo;
  return { name: 'scan-' + stamp(now), time: now.toISOString(), points: m.pos.length / 3, triangles: m.idx.length / 3, ...(m.before ? { simplified: { from: m.before, toWithinMm: 5 } } : {}), size: m.size.map((v) => Math.round(v * 100) / 100), units: 'metres; y up; -z toward true north',
    gps: g ? { lat: g.lat, lon: g.lon, acc: g.acc, alt: g.alt, altAcc: g.altAcc } : null, geopose: geoPose(g), note: note || '' }; /* (geopose: the same place as an OGC GeoPose, for other tools; on the phone only) */
}
// saves a finished scan (made into a .glb by src/scan-worker.js) and its .json
export async function saveScan(info, glb) {
  await call('save', { name: info.name + '.glb', data: b64(glb) });
  await call('save', { name: info.name + '.json', data: b64(new TextEncoder().encode(JSON.stringify(info, null, 1))) });
  return info;
}
// the saved scans, newest first, each with its .json read
export async function listScans() {
  const r = await call('list'); const out = [];
  for (const f of r.files || []) { if (!/\.glb$/.test(f.name)) continue; const base = f.name.slice(0, -4); let info = { name: base };
    try { info = JSON.parse(new TextDecoder().decode(unb64((await call('read', { name: base + '.json' })).data))); } catch (e) {}
    out.push({ ...info, name: base, bytes: f.bytes, time: info.time || new Date(f.time).toISOString() }); }
  return out;
}
// (a photo scan, Apple's Object Capture) the app writes the .glb and .usdz itself; the page adds the .json beside them
export async function saveInfo(info) { await call('save', { name: info.name + '.json', data: b64(new TextEncoder().encode(JSON.stringify(info, null, 1))) }); return info; }
export async function readScan(name) { return unb64((await call('read', { name: name + '.glb' })).data); } /* (the file's bytes: src/scan-worker.js reads them) */
export async function setNote(info, note) { const i = { ...info, note }; delete i.bytes; await call('save', { name: info.name + '.json', data: b64(new TextEncoder().encode(JSON.stringify(i, null, 1))) }); }
// (LiDAR step 2) a strike and dip measured on the scan, added to its .json under "measures"
export async function addMeasure(name, measure) {
  let info = { name }; try { info = JSON.parse(new TextDecoder().decode(unb64((await call('read', { name: name + '.json' })).data))); } catch (e) {}
  info.measures = (info.measures || []).concat([measure]); await call('save', { name: name + '.json', data: b64(new TextEncoder().encode(JSON.stringify(info, null, 1))) }); return info;
}
export async function removeScan(name) { await call('remove', { name: name + '.glb' }); await call('remove', { name: name + '.json' }).catch(() => {}); }
export async function shareScan(name) { return call('share', { name: name + '.glb' }); }
