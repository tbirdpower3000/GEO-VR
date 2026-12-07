// Scan a rock's own thread (rock.html): the LiDAR's distances and the camera's pictures merged into the rock's shape
// (src/rock-fuse.js), off the page's thread, so the camera picture and the buttons never wait for it. It sends the shape
// so far about every 1.5 s, and at the end the finished rock as a .glb file for the page to save (src/scans.js).
import { aim, makeFusion, integrate, surface, measure } from './rock-fuse.js';
import { toGlb, scanInfo, decimate } from './scans.js';
let F = null, lastShow = 0, busyShow = false, fake = null, dists = []; /* (dists: how far the rock was in each scanned frame) */
const unb64 = (s, T) => { const b = atob(s || ''), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
// the app's depth answer as it came (text), or a made-up one already in numbers
const depthOf = (r) => (r.d instanceof Float32Array ? r : { ...r, d: unb64(r.d, Float32Array) });
// the camera's upright JPEG (text) made into pixels
async function pixels(jpeg) {
  if (!jpeg) return null; if (jpeg.px) return jpeg;
  const bm = await createImageBitmap(new Blob([unb64(jpeg, Uint8Array)], { type: 'image/jpeg' })), c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d');
  g.drawImage(bm, 0, 0); const px = g.getImageData(0, 0, bm.width, bm.height).data; bm.close(); return { px, pw: c.width, ph: c.height };
}
// how far the middle of the picture is (the median of a small square there), for the page's distance hint
function middle(f) { const a = []; for (let v = (f.h >> 1) - 3; v <= (f.h >> 1) + 3; v++) for (let u = (f.w >> 1) - 3; u <= (f.w >> 1) + 3; u++) { const z = f.d[v * f.w + u]; if (z > 0.05 && z < 4) a.push(z); } a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; }
function show(final) {
  if (!F || busyShow) return; busyShow = true; const t0 = performance.now();
  const m = surface(F, { keep: true }), q = measure(m);
  self.postMessage({ shape: { pos: m.pos, col: m.col, idx: m.idx, centre: [F.aimed.at[0], m.table, F.aimed.at[2]], ms: performance.now() - t0, seen: q.seen, size: q.size, frames: F.frames, final: !!final } }, [m.pos.buffer, m.col.buffer, m.idx.buffer]);
  busyShow = false; lastShow = performance.now();
}
// the finished rock: centred, standing on y = 0, simplified to within 1 mm, as a .glb with its facts
async function finish(geo, note) {
  if (!F) { self.postMessage({ file: null, why: 'no scan was started' }); return; }
  const m = surface(F, { keep: true }), q = measure(m);
  if (!m.idx.length) { self.postMessage({ file: null, why: 'nothing was seen in the box: point at the rock and walk round it' }); return; }
  const cx = (q.lo[0] + q.hi[0]) / 2, cz = (q.lo[2] + q.hi[2]) / 2, y0 = q.lo[1];
  for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= cx; m.pos[i + 1] -= y0; m.pos[i + 2] -= cz; }
  for (let i = 0; i < m.col.length; i += 4) if (!m.col[i + 3]) { m.col[i] = 118; m.col[i + 1] = 116; m.col[i + 2] = 112; m.col[i + 3] = 255; } /* (the parts no picture saw: grey) */
  let mesh = { pos: m.pos, col: m.col, idx: m.idx, size: q.size, centre: [cx, y0, cz] };
  const errM = F.size === 'large' ? 0.001 : 0.0004; /* (only a big scan is simplified, and only within 0.4 mm (1 mm for a bigger rock): a rock's small bumps and its colours are the point) */
  if (m.pos.length / 3 > 40000) try { mesh = await decimate(mesh, errM); } catch (e) { mesh.why = 'not simplified: ' + ((e && e.message) || e); }
  const info = scanInfo(mesh, geo, note); info.name = info.name.replace(/^scan-/, 'rock-'); info.kind = 'rock';
  info.size = q.size.map((v) => Math.round(v * 1000) / 1000); info.units = 'metres; y up; -z toward true north; the table is at y = 0';
  info.volumeCm3 = Math.round(q.volume * 1e6); info.seenShare = Math.round(q.seen * 100) / 100; if (!geo) info.place = 'indoors (no GPS position)';
  info.howMade = { frames: F.frames, cubeMm: F.vs * 1000, box: F.size, depthPointsUsed: F.used, edgePointsLeftOut: F.edgeDrop, middleDistanceCm: dists.length ? Math.round(dists.slice().sort((a, b) => a - b)[dists.length >> 1] * 100) : null };
  if (info.simplified) info.simplified.toWithinMm = errM * 1000; if (mesh.why) info.simplified = mesh.why;
  const { gps, ...shared } = info, glb = toGlb(mesh, shared);
  self.postMessage({ file: { info, glb } }, [glb.buffer]);
}
self.onmessage = async (e) => { const m = e.data;
  try {
    if (m.fake) { fake = fake || await import('./rock-fake.js'); const t = m.fake.t; self.postMessage({ fakeFrame: { depth: fake.fakeDepth(t), photo: fake.fakePhoto(t) } }); return; }
    if (m.start) { const f = depthOf(m.start.depth), a = aim(f);
      if (!a) { self.postMessage({ started: null, why: 'No distance in the middle of the picture: point at the rock from 20 to 40 cm away.' }); return; }
      F = makeFusion(a, m.start.size); lastShow = 0; dists = []; self.postMessage({ started: { at: a.at, table: a.table, dist: a.dist, cubeMm: F.vs * 1000 } }); return; }
    if (m.frame) { const f = depthOf(m.frame.depth), dist = middle(f); let used = 0;
      if (F && m.frame.scan) { if (dist) dists.push(dist); const pic = await pixels(m.frame.photo); used = integrate(F, f, pic); }
      self.postMessage({ framed: { dist, used, frames: F ? F.frames : 0 } });
      if (F && m.frame.scan && performance.now() - lastShow > 1500) show(false); return; }
    if (m.finish) { await finish(m.finish.geo, m.finish.note); return; }
    if (m.stop) { F = null; return; }
  } catch (er) { self.postMessage({ error: (er && er.message) || String(er) }); }
};
