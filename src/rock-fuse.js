// Scan a rock (indoors, the iPhone app): the LiDAR's distances, taken a few times a second as you walk round a rock on a
// table, are merged into one solid shape, the way most 3D scanners do it (a "truncated signed distance" grid, after
// Curless and Levoy, 1996). The space round the rock is cut into small cubes (2.5 mm for a hand-sized rock); each
// picture says, for every cube it sees, how far in front of or behind the surface it is, and the answers are averaged.
// The surface is where that distance is nought. The table is cut away just above its own height, and the part of the rock
// no picture saw (its underside, the back of an overhang) is filled in from above, so the shape comes out closed: it
// sits flat on the table and its volume can be measured. Colours come from the camera's picture taken with each set of
// distances. Nothing here needs the page or a phone: it runs in its own thread (src/rock-worker.js) and in the checks.
//
// The world is ARKit's (metres, y up). A depth frame is ARKit's own (the app's "depth" method): { w, h, d (Float32Array,
// metres along the camera's axis), imageW, imageH, fx, fy, cx, cy (the camera picture's pixels), transform (16 numbers,
// by columns: the camera's place and turn in the world; the camera looks down its -z, x to the right, y up) }.

// Where the rock is, from the first frame: the middle of the picture (the median distance in a small square there), and
// the table's height (the commonest height among the points round it, below that). { at: [x, y, z], table, dist }.
export function aim(f) {
  const d = f.d, w = f.w, h = f.h, sx = f.imageW / w, sy = f.imageH / h, T = f.transform, mid = [];
  for (let v = (h >> 1) - 4; v <= (h >> 1) + 4; v++) for (let u = (w >> 1) - 4; u <= (w >> 1) + 4; u++) { const z = d[v * w + u]; if (z > 0.05 && z < 3) mid.push(z); }
  if (mid.length < 10) return null;
  mid.sort((a, b) => a - b); const dist = mid[mid.length >> 1];
  const at = world(T, ((w / 2) * sx - f.cx) / f.fx * dist, -((h / 2) * sy - f.cy) / f.fy * dist, -dist);
  const bins = new Map();
  for (let v = 0; v < h; v += 2) for (let u = 0; u < w; u += 2) { const z = d[v * w + u]; if (!(z > 0.05 && z < 3)) continue;
    const p = world(T, ((u + 0.5) * sx - f.cx) / f.fx * z, -((v + 0.5) * sy - f.cy) / f.fy * z, -z);
    if (Math.hypot(p[0] - at[0], p[2] - at[2]) > 0.35 || p[1] > at[1] + 0.002 || p[1] < at[1] - 0.6) continue;
    const k = Math.round(p[1] / 0.003); bins.set(k, (bins.get(k) || 0) + 1); }
  let best = 0, table = at[1] - 0.05; for (const [k, n] of bins) if (n > best) { best = n; table = k * 0.003; }
  return { at, table: Math.min(table, at[1]), dist };
}
function world(T, x, y, z) { return [T[0] * x + T[4] * y + T[8] * z + T[12], T[1] * x + T[5] * y + T[9] * z + T[13], T[2] * x + T[6] * y + T[10] * z + T[14]]; }

// Which way up the phone's picture is, from gravity (the same rule as the app's own, uprightness() in CapacitorView.swift):
// the camera's sensor picture is upright with the phone on its side. 'up', 'down', 'right' or 'left'.
export function uprightness(T) {
  const gx = -T[1], gy = -T[5];
  if (Math.abs(gy) >= Math.abs(gx)) return gy < 0 ? 'up' : 'down';
  return gx > 0 ? 'right' : 'left';
}
// a point of the sensor's picture (0 to 1 across and down) in the upright picture the app sends (0 to 1, from the top left)
function toUpright(su, sv, o) {
  if (o === 'up') return [su, sv];
  if (o === 'down') return [1 - su, 1 - sv];
  if (o === 'right') return [1 - sv, su];
  return [sv, 1 - su];
}

