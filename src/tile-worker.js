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
// (0.10.4) the atlas's gravity and geoid (src/layers.js, 'atlas:' addresses): drawn here from the Earth globe's own
// numbers, read once. (0.10.8) First the finer grids (assets/earth/gravity10.bin and geoid10.bin, grids10.json: every
// 1/6 degree, about 18 km, 2161 by 1081, rows from 90 N, columns from 180 W to 180 E both included; made on the PC from
// Fatiando a Terra's EIGEN-6C4 grids); if they cannot load, the globe's own half-degree grids.bin (720 by 361).
let atlas = null;
const FINE = { fa: 'gravity10.bin', geo: 'geoid10.bin' };
function atlasGrids() { return atlas || (atlas = (async () => { const base = new URL('../assets/earth/', import.meta.url);
  try { const meta = await (await fetch(new URL('grids10.json', base))).json(), by = {};
    for (const id of Object.keys(FINE)) { const g = meta.grids.find((m) => m.file === FINE[id]), r = await fetch(new URL(g.file, base)); if (!r.ok) throw new Error(r.status);
      by[id] = { a: new Int16Array(await r.arrayBuffer(), 0, meta.rows * meta.cols), scale: g.scale, unit: g.unit }; }
    return { rows: meta.rows, cols: meta.cols, per: 6, wrap: false, fine: true, by }; }
  catch (e) { /* (the finer grids missing: the half-degree ones) */ }
  const meta = await (await fetch(new URL('earth.json', base))).json(), r = await fetch(new URL(meta.grids.file, base)); if (!r.ok) throw new Error('the atlas grids did not load (' + r.status + ')');
  const buf = await r.arrayBuffer(), g = meta.grids, by = {}; for (const m of g.list) by[m.id] = { a: new Int16Array(buf, m.offset, g.rows * g.cols), scale: m.scale, unit: m.unit };
  return { rows: g.rows, cols: g.cols, per: 2, wrap: true, fine: false, by }; })().catch((e) => { atlas = null; throw e; })); }
// a value at a spot, smoothly between the grid's points (per: points a degree; wrap: the last column joins the first,
// else the last column is 180 E itself)
function atlasAt(G, id, lat, lon) { const t = G.by[id], P = G.per, C = G.cols, fy = Math.max(0, Math.min(G.rows - 1, (90 - lat) * P));
  let fx = (lon + 180) * P; if (G.wrap) fx = ((fx % C) + C) % C; else fx = Math.max(0, Math.min(C - 1, (((fx % (C - 1)) + (C - 1)) % (C - 1))));
  const y0 = Math.floor(fy), y1 = Math.min(G.rows - 1, y0 + 1), x0 = Math.floor(fx), x1 = G.wrap ? (x0 + 1) % C : Math.min(C - 1, x0 + 1), u = fx - x0, v = fy - y0, a = t.a;
  return ((a[y0 * C + x0] * (1 - u) + a[y0 * C + x1] * u) * (1 - v) + (a[y1 * C + x0] * (1 - u) + a[y1 * C + x1] * u) * v) * t.scale; }
// blue below, warm brown above, near white at nothing (no yellow: CORRECTIONS.md C1)
const DIV = [[0, [25, 45, 120]], [0.2, [50, 105, 190]], [0.4, [160, 195, 230]], [0.5, [240, 236, 228]], [0.6, [232, 184, 150]], [0.8, [201, 110, 66]], [1, [120, 32, 25]]];
function divColour(t, out) { t = t < 0 ? 0 : t > 1 ? 1 : t; for (let k = 1; k < DIV.length; k++) if (t <= DIV[k][0]) { const a = DIV[k - 1], b = DIV[k], f = (t - a[0]) / (b[0] - a[0]); for (let n = 0; n < 3; n++) out[n] = a[1][n] + (b[1][n] - a[1][n]) * f; return out; } return out; }
// one 256 by 256 map tile of a layer (z/x/y as any web map), coloured by value with a contour line every step
async function atlasTile(url, L) { const [, id, z, x, y] = /^atlas:(\w+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url) || []; if (!id) throw new Error('a bad atlas address');
  const G = await atlasGrids(), S = 256, k = 2 ** +z, v = new Float32Array(S * S), px = new Uint8ClampedArray(S * S * 4), c = [0, 0, 0], span = (L && L.span) || 100, step = (L && L.step) || 10;
  for (let j = 0; j < S; j++) { const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (+y + (j + 0.5) / S)) / k))) * 180) / Math.PI;
    for (let i = 0; i < S; i++) v[j * S + i] = atlasAt(G, id, lat, ((+x + (i + 0.5) / S) / k) * 360 - 180); }
  for (let q = 0; q < S * S; q++) { divColour(v[q] / (2 * span) + 0.5, c); const i = q % S, j = (q / S) | 0, b = Math.floor(v[q] / step);
    const line = (i < S - 1 && Math.floor(v[q + 1] / step) !== b) || (j < S - 1 && Math.floor(v[q + S] / step) !== b), d = line ? 0.45 : 1, o = q * 4;
    px[o] = c[0] * d; px[o + 1] = c[1] * d; px[o + 2] = c[2] * d; px[o + 3] = 255; }
  const cv = new OffscreenCanvas(S, S); cv.getContext('2d').putImageData(new ImageData(px, S, S), 0, 0); const bl = await cv.convertToBlob({ type: 'image/png' }); free(cv);
  return new Response(bl, { status: 200, headers: { 'Content-Type': 'image/png' } }); }
