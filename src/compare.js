// (0.10.3) Scan and compare: your LiDAR scan of the ground laid on the USGS lidar map, and what changed coloured in.
// Brian, 8 Dec 2026, picked "Scan and compare: your LiDAR scan of the ground sits on top of the USGS lidar map, and
// whatever changed (a rockfall, erosion, a new cut) is coloured in".
//
// How it works (in the scan's own thread, src/scan-worker.js, once the scan is finished):
// 1. When a scan begins standing on the terrain, the view asks the USGS 3DEP service for the lidar heights of a 40 m
//    square round you, a height every 0.5 m (its own data is about 1 m apart). It is a small picture (about 26 KB).
// 2. The scan is lined up on those heights. The phone's position comes from GPS, which can be a few metres off, and its
//    north from the compass, which can be a few degrees off, so the scan is slid (up to 3.5 m each way) and turned (up
//    to 6 degrees) until its ground sits best on the lidar's; then raised or lowered by the middle of what is left.
//    "Best" is the smallest middle spread of the heights left over, so the parts that really changed (if less than
//    about half the scan) do not pull the fit. Height and lean are not fitted: ARKit knows which way is down.
//    Where the ground is too flat to tell (less than 30 cm of rise across the scan), it is only raised or lowered: on
//    flat ground a sideways error barely changes the heights.
// 3. Each point's height above the lidar ground is then a change, if it is bigger than what the two can tell apart.
//    That limit (the "level of detection", at 95%) is worked out every time from three things: the phone's LiDAR
//    (about 2 cm here), the USGS lidar map (about 10 cm, its quality level's own figure where the USGS index gives one)
//    and how well this scan lined up (the spread left over on the ground that did not change). It is usually about
//    20 to 30 cm. Smaller changes are grey, "no change we can measure".
// 4. Green on the camera above the ground is a plant: the USGS map is the bare ground under the plants, so plants are
//    always "above" it. They are left out of the totals, and drawn muted green.
// 5. The ground is cut into 50 cm squares; each square's middle height is counted as higher, lower, the same, or a plant,
//    and the areas and volumes higher and lower are added up. The biggest connected higher and lower patches are named.
// The colours: browns for higher (new material: a rockfall, a fill, a pile), blues for lower (worn away, slid away, dug
// out), grey for no measurable change, dark for off the map. No yellow (C1).
// Nothing here knows where you are: the heights are in the view's own metres. The report gets counts only (C3).

export const PHONE_M = 0.02; /* (the LiDAR's own error within 5 m, 1 sigma; Apple gives no figure, published tests find 1 to 2 cm) */
export const MAP_M = { QL0: 0.05, QL1: 0.10, QL2: 0.10, QL3: 0.20 }, MAP_DEFAULT = 0.10; /* (3DEP's RMSE on open ground, by quality level) */
export const GRID = { G: 81, cell: 0.5 }; /* (the lidar heights asked for: 81 by 81, half a metre apart: 40 m across) */
export const COLOURS = { gainLo: '#e3a47a', gainHi: '#8c3b1e', lossLo: '#7eb2dd', lossHi: '#21549f', same: '#969696', plant: '#60965f', off: '#46464f' };
export const FULL_M = 1.0; /* (a change this much past the limit gets the deepest colour) */

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const LIN = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, hex(v).map(lin)]));

// the lidar heights round you, as the map's own frame: ref is the view's map reference (src/vsmap.js), grid the heights
export function mapAt(ref, x, z) {
  const fx = (x - ref.gx0) / ref.cell, fz = (z - ref.gz0) / ref.cell, G = ref.G; if (!(fx >= 0 && fz >= 0)) return NaN;
  const i = fx | 0, j = fz | 0; if (i + 1 >= G || j + 1 >= G) return NaN; const u = fx - i, v = fz - j, k = j * G + i, h = ref.grid;
  return h[k] * (1 - u) * (1 - v) + h[k + 1] * u * (1 - v) + h[k + G] * (1 - u) * v + h[k + G + 1] * u * v;
}
// points in the view's frame (x, y, z) to the map's frame, as src/vsmap.js mapDiff places them
export function toMapFrame(pos, ref) {
  const n = pos.length / 3, out = new Float32Array(n * 3), c = Math.cos(-ref.north), s = Math.sin(-ref.north);
  for (let i = 0; i < n; i++) { const x = pos[i * 3] - ref.ox, y = pos[i * 3 + 1] - ref.oy, z = pos[i * 3 + 2] - ref.oz;
    out[i * 3] = ref.sx + c * x + s * z; out[i * 3 + 1] = ref.eyeY + y; out[i * 3 + 2] = ref.sz - s * x + c * z; }
  return out;
}
// green on the camera (0 to 255, 4 a point; alpha 0 where the camera never saw it)
export const greenAt = (col, i) => !!col && col[i * 4 + 3] > 0 && col[i * 4 + 1] > col[i * 4] * 1.08 && col[i * 4 + 1] > col[i * 4 + 2] * 1.08;