// The grid of small cubes round the rock. size: 'small' (up to about 15 cm: a box 26 cm across, 2.5 mm cubes) or 'large'
// (up to about 45 cm: 70 cm across, 6 mm cubes).
export function makeFusion(aimed, size = 'small') {
  const vs = size === 'large' ? 0.006 : 0.0025, half = size === 'large' ? 0.35 : 0.13, tall = size === 'large' ? 0.6 : 0.26;
  const nx = Math.round((2 * half) / vs), nz = nx, ny = Math.round((tall + 0.012) / vs), N = nx * ny * nz;
  const o = [aimed.at[0] - half, aimed.table - 0.012, aimed.at[2] - half]; /* (the grid starts 12 mm below the table, so the table itself is in it) */
  const F = { vs, half, nx, ny, nz, o, aimed, size, trunc: Math.max(0.008, 3 * vs),
    sdf: new Float32Array(N), wt: new Uint8Array(N), rgb: new Float32Array(N * 3), cw: new Uint16Array(N), frames: 0, used: 0, edgeDrop: 0 };
  return F;
}

// One frame of distances (and its picture: { px (RGBA bytes), pw, ph } upright, or null) merged into the grid.
export function integrate(F, f, pic) {
  const { vs, nx, ny, nz, o, sdf, wt, rgb, cw, trunc } = F, d = f.d, w = f.w, h = f.h, T = f.transform;
  const sx = f.imageW / w, sy = f.imageH / h, fx = f.fx / sx, fy = f.fy / sy, cx = f.cx / sx, cy = f.cy / sy; /* (the camera, in the depth map's own pixels) */
  // pixels on a jump in distance (the edge of the rock against what is behind it) give made-up points between the two: left out
  const ok = new Uint8Array(w * h); let used = 0;
  for (let v = 1; v < h - 1; v++) for (let u = 1; u < w - 1; u++) { const i = v * w + u, z = d[i]; if (!(z > 0.1 && z < 1.5)) continue;
    const lim = 0.01 + 0.02 * z; if (Math.abs(d[i - 1] - z) > lim || Math.abs(d[i + 1] - z) > lim || Math.abs(d[i - w] - z) > lim || Math.abs(d[i + w] - z) > lim) { F.edgeDrop++; continue; }
    ok[i] = 1; used++; }
  // the world into the camera: R transposed, then less the camera's place
  const r00 = T[0], r01 = T[1], r02 = T[2], r10 = T[4], r11 = T[5], r12 = T[6], r20 = T[8], r21 = T[9], r22 = T[10], tx = T[12], ty = T[13], tz = T[14];
  const ori = pic ? uprightness(T) : null, pw = pic ? pic.pw : 0, ph = pic ? pic.ph : 0, px = pic ? pic.px : null;
  for (let k = 0; k < nz; k++) { const wz = o[2] + (k + 0.5) * vs;
    for (let j = 0; j < ny; j++) { const wy = o[1] + (j + 0.5) * vs, base = (k * ny + j) * nx;
      for (let i = 0; i < nx; i++) { const wx = o[0] + (i + 0.5) * vs, ax = wx - tx, ay = wy - ty, az = wz - tz;
        const zc = r20 * ax + r21 * ay + r22 * az; if (zc > -0.05) continue; const z = -zc;
        const xc = r00 * ax + r01 * ay + r02 * az, yc = r10 * ax + r11 * ay + r12 * az;
        const uf = fx * xc / z + cx, vf = cy - fy * yc / z, u = uf | 0, v = vf | 0;
        if (uf < 0 || vf < 0 || u >= w || v >= h) continue; const di = v * w + u; if (!ok[di]) continue;
        const s = d[di] - z; if (s < -trunc) continue; /* (behind the surface, out of sight) */
        const n = base + i, t = s > trunc ? 1 : s / trunc, wv = wt[n];
        sdf[n] = (sdf[n] * wv + t) / (wv + 1); if (wv < 60) wt[n] = wv + 1;
        if (px && Math.abs(s) < vs * 1.5) { const q = toUpright(uf / w, vf / h, ori), a = Math.min(pw - 1, (q[0] * pw) | 0), b = Math.min(ph - 1, (q[1] * ph) | 0), pi = (b * pw + a) * 4;
          rgb[n * 3] += px[pi]; rgb[n * 3 + 1] += px[pi + 1]; rgb[n * 3 + 2] += px[pi + 2]; if (cw[n] < 65000) cw[n]++; } } } }
  F.frames++; F.used += used;
  return used;
}