// the lowest, highest and middle value over a place's edges [west, south, east, north], for the hint and the report
async function atlasSpan(id, bnd) { const G = await atlasGrids(); let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) { const w = atlasAt(G, id, bnd[1] + ((bnd[3] - bnd[1]) * j) / 8, bnd[0] + ((bnd[2] - bnd[0]) * i) / 8); lo = Math.min(lo, w); hi = Math.max(hi, w); }
  return { lo, hi, mid: atlasAt(G, id, (bnd[1] + bnd[3]) / 2, (bnd[0] + bnd[2]) / 2), unit: G.by[id].unit, fine: G.fine }; }
// (0.10.10, seamless loading) tiles already fetched this run are kept here (up to 32 MB, the least used let go first), so
// a picture redone (a layer switched, the USGS lidar map coming in after the standard detail, a tile filled in later) or a
// place fetched ahead of time (warm, below) needs no second trip. A tile the service says it does not have (404, 400:
// outside the aerial photos' US area, say) is remembered and not asked for again this run.
const mem = new Map(), none = new Set(), MEM_CAP = 32 * 1048576; let memBytes = 0;
function memPut(url, b) { if (b.size > 8 * 1048576 || mem.has(url)) return; mem.set(url, b); memBytes += b.size;
  for (const [k, v] of mem) { if (memBytes <= MEM_CAP) break; mem.delete(k); memBytes -= v.size; } }
function memGet(url) { const b = mem.get(url); if (b) { mem.delete(url); mem.set(url, b); } return b; } /* (moved to the end: kept longest) */
// A tile as a Blob, or an Error with .kind: 'none' (the service has no such tile), 'net' (no answer, or a server
// trouble: worth one more try) or 'slow' (not in time). Order: this run's memory, a saved pack, the network.
const inflight = new Map(); /* (an address being fetched: a second ask waits for the same answer, not a second download) */
async function getBlob(url, signal, L) { const m = memGet(url); if (m) return m; const f = inflight.get(url);
  if (f) return signal ? Promise.race([f, new Promise((ok, bad) => signal.addEventListener('abort', () => bad(Object.assign(new Error('did not come in time'), { kind: 'slow' })), { once: true }))]) : f; /* (joined, but given up on at this ask's own time) */
  const p = getBlob2(url, signal, L); inflight.set(url, p); try { return await p; } finally { inflight.delete(url); } }
async function getBlob2(url, signal, L) {
  if (url.startsWith('atlas:')) { const b = await (await atlasTile(url, L)).blob(); memPut(url, b); return b; } /* (0.10.10: drawn here, from the atlas's numbers) */
  if (none.has(url)) throw Object.assign(new Error('the service has no tile here'), { kind: 'none' });
  const c = await saved(); const hit = c && await c.match(url).catch(() => null);
  if (hit) { if (counter) counter.postMessage('pack'); const b = await hit.blob(); memPut(url, b); return b; }
  let r; try { r = await fetch(url, { signal }); } catch (e) { throw Object.assign(new Error(e && e.name === 'AbortError' ? 'did not come in time' : 'no answer'), { kind: e && e.name === 'AbortError' ? 'slow' : 'net' }); }
  if (!r.ok) { const kind = r.status === 404 || r.status === 400 || r.status === 403 || r.status === 410 ? 'none' : 'net'; if (kind === 'none') none.add(url); throw Object.assign(new Error('could not load (' + r.status + ')'), { kind, status: r.status }); }
  if (counter && new URL(url, self.location.href).origin !== self.location.origin) counter.postMessage('net'); /* (a bundled place's own picture is a page file, not a map tile) */
  const b = await r.blob(); memPut(url, b); return b; }