function middle(a, n) { const b = a.subarray(0, n).sort(); return n ? b[n >> 1] : NaN; }
// how well the scan sits on the map, moved by (yaw about the scan's middle, then dx, dz): the middle height left over and the
// middle spread round it. Points off the map are skipped; if fewer than 60% are on it, the move is not allowed.
function score(P, idx, ref, cx, cz, yaw, dx, dz, buf, buf2) {
  const c = Math.cos(yaw), s = Math.sin(yaw); let n = 0;
  for (const i of idx) { const x = P[i * 3] - cx, z = P[i * 3 + 2] - cz, h = mapAt(ref, cx + c * x - s * z + dx, cz + s * x + c * z + dz);
    if (!Number.isNaN(h)) buf[n++] = P[i * 3 + 1] - h; }
  if (n < idx.length * 0.6 || n < 30) return { mad: Infinity, mid: 0, n };
  const mid = middle(buf, n); for (let k = 0; k < n; k++) buf2[k] = Math.abs(buf[k] - mid);
  return { mad: middle(buf2, n), mid, n };
}
// lines the scan up on the map (see 2 above). P: points in the map's frame; col: the camera's colours (or null).
export function align(P, col, ref, opts = {}) {
  const n = P.length / 3, want = opts.sample || 1500, step = Math.max(1, Math.floor(n / (want * 1.5))), idx = [];
  for (let i = 0; i < n && idx.length < want; i += step) if (!greenAt(col, i) && !Number.isNaN(mapAt(ref, P[i * 3], P[i * 3 + 2]))) idx.push(i);
  const none = { yaw: 0, dx: 0, dz: 0, dy: 0, mad: NaN, sigma: NaN, decided: false, flat: false, used: idx.length, why: '' };
  if (idx.length < 30) return { ...none, why: 'too few points on the USGS lidar map' };
  let cx = 0, cz = 0; for (const i of idx) { cx += P[i * 3]; cz += P[i * 3 + 2]; } cx /= idx.length; cz /= idx.length;
  let lo = Infinity, hi = -Infinity; for (const i of idx) { const h = mapAt(ref, P[i * 3], P[i * 3 + 2]); if (h < lo) lo = h; if (h > hi) hi = h; }
  const flat = hi - lo < (opts.flatM || 0.3), buf = new Float32Array(idx.length), buf2 = new Float32Array(idx.length), D = Math.PI / 180;
  const zero = score(P, idx, ref, cx, cz, 0, 0, 0, buf, buf2); let best = { ...zero, yaw: 0, dx: 0, dz: 0 };
  if (!flat) {
    const R = opts.reach || 3.5, Y = opts.turn || 6;
    const tryAt = (yaw, dx, dz) => { const r = score(P, idx, ref, cx, cz, yaw * D, dx, dz, buf, buf2); if (r.mad < best.mad) best = { ...r, yaw, dx, dz }; };
    for (let yaw = -Y; yaw <= Y + 1e-9; yaw += 3) for (let dx = -R; dx <= R + 1e-9; dx += 0.5) for (let dz = -R; dz <= R + 1e-9; dz += 0.5) tryAt(yaw, dx, dz);
    const b0 = { ...best }; for (let yaw = b0.yaw - 1.5; yaw <= b0.yaw + 1.5 + 1e-9; yaw += 0.75) for (let dx = b0.dx - 0.5; dx <= b0.dx + 0.5 + 1e-9; dx += 0.125) for (let dz = b0.dz - 0.5; dz <= b0.dz + 0.5 + 1e-9; dz += 0.125) tryAt(yaw, dx, dz);
    if (!(best.mad < zero.mad * 0.85)) best = { ...zero, yaw: 0, dx: 0, dz: 0 }; /* (less than 15% better: the ground's shape does not decide it, so nothing is moved) */
  }
  const decided = !flat && (best.dx !== 0 || best.dz !== 0 || best.yaw !== 0);
  return { yaw: best.yaw, dx: best.dx, dz: best.dz, dy: best.mid, mad: best.mad, sigma: 1.4826 * best.mad, decided, flat, used: idx.length, cx, cz, why: '' };
}
// each point's height above the lidar ground once lined up (metres; NaN off the map)
export function residuals(P, ref, fit) {
  const n = P.length / 3, out = new Float32Array(n), D = Math.PI / 180, c = Math.cos(fit.yaw * D), s = Math.sin(fit.yaw * D), cx = fit.cx || 0, cz = fit.cz || 0;
  for (let i = 0; i < n; i++) { const x = P[i * 3] - cx, z = P[i * 3 + 2] - cz; out[i] = P[i * 3 + 1] - mapAt(ref, cx + c * x - s * z + fit.dx, cz + s * x + c * z + fit.dz) - fit.dy; }
  return out;
}
// the smallest change that can be told apart, at 95%: from the phone, the map and how well this scan lined up
export function levelOfDetection(sigma, mapM = MAP_DEFAULT) {
  const fromParts = 1.96 * Math.sqrt(PHONE_M * PHONE_M + mapM * mapM), fromFit = Number.isFinite(sigma) ? 1.96 * sigma : 0;
  return Math.ceil(Math.max(fromParts, fromFit) * 100) / 100;
}
// the class of a point: 'off' (not on the map), 'plant', 'same', 'up' or 'down'
export function classOf(d, green, lod) { if (Number.isNaN(d)) return 'off'; if (green && d > lod) return 'plant'; return d > lod ? 'up' : d < -lod ? 'down' : 'same'; }
// colours in linear light (the view's), 3 a point
export function changeColours(res, col, lod) {
  const n = res.length, out = new Float32Array(n * 3), mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
  for (let i = 0; i < n; i++) { const d = res[i], k = classOf(d, greenAt(col, i), lod); let c;
    if (k === 'up' || k === 'down') { const t = Math.min(1, (Math.abs(d) - lod) / FULL_M); c = k === 'up' ? mix(LIN.gainLo, LIN.gainHi, t) : mix(LIN.lossLo, LIN.lossHi, t); }
    else c = LIN[k === 'off' ? 'off' : k];
    out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2]; }
  return out;
}
// the 50 cm squares: how much area and volume is higher and lower, and the biggest connected patches
export function changeCells(P, res, col, lod, cell = 0.5) {
  const n = P.length / 3; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { if (Number.isNaN(res[i])) continue; const x = P[i * 3], z = P[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const out = { cell, measured: 0, up: { cells: 0, area: 0, vol: 0, most: 0, patch: 0 }, down: { cells: 0, area: 0, vol: 0, most: 0, patch: 0 }, same: 0, plant: 0 };
  if (!(x1 >= x0)) return out;
  const W = Math.min(200, Math.floor((x1 - x0) / cell) + 1), H = Math.min(200, Math.floor((z1 - z0) / cell) + 1), lists = new Map(), plants = new Map();
  for (let i = 0; i < n; i++) { const d = res[i]; if (Number.isNaN(d)) continue; const ci = Math.min(W - 1, Math.floor((P[i * 3] - x0) / cell)), cj = Math.min(H - 1, Math.floor((P[i * 3 + 2] - z0) / cell)), k = cj * W + ci;
    if (greenAt(col, i) && d > lod) { plants.set(k, (plants.get(k) || 0) + 1); continue; }
    let l = lists.get(k); if (!l) lists.set(k, (l = [])); l.push(d); }
  const kind = new Int8Array(W * H), val = new Float32Array(W * H), A = cell * cell; /* (kind: 0 none, 1 same, 2 up, 3 down, 4 plant) */
  for (let k = 0; k < W * H; k++) { const l = lists.get(k) || [], p = plants.get(k) || 0; if (l.length + p < 3) continue; out.measured++;
    if (p > l.length) { kind[k] = 4; out.plant++; continue; }
    l.sort((a, b) => a - b); const m = l[l.length >> 1]; val[k] = m;
    if (m > lod) { kind[k] = 2; out.up.cells++; out.up.vol += m * A; out.up.most = Math.max(out.up.most, m); }
    else if (m < -lod) { kind[k] = 3; out.down.cells++; out.down.vol += -m * A; out.down.most = Math.max(out.down.most, -m); }
    else { kind[k] = 1; out.same++; } }
  for (const [want, o] of [[2, out.up], [3, out.down]]) { const done = new Uint8Array(W * H);
    for (let k = 0; k < W * H; k++) { if (done[k] || kind[k] !== want) continue; let size = 0; const st = [k]; done[k] = 1;
      while (st.length) { const q = st.pop(); size++; const qi = q % W, qj = (q / W) | 0;
        for (const [a, b] of [[qi + 1, qj], [qi - 1, qj], [qi, qj + 1], [qi, qj - 1]]) { if (a < 0 || b < 0 || a >= W || b >= H) continue; const r = b * W + a; if (!done[r] && kind[r] === want) { done[r] = 1; st.push(r); } } }
      o.patch = Math.max(o.patch, size * A); } }
  const r2 = (v) => Math.round(v * 100) / 100;
  for (const o of [out.up, out.down]) { o.area = r2(o.cells * A); o.vol = r2(o.vol); o.most = r2(o.most); o.patch = r2(o.patch); }
  return out;
}
// the whole comparison. viewPos: the scan's points in the view's frame; col: the camera's colours (0 to 255, 4 a point);
// ref: the map reference with the lidar heights in place of the terrain's; flight: { year, ql } from the USGS index, or null.
export function compareScan(viewPos, col, ref, flight) {
  const P = toMapFrame(viewPos, ref), fit = align(P, col, ref), mapM = (flight && MAP_M[flight.ql]) || MAP_DEFAULT;
  if (fit.why) return { ok: false, why: fit.why };
  const res = residuals(P, ref, fit), lod = levelOfDetection(fit.sigma, mapM), cells = changeCells(P, res, col, lod);
  let on = 0, plants = 0; for (let i = 0; i < res.length; i++) { if (Number.isNaN(res[i])) continue; on++; if (greenAt(col, i) && res[i] > lod) plants++; }
  const r2 = (v) => Math.round(v * 100) / 100, n = res.length;
  const summary = { ok: true, ref: 'USGS 3DEP lidar map', points: n, onMap: on, offMapPct: Math.round((100 * (n - on)) / Math.max(1, n)), plantPct: Math.round((100 * plants) / Math.max(1, on)),
    lod, spread: r2(fit.sigma), mapM, phoneM: PHONE_M, fit: { decided: fit.decided, flat: fit.flat, slid: r2(Math.hypot(fit.dx, fit.dz)), turned: fit.yaw, raised: r2(-fit.dy) },
    flight: flight ? { year: flight.year || null, ql: flight.ql || null } : null, cells };
  return { ok: true, res, summary };
}
// a sentence for the report, the headset's card and the saved scan's notes: counts only, never where (C3)
export function compareWords(s) {
  if (!s || !s.ok) return 'not compared' + (s && s.why ? ' (' + s.why + ')' : '');
  const cm = (m) => Math.round(m * 100) + ' cm', c = s.cells, fl = s.flight && s.flight.year ? 'flown ' + s.flight.year + (s.flight.ql ? ', ' + s.flight.ql : '') : 'flight year not known';
  return s.points + ' points against the USGS lidar map (' + fl + '); lined up to ' + cm(s.spread) + (s.fit.flat ? ' (flat ground: only raised or lowered)' : s.fit.decided ? ' (slid ' + s.fit.slid + ' m, turned ' + Math.abs(s.fit.turned) + ' degrees)' : ' (not moved sideways: the ground\'s shape did not decide it)')
    + '; changes over ' + cm(s.lod) + ' shown; higher: ' + c.up.area + ' m2 (' + c.up.vol + ' m3), lower: ' + c.down.area + ' m2 (' + c.down.vol + ' m3), no change: ' + c.same + ' of ' + c.measured + ' squares'
    + (s.plantPct ? '; plants left out ' + s.plantPct + '%' : '') + (s.offMapPct ? '; off the map ' + s.offMapPct + '%' : '');
}
// the USGS lidar index (WESM: when and how well each area was flown). The layer that holds it is found by its fields, so a
// renumbered service still works; anything that fails gives null (the flight year is then "not known").
export const INDEX = 'https://index.nationalmap.gov/arcgis/rest/services/3DEPElevationIndex/MapServer';
export function flightOf(features) {
  let best = null;
  for (const f of features || []) { const a = f.attributes || f, key = Object.keys(a), get = (re) => { const k = key.find((x) => re.test(x)); return k ? a[k] : null; };
    const end = get(/^collect_?end$/i) ?? get(/^collect_?start$/i), ql = get(/^ql$/i), t = typeof end === 'number' ? end : Date.parse(end || '');
    if (!Number.isFinite(t)) continue; const q = /(\d)/.exec(String(ql || ''));
    if (!best || t > best.t) best = { t, year: new Date(t).getUTCFullYear(), ql: q ? 'QL' + q[1] : null }; }
  return best ? { year: best.year, ql: best.ql } : null;
}
export async function lookupFlight(lat, lon, f = fetch) {
  try {
    const L = await (await f(INDEX + '/layers?f=json', { signal: AbortSignal.timeout(10000) })).json();
    const lay = (L.layers || []).find((l) => (l.fields || []).some((x) => /^collect_?end$/i.test(x.name))); if (!lay) return null;
    const q = INDEX + '/' + lay.id + '/query?geometry=' + lon.toFixed(5) + ',' + lat.toFixed(5) + '&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json';
    return flightOf((await (await f(q, { signal: AbortSignal.timeout(10000) })).json()).features);
  } catch (e) { return null; }
}