// The table's height, measured again from the merged grid: where the distance crosses nought in the columns along the
// grid's edge (only table there, if the rock is in the middle). The middle value; null if too few columns saw it.
export function tableAgain(F) {
  const { nx, ny, nz, sdf, wt, vs, o } = F, hs = [];
  const col = (i, k) => { for (let j = ny - 2; j >= 0; j--) { const a = (k * ny + j) * nx + i, b = a + nx; if (wt[a] && wt[b] && sdf[a] < 0 && sdf[b] >= 0) { hs.push(o[1] + (j + 0.5 + sdf[a] / (sdf[a] - sdf[b])) * vs); return; } } };
  const e = Math.max(2, Math.round(nx * 0.06));
  for (let i = 0; i < nx; i += 2) for (const k of [e, nz - 1 - e]) col(i, k);
  for (let k = 0; k < nz; k += 2) for (const i of [e, nx - 1 - e]) col(i, k);
  if (hs.length < 20) return null; hs.sort((a, b) => a - b); return hs[hs.length >> 1];
}

// The shape so far as a mesh: { pos (Float32Array, metres, world), col (Uint8Array RGBA), idx (Uint32Array), table }.
// opts.keep: keep only the piece of the surface the rock is in (the biggest near the middle), else everything.
export function surface(F, opts = {}) {
  const { nx, ny, nz, sdf, wt, vs, o, rgb, cw } = F, N = nx * ny * nz;
  const table = opts.table != null ? opts.table : tableAgain(F) ?? F.aimed.table;
  const cut = Math.floor((table + Math.max(0.004, 1.6 * vs) - o[1]) / vs); /* (the first layer of cubes above the table, less its noise) */
  // the solid: seen cubes by their distance; unseen ones are inside if, coming down their column from above, the last
  // seen cube was inside the rock (so the underside and the back of an overhang are filled down to the table)
  const G = new Float32Array(N);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { let inside = false;
    for (let j = ny - 1; j >= 0; j--) { const n = (k * ny + j) * nx + i;
      if (j < cut) { G[n] = 1; continue; }
      if (wt[n]) { G[n] = sdf[n]; inside = sdf[n] < 0; } else G[n] = inside ? -1 : 1; } }
  // the surface ("surface nets": one point in each cube-corner cell the surface passes through, joined across each edge
  // where the inside changes to the outside). Outside the grid counts as outside, so the surface always closes.
  const at = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? 1 : G[(k * ny + j) * nx + i]);
  const CX = nx + 1, CY = ny + 1, cell = new Int32Array(CX * CY * (nz + 1)).fill(-1), P = [], C = [], I = [];
  const cid = (a, b, c) => ((c + 1) * CY + (b + 1)) * CX + (a + 1);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], cv = new Float32Array(8);
  for (let c = -1; c < nz; c++) for (let b = -1; b < ny; b++) for (let a = -1; a < nx; a++) {
    let neg = 0; for (let q = 0; q < 8; q++) { cv[q] = at(a + (q & 1), b + ((q >> 1) & 1), c + ((q >> 2) & 1)); if (cv[q] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [p, q] of E) { const vp = cv[p], vq = cv[q]; if ((vp < 0) === (vq < 0)) continue; const t = vp / (vp - vq);
      sx += (p & 1) + t * ((q & 1) - (p & 1)); sy += ((p >> 1) & 1) + t * (((q >> 1) & 1) - ((p >> 1) & 1)); sz += ((p >> 2) & 1) + t * (((q >> 2) & 1) - ((p >> 2) & 1)); m++; }
    const gx = a + sx / m, gy = b + sy / m, gz = c + sz / m; cell[cid(a, b, c)] = P.length / 3;
    P.push(o[0] + (gx + 0.5) * vs, o[1] + (gy + 0.5) * vs, o[2] + (gz + 0.5) * vs);
    // its colour: the cubes round it that the camera saw, else a wider look, else grey
    let r = 0, g = 0, bl = 0, n = 0;
    for (let rad = 1; rad <= 3 && !n; rad++) for (let dk = -rad + 1; dk <= rad; dk++) for (let dj = -rad + 1; dj <= rad; dj++) for (let di = -rad + 1; di <= rad; di++) {
      const i = a + di, j = b + dj, k = c + dk; if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue; const x = (k * ny + j) * nx + i, wc = cw[x]; if (!wc) continue;
      r += rgb[x * 3] / wc; g += rgb[x * 3 + 1] / wc; bl += rgb[x * 3 + 2] / wc; n++; }
    if (n) C.push(r / n, g / n, bl / n, 255); else C.push(118, 116, 112, 0);
  }
  const quad = (q0, q1, q2, q3, flip) => { if (q0 < 0 || q1 < 0 || q2 < 0 || q3 < 0) return; if (flip) I.push(q0, q2, q1, q0, q3, q2); else I.push(q0, q1, q2, q0, q2, q3); };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = -1; i < nx; i++) { const A = at(i, j, k), B = at(i + 1, j, k); if ((A < 0) === (B < 0)) continue;
    quad(cell[cid(i, j - 1, k - 1)], cell[cid(i, j, k - 1)], cell[cid(i, j, k)], cell[cid(i, j - 1, k)], !(A < 0)); }
  for (let k = 0; k < nz; k++) for (let j = -1; j < ny; j++) for (let i = 0; i < nx; i++) { const A = at(i, j, k), B = at(i, j + 1, k); if ((A < 0) === (B < 0)) continue;
    quad(cell[cid(i - 1, j, k - 1)], cell[cid(i - 1, j, k)], cell[cid(i, j, k)], cell[cid(i, j, k - 1)], !(A < 0)); }
  for (let k = -1; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const A = at(i, j, k), B = at(i, j, k + 1); if ((A < 0) === (B < 0)) continue;
    quad(cell[cid(i - 1, j - 1, k)], cell[cid(i, j - 1, k)], cell[cid(i, j, k)], cell[cid(i - 1, j, k)], !(A < 0)); }
  let pos = new Float32Array(P), col = Uint8Array.from(C, (x) => Math.max(0, Math.min(255, Math.round(x)))), idx = new Uint32Array(I);
  if (opts.keep && idx.length) ({ pos, col, idx } = keepRock(F, pos, col, idx));
  return { pos, col, idx, table };
}

