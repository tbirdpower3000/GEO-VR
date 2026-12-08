// The LiDAR scan's pieces, unpacked and made ready to draw in a thread of their own (the app only), so neither the page
// (which passes ARKit's head turns on) nor the view's thread does that work. The page hands over each read from ARKit
// as it came (text); this turns the points to the view's frame, works out which way each triangle faces and each
// point's colour, and sends the pieces straight to the view through a channel of its own. It also keeps the pieces in
// ARKit's own world, and when the scan ends makes them into a .glb file for the page to save (src/scans.js).
import { rawClear, rawKeep, rawMesh, rawPieces, toGlb, fromGlb, scanInfo, decimate } from './scans.js';
import { mapDiff, diffColours, median, bumps } from './vsmap.js';
import { compareScan, changeColours, lookupFlight } from './compare.js';
import { readTiff } from './tiff.js';
let toDraw = null; const live = new Map();
// (step 5) the map round where the scan began (from the view's thread; null when the scan did not start standing on it)
let mapRef = null, sample = [], med = 0, lastYaw = 0;
// (0.10.6, scan and compare) the USGS lidar heights round where the scan began, and when that lidar was flown. Fetched
// as the scan begins, so they are in by the time it ends. lidar: { ref, why } once settled; lidarP while coming.
let lidar = null, lidarP = null;
async function lidarFetch(L, ref) {
  const out = { ref: null, flight: null, why: '' };
  try {
    const fP = lookupFlight(L.lat, L.lon), r = await fetch(L.url, { signal: AbortSignal.timeout(20000) });
    out.flight = await Promise.race([fP, new Promise((ok) => setTimeout(() => ok(null), 3000))]); /* (the flight year never holds the comparison up for long) */
    if (!r.ok) throw new Error('the USGS lidar map answered ' + r.status);
    const t = await readTiff(await r.arrayBuffer()), G = t.w; if (t.h !== G || G < 8) throw new Error('the USGS lidar map came at the wrong size');
    const grid = new Float32Array(G * G), cell = L.span / G; let bad = 0; /* (each height is the middle of its pixel; the square asked for is L.span across) */
    for (let k = 0; k < grid.length; k++) { const h = t.data[k]; if (!(h >= -1000 && h <= 9000) || (t.nodata !== null && h === t.nodata)) { grid[k] = NaN; bad++; } else grid[k] = h - L.base; }
    if (bad > grid.length * 0.2) throw new Error('no USGS lidar map here');
    out.ref = { ...ref, grid, G, cell, gx0: L.bx0 + cell / 2, gz0: L.bz0 + cell / 2 };
  } catch (e) { out.why = e && e.name === 'TimeoutError' ? 'the USGS lidar map did not come in 20 s' : (e && e.message) || String(e); }
  return out;
}
const unb64 = (s, T) => { const b = atob(s || ''), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; } /* (the camera's colours are sRGB; the view's sums are in linear light) */

// the points turned by -yaw about the upright (the straight ahead set at Start), with colours; unseen points dim
// blue-grey, shaded by which way they face
function forView(id, pos, col, idx, yaw) {
  const n = pos.length / 3, c = Math.cos(-yaw), s = Math.sin(-yaw), out = new Float32Array(n * 3), nr = new Float32Array(n * 3), rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const x = pos[i * 3], z = pos[i * 3 + 2]; out[i * 3] = c * x + s * z; out[i * 3 + 1] = pos[i * 3 + 1]; out[i * 3 + 2] = -s * x + c * z; }
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    const ux = out[b] - out[a], uy = out[b + 1] - out[a + 1], uz = out[b + 2] - out[a + 2], vx = out[d] - out[a], vy = out[d + 1] - out[a + 1], vz = out[d + 2] - out[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; for (const k of [a, b, d]) { nr[k] += fx; nr[k + 1] += fy; nr[k + 2] += fz; } }
  for (let i = 0; i < n; i++) { const l = Math.hypot(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]) || 1;
    if (col[i * 4 + 3]) { rgb[i * 3] = LIN[col[i * 4]]; rgb[i * 3 + 1] = LIN[col[i * 4 + 1]]; rgb[i * 3 + 2] = LIN[col[i * 4 + 2]]; }
    else { const sh = 0.05 + (0.12 * Math.abs(nr[i * 3 + 1]) + 0.05 * Math.abs(nr[i * 3])) / l; rgb[i * 3] = sh; rgb[i * 3 + 1] = sh * 1.1; rgb[i * 3 + 2] = sh * 1.3; } }
  return { id, pos: out, col: rgb, idx: idx.slice() };
}
const send = (msg, ps) => { if (toDraw) toDraw.postMessage(msg, ps.flatMap((p) => [p.pos.buffer, p.col.buffer, p.idx.buffer].concat(p.col2 ? [p.col2.buffer] : [], p.col3 ? [p.col3.buffer] : []))); };
const sent = { blobs: 0, blobBytes: 0, blobMs: [], textBytes: 0 }; /* (how the pieces came: as bytes or as text) */
function stats() { const s = { pieces: live.size, points: 0, tris: 0, coloured: 0, ...sent, blobMs: sent.blobMs.slice(-50) }; for (const v of live.values()) { s.points += v.n; s.tris += v.t; s.coloured += v.c; } self.postMessage({ stats: s }); }

