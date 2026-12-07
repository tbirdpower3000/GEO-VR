// The LiDAR scan's pieces, unpacked and made ready to draw in a thread of their own (the app only), so neither the page
// (which passes ARKit's head turns on) nor the view's thread does that work. The page hands over each read from ARKit
// as it came (text); this turns the points to the view's frame, works out which way each triangle faces and each
// point's colour, and sends the pieces straight to the view through a channel of its own. It also keeps the pieces in
// ARKit's own world, and when the scan ends makes them into a .glb file for the page to save (src/scans.js).
import { rawClear, rawKeep, rawMesh, toGlb, fromGlb, scanInfo, decimate } from './scans.js';
let toDraw = null; const live = new Map();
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
const send = (msg, ps) => { if (toDraw) toDraw.postMessage(msg, ps.flatMap((p) => [p.pos.buffer, p.col.buffer, p.idx.buffer])); };
function stats() { const s = { pieces: live.size, points: 0, tris: 0, coloured: 0 }; for (const v of live.values()) { s.points += v.n; s.tris += v.t; s.coloured += v.c; } self.postMessage({ stats: s }); }

// the finished scan, simplified (step 4) and made into a .glb for the page to save
async function finish(geo) {
  let mesh = rawMesh(); if (!mesh) { self.postMessage({ file: null }); return; }
  try { mesh = await decimate(mesh); } catch (e) { mesh.why = 'not simplified: ' + ((e && e.message) || e); }
  const info = scanInfo(mesh, geo); if (mesh.why) info.simplified = mesh.why; const glb = toGlb(mesh, info);
  self.postMessage({ file: { info, glb } }, [glb.buffer]);
}
self.onmessage = (e) => { const m = e.data;
  try {
    if (m.port) toDraw = m.port;
    if (m.start) { rawClear(); live.clear(); stats(); }
    if (m.read) { const r = m.read;
      const ps = (r.pieces || []).map((p) => ({ id: p.id, pos: unb64(p.v, Float32Array), col: unb64(p.c, Uint8Array), idx: unb64(p.i, Uint32Array) }));
      rawKeep(ps, r.removed); for (const id of r.removed || []) live.delete(id);
      for (const p of ps) { let c = 0; for (let i = 3; i < p.col.length; i += 4) if (p.col[i]) c++; live.set(p.id, { n: p.pos.length / 3, t: p.idx.length / 3, c }); }
      const views = ps.map((p) => forView(p.id, p.pos, p.col, p.idx, r.yaw || 0));
      send({ scanPieces: views, removed: r.removed || [], done: !!r.done, north: -(r.yaw || 0) }, views); stats();
      if (r.done) finish(r.geo); }
    if (m.model) { const g = fromGlb(m.model.glb), v = forView('saved', g.pos, g.col, g.idx, 0); send({ scanPieces: [v], model: m.model.name, north: 0 }, [v]); }
  } catch (er) { self.postMessage({ error: (er && er.message) || String(er) }); }
};
