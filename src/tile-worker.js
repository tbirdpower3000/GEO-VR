// Elevation tiles turned into terrain, in a background thread of its own, so the view's thread never waits for it
// (on the phone, 7 Dec 2026, building places and detail patches on the view's thread made 7% of pictures late). It
// fetches the tiles, stitches them, reads the Terrarium-coded heights (red x 256 + green + blue / 256 - 32768 metres),
// samples them onto the model's grid and paints its colours (height bands, shaded by a sun in the north-west). The
// results go back as moved buffers, not copies. Detail patches try US lidar heights first (a TIFF picture, read with
// tiff.js) and use the standard tiles when there are none.
import { readTiff } from './tiff.js';
self.onmessage = async (e) => { const { id, job } = e.data;
  try { const r = await build(job); self.postMessage({ id, ...r }, [r.grid.buffer, r.img.buffer]); }
  catch (er) { self.postMessage({ id, error: (er && er.message) || String(er) }); } };

async function build(job) {
  const { hN, N, lo, hi } = job.tiff ? await lidarHeights(job) : await tileHeights(job);
  const base = job.base != null ? job.base : lo, M = job.M, grid = new Float32Array(M * M), st = (N - 1) / (M - 1);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const fx = i * st, fz = j * st, a = Math.min(N - 2, fx | 0), b = Math.min(N - 2, fz | 0), u = fx - a, v = fz - b;
    grid[j * M + i] = hN[b * N + a] * (1 - u) * (1 - v) + hN[b * N + a + 1] * u * (1 - v) + hN[(b + 1) * N + a] * (1 - u) * v + hN[(b + 1) * N + a + 1] * u * v - base; }
  const bands = job.loHi || { lo, hi }, img = colourise(hN, N, job.sizeM / N, bands.lo, bands.hi);
  if (job.drape && job.drape.length) { const d = await drape(job.drape, img, N); return { N: d.S, grid, img: d.img, lo, hi, drapeStats: d.stats }; }
  return { N, grid, img, lo, hi };
}

// Terrarium tiles: job.tiles is [[address, column, row], ...]; each tile is drawn at its column and row in a square of job.n by job.n
async function tileHeights(job) {
  // job.tiles: [[address, column, row], ...]; each tile is drawn at its column and row in a square of job.n by job.n
  // Each tile is given 10 s: on a weak signal a fetch can hang for minutes, and while it does the view waits. The
  // pixels are read exactly as stored (no colour adjustment, no premultiplied alpha), because the heights are coded
  // in them: one step of red is 256 m.
  const bmps = await Promise.all(job.tiles.map(async ([url, i, j]) => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 10000);
    try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error((job.what || 'A tile') + ' could not load (' + r.status + ')'); const bl = await r.blob(); clearTimeout(tm);
      return [await createImageBitmap(bl, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), i, j]; }
    catch (e) { clearTimeout(tm); if (e && e.name === 'AbortError') throw new Error('No signal: ' + (job.what || 'a tile').toLowerCase() + ' did not come in 10 s'); throw e; } }));
  const T = bmps[0][0].width, N = T * job.n, c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
  for (const [b, i, j] of bmps) { g.drawImage(b, i * T, j * T); b.close(); }
  const px = g.getImageData(0, 0, N, N).data, hN = new Float32Array(N * N); let lo = 1e9, hi = -1e9;
  for (let q = 0; q < N * N; q++) { const h = px[q * 4] * 256 + px[q * 4 + 1] + px[q * 4 + 2] / 256 - 32768; hN[q] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
  return { hN, N, lo, hi };
}

