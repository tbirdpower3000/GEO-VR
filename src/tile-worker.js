// Elevation tiles turned into terrain, in a background thread of its own, so the view's thread never waits for it
// (on the phone, 7 Dec 2026, building places and detail patches on the view's thread made 7% of pictures late). It
// fetches the tiles, stitches them, reads the Terrarium-coded heights (red x 256 + green + blue / 256 - 32768 metres),
// samples them onto the model's grid and paints its colours (height bands, shaded by a sun in the north-west). The
// results go back as moved buffers, not copies. Detail patches try USGS lidar map heights first (a TIFF picture, read with
// tiff.js) and use the standard tiles when there are none.
import { readTiff } from './tiff.js';

// (0.8.3) Tiles saved for offline (Settings > Offline, src/packs.js) are read straight from Cache Storage here, before the
// network, so saved places work without the service worker too (the iPhone app most likely cannot run one). Each tile that
// comes from a saved pack or from the network is announced on the channel 'geo-tile-count', for the report's Offline line.
const counter = typeof BroadcastChannel === 'function' ? new BroadcastChannel('geo-tile-count') : null;
let packs = null; const saved = () => packs || (packs = (self.caches ? caches.open('geo-tiles') : Promise.reject(new Error('no cache'))).catch(() => null));
async function getTile(url, signal) { const c = await saved(); const hit = c && await c.match(url).catch(() => null);
  if (hit) { if (counter) counter.postMessage('pack'); return hit; }
  const r = await fetch(url, { signal }); if (r.ok && counter && new URL(url, self.location.href).origin !== self.location.origin) counter.postMessage('net'); return r; } /* (a bundled place's own picture is a page file, not a map tile) */
self.onmessage = async (e) => { const { id, job } = e.data;
  try { const r = await build(job); self.postMessage({ id, ...r }, [r.grid.buffer, r.img.buffer]); }
  catch (er) { self.postMessage({ id, error: (er && er.message) || String(er) }); } };

async function build(job) {
  const { hN, N, lo, hi } = job.tiff ? await lidarHeights(job) : await tileHeights(job);
  const base = job.base != null ? job.base : lo, M = job.M, grid = new Float32Array(M * M), st = (N - 1) / (M - 1);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const fx = i * st, fz = j * st, a = Math.min(N - 2, fx | 0), b = Math.min(N - 2, fz | 0), u = fx - a, v = fz - b;
    grid[j * M + i] = hN[b * N + a] * (1 - u) * (1 - v) + hN[b * N + a + 1] * u * (1 - v) + hN[(b + 1) * N + a] * (1 - u) * v + hN[(b + 1) * N + a + 1] * u * v - base; }
  const bands = job.loHi || { lo, hi }, shade = job.drape && job.drape.some((L) => L.mode === 'photo') ? new Uint8Array(N * N) : null, img = colourise(hN, N, job.sizeM / N, bands.lo, bands.hi, shade);
  if (job.drape && job.drape.length) { const d = await drape(job.drape, img, N, shade); return { N: d.S, grid, img: d.img, lo, hi, drapeStats: d.stats }; }
  return { N, grid, img, lo, hi };
}

// Terrarium tiles: job.tiles is [[address, column, row], ...]; each tile is drawn at its column and row in a square of job.n by job.n
async function tileHeights(job) {
  // job.tiles: [[address, column, row], ...]; each tile is drawn at its column and row in a square of job.n by job.n
  // Each tile is given 10 s: on a weak signal a fetch can hang for minutes, and while it does the view waits. The
  // pixels are read exactly as stored (no colour adjustment, no premultiplied alpha), because the heights are coded
  // in them: one step of red is 256 m.
  const bmps = await Promise.all(job.tiles.map(async ([url, i, j]) => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 10000);
    try { const r = await getTile(url, ac.signal); if (!r.ok) throw new Error((job.what || 'A tile') + ' could not load (' + r.status + ')'); const bl = await r.blob(); clearTimeout(tm);
      return [await createImageBitmap(bl, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), i, j]; }
    catch (e) { clearTimeout(tm); if (e && e.name === 'AbortError') throw new Error('No signal: ' + (job.what || 'a tile').toLowerCase() + ' did not come in 10 s'); throw e; } }));
  const T = bmps[0][0].width, N = T * job.n, c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
  for (const [b, i, j] of bmps) { g.drawImage(b, i * T, j * T); b.close(); }
  const px = g.getImageData(0, 0, N, N).data, hN = new Float32Array(N * N); let lo = 1e9, hi = -1e9; free(c);
  for (let q = 0; q < N * N; q++) { const h = px[q * 4] * 256 + px[q * 4 + 1] + px[q * 4 + 2] / 256 - 32768; hN[q] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
  return { hN, N, lo, hi };
}