// only the piece of the surface the rock is in: the biggest piece that comes within a third of the box of where you aimed
function keepRock(F, pos, col, idx) {
  const n = pos.length / 3, up = new Int32Array(n).map((_, i) => i), top = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = top(idx[t]), b = top(idx[t + 1]), c = top(idx[t + 2]); up[b] = a; up[top(c)] = a; }
  const faces = new Map(), near = new Set(), [ax, , az] = F.aimed.at, lim = F.half * 0.66;
  for (let t = 0; t < idx.length; t += 3) { const r = top(idx[t]); faces.set(r, (faces.get(r) || 0) + 1); }
  for (let i = 0; i < n; i++) if (Math.hypot(pos[i * 3] - ax, pos[i * 3 + 2] - az) < lim) near.add(top(i));
  let best = -1, most = 0; for (const r of near) if ((faces.get(r) || 0) > most) { most = faces.get(r); best = r; }
  const map = new Int32Array(n).fill(-1); let m = 0; for (let i = 0; i < n; i++) if (top(i) === best) map[i] = m++;
  const P = new Float32Array(m * 3), C = new Uint8Array(m * 4), I = [];
  for (let i = 0; i < n; i++) { const j = map[i]; if (j < 0) continue; P.set(pos.subarray(i * 3, i * 3 + 3), j * 3); C.set(col.subarray(i * 4, i * 4 + 4), j * 4); }
  for (let t = 0; t < idx.length; t += 3) if (map[idx[t]] >= 0) I.push(map[idx[t]], map[idx[t + 1]], map[idx[t + 2]]);
  return { pos: P, col: C, idx: new Uint32Array(I) };
}

// how much of the rock's surface the camera saw (the share of its points with a colour), its size and its volume (a
// closed surface's volume, from its triangles; cubic metres)
export function measure(m) {
  const n = m.pos.length / 3; let seen = 0, vol = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) { if (m.col[i * 4 + 3]) seen++; for (let k = 0; k < 3; k++) { const v = m.pos[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
  const p = m.pos, I = m.idx;
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    vol += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; }
  return { points: n, triangles: I.length / 3, seen: n ? seen / n : 0, size: n ? [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] : [0, 0, 0], volume: Math.abs(vol), lo, hi };
}