// one tile, given up to 10 s; a tile that had no answer (or a server trouble) is asked once more, as a phone signal often
// drops one request of many; one that is only slow is not (on a weak signal a second wait would only double it)
async function fetchTile(url, L) { const t0 = performance.now();
  for (let k = 0; ; k++) { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), k ? 8000 : 10000);
    try { const b = await getBlob(url, ac.signal, L); clearTimeout(tm); return b; }
    catch (e) { clearTimeout(tm); if (k || e.kind !== 'net' || performance.now() - t0 > 10000 || (self.navigator && navigator.onLine === false)) throw e; await new Promise((ok) => setTimeout(ok, 600)); } } }
// (0.10.10) {warm: [address, ...]}: fetched ahead, four at a time, into this run's memory (a place you are likely to go to)
async function warm(urls) { if (self.navigator && navigator.onLine === false) return; const q = urls.filter((u) => !mem.has(u) && !none.has(u)); let i = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (i < q.length) { const u = q[i++]; await (/format=tiff/.test(u) ? lidarBlob(u) : fetchTile(u)).catch(() => {}); } })); }
self.onmessage = async (e) => { if (e.data && e.data.warm) { warm(e.data.warm); return; } if (e.data && e.data.forget) { mem.clear(); none.clear(); memBytes = 0; return; } /* (forget: for the checks, a service that changes its answer) */ const { id, job } = e.data;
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
  const bmps = await Promise.all(job.tiles.map(async ([url, i, j]) => {
    try { return [await createImageBitmap(await fetchTile(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), i, j]; }
    catch (e) { if (e && e.kind === 'slow') throw new Error('No signal: ' + (job.what || 'a tile').toLowerCase() + ' did not come in 10 s'); throw new Error((job.what || 'A tile') + ' ' + ((e && e.message) || 'could not load')); } }));
  const T = bmps[0][0].width, N = T * job.n, c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
  for (const [b, i, j] of bmps) { g.drawImage(b, i * T, j * T); b.close(); }
  const px = g.getImageData(0, 0, N, N).data, hN = new Float32Array(N * N); let lo = 1e9, hi = -1e9; free(c);
  for (let q = 0; q < N * N; q++) { const h = px[q * 4] * 256 + px[q * 4 + 1] + px[q * 4 + 2] / 256 - 32768; hN[q] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
  return { hN, N, lo, hi };
}

// USGS lidar map (USGS 3DEP): job.tiff is the address of one TIFF picture of heights. It is read here; any height that is
// missing (no number, or a number that cannot be a height on Earth) is counted, and if more than 1% are missing there is
// no lidar here and this throws, so the caller can fall back to the standard tiles. A few gaps are filled with the lowest height.
async function lidarBlob(url, what) { const m = memGet(url); if (m) return m; const f = inflight.get(url); if (f) return f;
  const p = fetch(url, { signal: AbortSignal.timeout(25000) }).then((r) => { if (!r.ok) throw new Error((what || 'The USGS lidar map') + ' could not load (' + r.status + ')'); return r.blob(); });
  inflight.set(url, p); try { const b = await p; memPut(url, b); return b; } finally { inflight.delete(url); } }
async function lidarHeights(job) {
  // (0.8.21: the service took 4 to 16 s to start answering on the PC bench; the standard detail is shown meanwhile)
  const b = await lidarBlob(job.tiff, job.what);
  const t = await readTiff(await b.arrayBuffer()), hN = t.data, N = t.w; if (t.h !== t.w) throw new Error('The USGS lidar map is not square');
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
  const stats = { asked: 0, got: 0, failed: 0, ms: 0, err: '', by: {}, again: 0 }; /* (again: tiles that may come on a later try) */
  for (const L of layers) { const k = S / L.S, by = stats.by[L.id] = { asked: 0, got: 0, failed: 0, ms: 0, none: 0 }, lt = performance.now(); /* (0.8.21: each layer's time, for the report; 0.10.10: none = tiles the service does not have) */
    const got = await Promise.all(L.tiles.map(async ([url, dx, dy, dw, dh]) => { stats.asked++; by.asked++;
      try { return [await createImageBitmap(await fetchTile(url, L)), dx, dy, dw, dh]; }
      catch (e) { stats.failed++; by.failed++; if (e && e.kind === 'none') by.none++; else stats.again++; if (!stats.err) stats.err = e && e.kind === 'slow' ? 'a map tile did not come in 10 s' : 'a map tile ' + ((e && e.message) || 'failed'); return null; } }));
    g.globalAlpha = L.alpha; g.globalCompositeOperation = L.mode === 'multiply' ? 'multiply' : 'source-over'; const kn = N / S;
    by.ms = Math.round(performance.now() - lt); if (L.grid && L.bounds) { try { by.span = await atlasSpan(L.grid, L.bounds); } catch (e) {} }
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