// the finished scan, simplified (step 4) and made into a .glb for the page to save
async function finish(geo) {
  let mesh = rawMesh(); if (!mesh) { self.postMessage({ file: null }); return; }
  let vs = null;
  // (0.10.6) scan and compare: lined up on the USGS lidar map, each point's change (src/compare.js); kept in place of the
  // height above the coarse map, so the saved file holds the change
  let cmp = null;
  if (lidarP && !lidar) await Promise.race([lidarP, new Promise((ok) => setTimeout(ok, 8000))]);
  if (lidar && lidar.ref) { try {
      const c = Math.cos(-lastYaw), s = Math.sin(-lastYaw), n = mesh.pos.length / 3, vp = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const x = mesh.pos[i * 3] + mesh.centre[0], y = mesh.pos[i * 3 + 1] + mesh.centre[1], z = mesh.pos[i * 3 + 2] + mesh.centre[2]; vp[i * 3] = c * x + s * z; vp[i * 3 + 1] = y; vp[i * 3 + 2] = -s * x + c * z; }
      cmp = compareScan(vp, mesh.col, lidar.ref, lidar.flight);
      if (cmp.ok) { const cols = changeColours(cmp.res, mesh.col, cmp.summary.lod), pieces = []; let o = 0;
        for (const [id, p] of rawPieces()) { const k = p.pos.length / 3; pieces.push({ id, col: cols.slice(o * 3, (o + k) * 3) }); o += k; }
        if (toDraw) toDraw.postMessage({ compare: { summary: cmp.summary, pieces } }, pieces.map((p) => p.col.buffer));
        mesh.dif = cmp.res; }
      else if (toDraw) toDraw.postMessage({ compare: { summary: cmp } });
    } catch (e) { cmp = { ok: false, why: 'the comparison failed: ' + ((e && e.message) || e) }; if (toDraw) toDraw.postMessage({ compare: { summary: cmp } }); } }
  else if (toDraw) toDraw.postMessage({ compare: { summary: { ok: false, why: (lidar && lidar.why) || 'the USGS lidar map was still coming' } } });
  if (mesh.dif) { const m0 = cmp && cmp.ok ? 0 : median(mesh.dif); for (let i = 0; i < mesh.dif.length; i++) mesh.dif[i] -= m0; /* (kept as heights above the scan's own ground on the map; after a comparison, already above the lidar ground) */
    const b = bumps(mesh.pos, mesh.col, mesh.dif, 0), c = Math.cos(-lastYaw), s = Math.sin(-lastYaw);
    vs = cmp && cmp.ok ? { against: 'the USGS lidar map, lined up (scan and compare)', bumps: b, note: 'rock? and plant? are guesses from shape and colour' } : { groundOffMap: Math.round(m0 * 100) / 100, bumps: b, note: 'rock? and plant? are guesses from shape and colour' };
    if (toDraw) toDraw.postMessage({ features: b.map((f) => { const x = f.at[0] + mesh.centre[0], y = f.at[1] + mesh.centre[1], z = f.at[2] + mesh.centre[2]; return { ...f, at: [c * x + s * z, y, -s * x + c * z] }; }) }); }
  try { mesh = await decimate(mesh); } catch (e) { mesh.why = 'not simplified: ' + ((e && e.message) || e); }
  const info = scanInfo(mesh, geo); if (mesh.why) info.simplified = mesh.why; if (vs) info.vsMap = vs; info.compare = cmp && cmp.ok ? cmp.summary : { ok: false, why: (cmp && cmp.why) || (lidar && lidar.why) || 'not compared' }; /* (counts only: no place) */
  const { gps, ...shared } = info; const glb = toGlb(mesh, shared); /* (the .glb is what Share sends: the GPS position stays in the .json beside it, on the phone) */
  self.postMessage({ file: { info, glb } }, [glb.buffer]);
}
// (LiDAR step 3) the LiDAR's distances (ARKit's depth map, 256 by 192) made into points round you, as offsets from the
// camera in the view's frame, for the view's ground snap: every 4th pixel, 0.3 to 5 m off, and only those at least
// 40 cm below the eye (the ground, not a wall or a tree beside you)
export function depthPoints(r, yaw) {
  const d = unb64(r.d, Float32Array), w = r.w, h = r.h, T = r.transform, sx = r.imageW / w, sy = r.imageH / h, c = Math.cos(-yaw), s = Math.sin(-yaw), out = [];
  for (let v = 0; v < h; v += 4) for (let u = 0; u < w; u += 4) { const z = d[v * w + u]; if (!(z > 0.3 && z < 5)) continue;
    const xc = ((u + 0.5) * sx - r.cx) / r.fx * z, yc = -((v + 0.5) * sy - r.cy) / r.fy * z, zc = -z; /* (the camera's own frame: x right, y up, looking down -z) */
    const wx = T[0] * xc + T[4] * yc + T[8] * zc, wy = T[1] * xc + T[5] * yc + T[9] * zc, wz = T[2] * xc + T[6] * yc + T[10] * zc; /* (turned to ARKit's world, from the camera) */
    if (wy > -0.4) continue; out.push(c * wx + s * wz, wy, -s * wx + c * wz); }
  return new Float32Array(out);
}
// (step 3) the ground fit itself, asked for by the view's thread (it sends the points and the map's heights round you)
let snapW = null; const snapReady = fetch(new URL('../wasm/ground_snap.wasm', import.meta.url)).then((r) => r.arrayBuffer()).then((b) => WebAssembly.instantiate(b, {})).then(({ instance }) => { snapW = instance.exports; }, () => {});
async function groundFit(f) {
  await snapReady; if (!snapW) { toDraw.postMessage({ groundDone: { error: 'the fitting part did not load' } }); return; } const t0 = performance.now();
  const pp = snapW.pts_ptr(f.n); new Float32Array(snapW.memory.buffer, pp, f.n * 3).set(f.pts.subarray(0, f.n * 3)); /* (the room first: making it can grow the memory, which replaces its buffer) */
  const gp = snapW.grid_ptr(f.G); new Float32Array(snapW.memory.buffer, gp, f.G * f.G).set(f.grid);
  const r = snapW.snap(f.n, f.G, f.cell, f.gx0, f.gz0, f.ex, f.ey, f.ez, f.sig), o = Array.from(new Float64Array(snapW.memory.buffer, snapW.out_ptr(), 6));
  toDraw.postMessage({ groundDone: { r, o, ms: performance.now() - t0 } });
}
self.onmessage = (e) => { const m = e.data;
  try {
    if (m.port) { toDraw = m.port; toDraw.onmessage = (ev) => { if (ev.data.mapRef !== undefined) { mapRef = ev.data.mapRef; sample = []; med = 0; lidar = null; lidarP = null;
      if (mapRef && mapRef.lidar) { const L = mapRef.lidar; delete mapRef.lidar; lidarP = lidarFetch(L, mapRef).then((v) => { lidar = v; return v; }); }
      else lidar = { ref: null, flight: null, why: mapRef ? 'the USGS lidar map was not asked for (no signal, or switched off)' : 'the scan did not begin standing on the map (Where I am, at full size)' }; } if (ev.data.groundFit) groundFit(ev.data.groundFit).catch((er) => toDraw.postMessage({ groundDone: { error: (er && er.message) || String(er) } })); }; }
    if (m.start) { rawClear(); live.clear(); Object.assign(sent, { blobs: 0, blobBytes: 0, blobMs: [], textBytes: 0 }); stats(); if (m.probe) probe(m.probe); else self.postMessage({ route: 'text', why: 'this app sends text only (app 3 or older)' }); }
    if (m.read) { const r = m.read; reads = reads.then(() => onRead(r)).catch((er) => self.postMessage({ error: (er && er.message) || String(er) })).then(() => self.postMessage({ readDone: true })); }
    if (m.ground) { const p = depthPoints(m.ground, m.ground.yaw || 0); if (toDraw) toDraw.postMessage({ groundPts: p }, [p.buffer]); }
    if (m.model) { const g = fromGlb(m.model.glb), v = forView('saved', g.pos, g.col, g.idx, 0); let features = null; let compare = null; if (g.dif) { v.col2 = diffColours(g.dif, 0); features = bumps(g.pos, g.col, g.dif, 0);
      const cs = g.extras && g.extras.compare; if (cs && cs.ok) { v.col3 = changeColours(g.dif, g.col, cs.lod); compare = cs; } } /* (0.10.6: a scan compared with the USGS lidar map keeps its change) */
      send({ scanPieces: [v], model: m.model.name, north: 0, features, compare: compare || (g.extras && g.extras.compare) || null }, [v]); }
  } catch (er) { self.postMessage({ error: (er && er.message) || String(er) }); }
};
// (app 4) the pieces as bytes. At a scan's start the app's test address is fetched: if it answers, the page asks for
// bytes; if not (iOS may not let a page from the site fetch the app's own geoscan:// address), it keeps to text.
async function probe(url) {
  try { const r = await fetch(url, { cache: 'no-store' }), t = r.ok ? await r.text() : ''; self.postMessage(t === 'GEOSCAN1' ? { route: 'binary' } : { route: 'text', why: 'the test fetch answered ' + (r.ok ? 'wrongly' : r.status) }); }
  catch (e) { self.postMessage({ route: 'text', why: 'the test fetch failed: ' + ((e && e.message) || e) }); }
}
// reads are handled one after another (a block's fetch can take a moment, and a later read must not pass it)
let reads = Promise.resolve();
async function onRead(r) {
  let ps = [];
  if (r.blob) { const t0 = performance.now(); let buf = null;
    try { const res = await fetch(r.blob, { cache: 'no-store' }); if (!res.ok) throw new Error('answered ' + res.status); buf = await res.arrayBuffer(); }
    catch (e) { self.postMessage({ again: (r.pieces || []).map((p) => p.id), why: 'a block did not come: ' + ((e && e.message) || e) }); }
    if (buf) { sent.blobs++; sent.blobBytes += buf.byteLength; sent.blobMs.push(performance.now() - t0);
      ps = (r.pieces || []).map((p) => { const a = p.at, b = a + p.n * 12, c = b + p.n * 4; /* (copies, so a piece kept for the file does not hold the whole block) */
        return { id: p.id, pos: new Float32Array(buf.slice(a, b)), col: new Uint8Array(buf.slice(b, c)), idx: new Uint32Array(buf.slice(c, c + p.t * 12)) }; }); } }
  else { ps = (r.pieces || []).map((p) => { sent.textBytes += (p.v || '').length + (p.c || '').length + (p.i || '').length; return { id: p.id, pos: unb64(p.v, Float32Array), col: unb64(p.c, Uint8Array), idx: unb64(p.i, Uint32Array) }; }); }
  {
      for (const id of r.removed || []) live.delete(id); lastYaw = r.yaw || 0;
      for (const p of ps) { let c = 0; for (let i = 3; i < p.col.length; i += 4) if (p.col[i]) c++; live.set(p.id, { n: p.pos.length / 3, t: p.idx.length / 3, c }); }
      const views = ps.map((p) => forView(p.id, p.pos, p.col, p.idx, r.yaw || 0));
      if (mapRef) { /* (step 5) each point's height above the map, and colours by it; the scan's own ground on the map (a middle value over a sample) is taken off */
        for (let k = 0; k < ps.length; k++) { const d = mapDiff(views[k].pos, mapRef); ps[k].dif = d; for (let i = 0; i < d.length; i += Math.max(1, d.length >> 9)) { if (sample.length < 6000) sample.push(d[i]); else sample[(Math.random() * 6000) | 0] = d[i]; } }
        med = median(sample); for (let k = 0; k < ps.length; k++) views[k].col2 = diffColours(ps[k].dif, med); }
      rawKeep(ps, r.removed);
      send({ scanPieces: views, removed: r.removed || [], done: !!r.done, north: -(r.yaw || 0) }, views); stats();
      if (r.done) await finish(r.geo); }
}