// USGS lidar map (USGS 3DEP): job.tiff is the address of one TIFF picture of heights. It is read here; any height that is
// missing (no number, or a number that cannot be a height on Earth) is counted, and if more than 1% are missing there is
// no lidar here and this throws, so the caller can fall back to the standard tiles. A few gaps are filled with the lowest height.
async function lidarHeights(job) {
  const r = await fetch(job.tiff, { signal: AbortSignal.timeout(25000) }); /* (0.8.12: the service took 4 to 16 s to start answering on the PC bench; the standard detail is shown meanwhile) */ if (!r.ok) throw new Error((job.what || 'The USGS lidar map') + ' could not load (' + r.status + ')');
  const t = await readTiff(await r.arrayBuffer()), hN = t.data, N = t.w; if (t.h !== t.w) throw new Error('The USGS lidar map is not square');
  let lo = 1e9, hi = -1e9, bad = 0; const gone = (h) => !(h >= -1000 && h <= 9000) || (t.nodata !== null && h === t.nodata);
  for (let q = 0; q < hN.length; q++) { const h = hN[q]; if (gone(h)) bad++; else { if (h < lo) lo = h; if (h > hi) hi = h; } }
  if (bad > hN.length * 0.01 || lo > hi) throw new Error('No USGS lidar map here');
  if (bad) for (let q = 0; q < hN.length; q++) if (gone(hN[q])) hN[q] = lo;
  return { hN, N, lo, hi };
}

// (0.7.5) map layers laid on the relief picture: the relief is drawn into a picture S across (S = the finest layer's, never
// smaller than the relief), then each layer's tiles on top at its strength. A tile that does not come (or is not a
// picture) is skipped and counted: it never fails the build. The heights are not touched. Returns the new picture, S and
// the counts { asked, got, failed, ms, err }.
// (0.7.6) 'photo' layers: the photo is drawn solid; then, over each photo tile that came, the relief's own light and shade
// (a grey, 1 = full light) is multiplied in at the layer's shade strength (35%), so slopes facing away from the sun
// darken the photo by up to about a quarter and hills read without the relief's band colours tinting the photo.
async function drape(layers, relief, N, shade) {
  const t0 = performance.now(); let S = N; for (const L of layers) S = Math.max(S, L.S);
  const c = new OffscreenCanvas(S, S), g = c.getContext('2d'), rc = new OffscreenCanvas(N, N);
  rc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(relief.buffer, relief.byteOffset, relief.length), N, N), 0, 0);
  g.imageSmoothingQuality = 'high'; g.drawImage(rc, 0, 0, S, S);
  let sc = null; if (shade) { sc = new OffscreenCanvas(N, N); const gi = new Uint8ClampedArray(N * N * 4); for (let q = 0; q < N * N; q++) { gi[q * 4] = gi[q * 4 + 1] = gi[q * 4 + 2] = shade[q]; gi[q * 4 + 3] = 255; } sc.getContext('2d').putImageData(new ImageData(gi, N, N), 0, 0); }
  const stats = { asked: 0, got: 0, failed: 0, ms: 0, err: '', by: {} };
  for (const L of layers) { const k = S / L.S, by = stats.by[L.id] = { asked: 0, got: 0, failed: 0, ms: 0 }, lt = performance.now(); /* (0.8.12: each layer's time, for the report) */
    const got = await Promise.all(L.tiles.map(async ([url, dx, dy, dw, dh]) => { stats.asked++; by.asked++; const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 10000);
      try { const r = await getTile(url, ac.signal); if (!r.ok) throw new Error('a map tile could not load (' + r.status + ')'); const bl = await r.blob(); clearTimeout(tm); return [await createImageBitmap(bl), dx, dy, dw, dh]; }
      catch (e) { clearTimeout(tm); stats.failed++; by.failed++; if (!stats.err) stats.err = e && e.name === 'AbortError' ? 'a map tile did not come in 10 s' : (e && e.message) || 'a map tile failed'; return null; } }));
    g.globalAlpha = L.alpha; g.globalCompositeOperation = L.mode === 'multiply' ? 'multiply' : 'source-over'; const kn = N / S;
    by.ms = Math.round(performance.now() - lt);
    for (const t of got) if (t) { const dx = t[1] * k, dy = t[2] * k, dw = t[3] * k + 0.5, dh = t[4] * k + 0.5; g.drawImage(t[0], dx, dy, dw, dh); t[0].close(); stats.got++; by.got++;
      if (L.mode === 'photo' && sc && L.shade) { g.globalAlpha = L.shade; g.globalCompositeOperation = 'multiply'; g.drawImage(sc, dx * kn, dy * kn, dw * kn, dh * kn, dx, dy, dw, dh); g.globalAlpha = L.alpha; g.globalCompositeOperation = 'source-over'; } } } /* (+0.5: no hairline between tiles) */
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; stats.ms = performance.now() - t0;
  const img = new Uint8Array(g.getImageData(0, 0, S, S).data.buffer); free(c); free(rc); free(sc);
  return { S, img, stats };
}

// (0.8.18, memory) a drawing surface is let go as soon as its pixels are read, by making it 0 by 0. Safari keeps a
// surface's memory until it is collected, and counts all surfaces against one limit of its own; a place with photos
// on uses three of up to 2048 by 2048 (16 MB each).
function free(c) { if (c) { c.width = 0; c.height = 0; } }

// (0.6.1, after the review) the same colours as before, about six times faster: the height bands are looked up in a
// table of 1024 steps made once a place, not worked out for each point, and the shading's length is a square root,
// not Math.hypot (slow in every browser). Snow-white only above 2700 m, as before.
function colourise(hN, N, cell, lo, hi, shade) { /* shade (optional, for photo layers): the light alone, 0 to 255 */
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
      img[o] = r > 255 ? 255 : r; img[o + 1] = g > 255 ? 255 : g; img[o + 2] = b > 255 ? 255 : b; img[o + 3] = 255; if (shade) { const w = sh * 226; shade[k] = w > 255 ? 255 : w; } } }
  return img;
}