// US lidar (USGS 3DEP): job.tiff is the address of one TIFF picture of heights. It is read here; any height that is
// missing (no number, or a number that cannot be a height on Earth) is counted, and if more than 1% are missing there is
// no lidar here and this throws, so the caller can fall back to the standard tiles. A few gaps are filled with the lowest height.
async function lidarHeights(job) {
  const r = await fetch(job.tiff, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error((job.what || 'The lidar heights') + ' could not load (' + r.status + ')');
  const t = await readTiff(await r.arrayBuffer()), hN = t.data, N = t.w; if (t.h !== t.w) throw new Error('The lidar picture is not square');
  let lo = 1e9, hi = -1e9, bad = 0; const gone = (h) => !(h >= -1000 && h <= 9000) || (t.nodata !== null && h === t.nodata);
  for (let q = 0; q < hN.length; q++) { const h = hN[q]; if (gone(h)) bad++; else { if (h < lo) lo = h; if (h > hi) hi = h; } }
  if (bad > hN.length * 0.01 || lo > hi) throw new Error('No US lidar here');
  if (bad) for (let q = 0; q < hN.length; q++) if (gone(hN[q])) hN[q] = lo;
  return { hN, N, lo, hi };
}

// (0.8.0) map layers laid on the relief picture: the relief is drawn into a picture S across (S = the finest layer's, never
// smaller than the relief), then each layer's tiles on top at its strength. A tile that does not come (or is not a
// picture) is skipped and counted: it never fails the build. The heights are not touched. Returns the new picture, S and
// the counts { asked, got, failed, ms, err }.
async function drape(layers, relief, N) {
  const t0 = performance.now(); let S = N; for (const L of layers) S = Math.max(S, L.S);
  const c = new OffscreenCanvas(S, S), g = c.getContext('2d'), rc = new OffscreenCanvas(N, N);
  rc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(relief.buffer, relief.byteOffset, relief.length), N, N), 0, 0);
  g.imageSmoothingQuality = 'high'; g.drawImage(rc, 0, 0, S, S);
  const stats = { asked: 0, got: 0, failed: 0, ms: 0, err: '' };
  for (const L of layers) { const k = S / L.S;
    const got = await Promise.all(L.tiles.map(async ([url, dx, dy, dw, dh]) => { stats.asked++; const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 10000);
      try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('a map tile could not load (' + r.status + ')'); const bl = await r.blob(); clearTimeout(tm); return [await createImageBitmap(bl), dx, dy, dw, dh]; }
      catch (e) { clearTimeout(tm); stats.failed++; if (!stats.err) stats.err = e && e.name === 'AbortError' ? 'a map tile did not come in 10 s' : (e && e.message) || 'a map tile failed'; return null; } }));
    g.globalAlpha = L.alpha; g.globalCompositeOperation = L.mode === 'multiply' ? 'multiply' : 'source-over';
    for (const t of got) if (t) { g.drawImage(t[0], t[1] * k, t[2] * k, t[3] * k + 0.5, t[4] * k + 0.5); t[0].close(); stats.got++; } } /* (+0.5: no hairline between tiles) */
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; stats.ms = performance.now() - t0;
  return { S, img: new Uint8Array(g.getImageData(0, 0, S, S).data.buffer), stats };
}

// (0.6.1, after the review) the same colours as before, about six times faster: the height bands are looked up in a
// table of 1024 steps made once a place, not worked out for each point, and the shading's length is a square root,
// not Math.hypot (slow in every browser). Snow-white only above 2700 m, as before.
function colourise(hN, N, cell, lo, hi) {
  const img = new Uint8Array(N * N * 4), sx = -0.54, sy = 0.64, sz = -0.54;
  const S = [[0, [70, 104, 62]], [0.3, [118, 128, 76]], [0.55, [140, 116, 88]], [0.8, [150, 146, 140]], [0.93, [236, 238, 242]], [1, [255, 255, 255]]];
  const L = 1024, lut = new Float32Array((L + 1) * 3);
  for (let q = 0; q <= L; q++) { const t = q / L; for (let k = 1; k < S.length; k++) if (t <= S[k][0]) { const a = S[k - 1], b = S[k], f = (t - a[0]) / (b[0] - a[0]); for (let n = 0; n < 3; n++) lut[q * 3 + n] = a[1][n] + (b[1][n] - a[1][n]) * f; break; } }
  const span = 1 / Math.max(1, hi - lo), inv = 1 / (2 * cell), cap = 0.8 * L;
  for (let j = 0; j < N; j++) { const up = (j > 0 ? j - 1 : 0) * N, dn = (j < N - 1 ? j + 1 : N - 1) * N, row = j * N;
    for (let i = 0; i < N; i++) { const k = row + i, h = hN[k], hx = hN[row + (i < N - 1 ? i + 1 : i)] - hN[row + (i > 0 ? i - 1 : 0)], hz = hN[dn + i] - hN[up + i];
      const nx = -hx * inv, nz = -hz * inv, d = nx * sx + sy + nz * sz, lit = d > 0 ? d / Math.sqrt(nx * nx + 1 + nz * nz) : 0, sh = 0.38 + 0.75 * lit;
      let t = (h - lo) * span * L; const top = h > 2700 ? L : cap; t = t < 0 ? 0 : t > top ? top : t; const q = (t | 0) * 3; /* (grey-white only above 2700 m: the Grand Canyon's high rim is not snow) */
      const r = lut[q] * sh, g = lut[q + 1] * sh, b = lut[q + 2] * sh, o = k * 4;
      img[o] = r > 255 ? 255 : r; img[o + 1] = g > 255 ? 255 : g; img[o + 2] = b > 255 ? 255 : b; img[o + 3] = 255; } }
  return img;
}
