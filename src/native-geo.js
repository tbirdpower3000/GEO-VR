// (0.11.22, app 9, Brian 8 Dec: "can we add in all the features from the web app to version 9") Earthquakes, peak
// names and the distance rings in the Swift view, sent through app 9's ways in (src/native-view.js), so no new app.
// For each place the page asks for what the web view shows (src/quakes.js: USGS's catalogue, the past 30 days,
// magnitude 1.5 and up, as the Map layers switch says; src/peaks.js: OpenStreetMap's named peaks), makes the peaks'
// name labels as pictures, and sends the app the labels (hidden) and a short list of where things are, as fractions of
// the place's ground (never a latitude or longitude). One hook (below, run by the app every picture) places them on the
// ground the app has drawn, with nativeGround:
//   - quakes, in every mode: a dot over each epicentre; size by magnitude (under 2.5, 2.5 to 4.5, 4.5 and up), colour by
//     age as on the web (ember the past day, light sandstone the past week, muted before);
//   - peak names, standing at full size (A): the 14 highest named peaks, each label as wide as a tenth of its distance;
//   - distance rings, standing: 1, 2, 5 and 10 km round where you stand, with their labels a little right of your look.
// Where each comes from, how far off it can be and where to correct it: the result's own line (and src/sources.js).
import { quakesFor, QUAKE_DAYS, QUAKE_MIN } from './quakes.js';
import { peaksFor } from './peaks.js';
import { parseTiles } from './native-photos.js';

export const GEO_SOURCES = 'Quakes: USGS ComCat (public domain; past ' + QUAKE_DAYS + ' days, magnitude ' + QUAKE_MIN + ' and up; where each started is right to within about 1 to 5 km; corrections: earthquake.usgs.gov/contactus). Peak names: (c) OpenStreetMap contributors, ODbL (usually within tens of metres; edit at openstreetmap.org)';
const PEAKS_MAX = 14, RINGS = [1000, 2000, 5000, 10000];

// a place's edges in degrees from its tiles, and the spot's place across its ground (0 to 1, west to east, north to south)
export function placeBox(tiles) {
  const t = parseTiles(tiles); if (!t) return null;
  const n = 2 ** t.z, lon = (x) => (x / n) * 360 - 180, lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const box = { n: lat(t.y0), s: lat(t.y1 + 1), w: lon(t.x0), e: lon(t.x1 + 1) };
  box.uv = (la, lo) => { const r = (la * Math.PI) / 180, mx = ((lo + 180) / 360) * n, my = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
    return [(mx - t.x0) / (t.x1 - t.x0 + 1), (my - t.y0) / (t.y1 - t.y0 + 1)]; };
  return box;
}

// a label as a PNG (base64) in the app's card look: dark glass, a sandstone dot, the name and a smaller line
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export async function labelPic(name, sub) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const W = 512, H = 128, c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  g.font = '600 46px system-ui, -apple-system, sans-serif'; const nameW = g.measureText(name).width;
  g.font = '400 30px system-ui, -apple-system, sans-serif'; const subW = sub ? g.measureText(sub).width : 0;
  const w = Math.min(W - 4, Math.max(nameW, subW) + 76), x0 = (W - w) / 2, r = 22;
  g.beginPath(); g.moveTo(x0 + r, 4); g.arcTo(x0 + w, 4, x0 + w, H - 4, r); g.arcTo(x0 + w, H - 4, x0, H - 4, r); g.arcTo(x0, H - 4, x0, 4, r); g.arcTo(x0, 4, x0 + w, 4, r); g.closePath();
  g.fillStyle = 'rgba(28,24,20,0.94)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(226,173,126,0.55)'; g.stroke();
  g.fillStyle = '#C9854A'; g.beginPath(); g.arc(x0 + 30, sub ? 46 : H / 2, 9, 0, Math.PI * 2); g.fill();
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = '600 46px system-ui, -apple-system, sans-serif'; g.fillStyle = '#F0EBE4'; g.fillText(name, x0 + 52, sub ? 46 : H / 2, w - 64);
  if (sub) { g.font = '400 30px system-ui, -apple-system, sans-serif'; g.fillStyle = '#B8AFA4'; g.fillText(sub, x0 + 52, 92, w - 64); }
  const blob = await c.convertToBlob({ type: 'image/png' });
  return b64(new Uint8Array(await blob.arrayBuffer()));
}
// a flat square for a label, 1 wide and a quarter high, its foot at the middle of its lower edge
const quad = (id, tex, more) => ({ op: 'add', id, kind: 'mesh', pos: [-0.5, 0, 0, 0.5, 0, 0, 0.5, 0.25, 0, -0.5, 0.25, 0], uv: [0, 1, 1, 1, 1, 0, 0, 0], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
  idx: [0, 1, 2, 0, 2, 3], tex, space: 'world', face: true, unlit: true, show: false, ...more });

const quakesOn = () => { try { const v = JSON.parse(localStorage.getItem('geoLayers') || '{}') || {}; return v.quakes !== false; } catch (e) { return true; } };

// one place's ops: { ops, quakes, peaks, quakeErr, peakFrom }. first: the ring labels go with it (once).
export async function geoFor(place, index, first = false) {
  const box = placeBox(place.tiles), ops = [], out = { quakes: 0, peaks: 0, quakesOn: quakesOn(), peakFrom: 'none' };
  if (!box) return { ...out, ops };
  if (first) for (let k = 0; k < RINGS.length; k++) { const t = await labelPic(RINGS[k] / 1000 + ' km', ''); if (t) ops.push(quad('gr' + k, t)); }
  const area = { key: place.key, n: box.n, s: box.s, e: box.e, w: box.w };
  const [q, p] = await Promise.all([out.quakesOn ? quakesFor(place.key, area).catch(() => null) : null, peaksFor(area).catch(() => null)]);
  const now = Date.now(), inside = ([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1;
  const quakes = ((q && q.list) || []).map((x) => [...box.uv(x.lat, x.lon), +x.mag.toFixed(1), now - x.t < 864e5 ? 0 : now - x.t < 7 * 864e5 ? 1 : 2]).filter(inside);
  if (q && q.failed) out.quakeErr = q.err;
  out.quakes = quakes.length;
  const list = ((p && p.list) || []).filter((x) => x.name && x.lat <= box.n && x.lat >= box.s && x.lon >= box.w && x.lon <= box.e)
    .sort((a, b) => (b.ele ?? -1e9) - (a.ele ?? -1e9)).slice(0, PEAKS_MAX);
  const peaks = [];
  for (let k = 0; k < list.length; k++) { const x = list[k], id = 'gp' + index + '_' + k, t = await labelPic(x.name, x.ele != null ? x.ele.toLocaleString('en-US') + ' m' : 'Peak');
    if (!t) continue; ops.push(quad(id, t)); peaks.push([id, ...box.uv(x.lat, x.lon)]); }
  out.peaks = peaks.length; out.peakFrom = p ? p.from : 'none';
  ops.push({ op: 'tell', data: { geo: index, quakes, peaks } });
  return { ...out, ops };
}

// The hook (plain script, run by the app in JavaScriptCore every picture; see app/README.md, "the ways in")
export const GEO_HOOK = `
const G = {}, RINGS = ${JSON.stringify(RINGS)}, AGE = [[0.94, 0.52, 0.4], [0.89, 0.68, 0.49], [0.58, 0.54, 0.49]], SIZE = [5, 8, 12];
let cur = -1, built = -1, made = [], wait = 0, lastStand = null, standOn = false, note = '';
const ok = (v) => typeof v === 'number' && v === v;
const M = (w, x, y, z) => [w, 0, 0, 0, 0, w, 0, 0, 0, 0, w, 0, x, y, z, 1];
function quakeOps(d, size) {
  const ops = [], groups = {};
  for (const q of d.quakes) { const x = (q[0] - 0.5) * size, z = (q[1] - 0.5) * size, g = nativeGround(x, z); if (!ok(g)) continue;
    const k = (q[2] < 2.5 ? 0 : q[2] < 4.5 ? 1 : 2) + '_' + q[3]; (groups[k] = groups[k] || []).push(x, g + size * 0.002, z); }
  for (const k in groups) { const [s, a] = k.split('_').map(Number), id = 'gq' + k; made.push(id);
    ops.push({ op: 'add', id, kind: 'points', pos: groups[k], rgb: AGE[a], size: SIZE[s], space: 'world', unlit: true }); }
  return ops;
}
function hideStand(ops) { const d = G[cur]; if (d) for (const p of d.peaks) ops.push({ op: 'set', id: p[0], show: false });
  for (let k = 0; k < RINGS.length; k++) ops.push({ op: 'set', id: 'gr' + k, show: false }); ops.push({ op: 'set', id: 'grings', show: false }); }
function ringOps(ex, ez, size) {
  const pos = [], N = 96;
  for (const R of RINGS) for (let i = 0; i < N; i++) { const a0 = (i / N) * 6.2832, a1 = ((i + 1) / N) * 6.2832;
    const x0 = ex + Math.sin(a0) * R, z0 = ez + Math.cos(a0) * R, x1 = ex + Math.sin(a1) * R, z1 = ez + Math.cos(a1) * R, g0 = nativeGround(x0, z0), g1 = nativeGround(x1, z1);
    if (ok(g0) && ok(g1)) pos.push(x0, g0 + 4, z0, x1, g1 + 4, z1); }
  return pos.length ? [{ op: 'add', id: 'grings', kind: 'lines', pos, rgb: [0.89, 0.68, 0.49], space: 'world', unlit: true }] : [{ op: 'remove', id: 'grings' }];
}
nativeHook({
  message(m) { if (m && m.geo != null) G[m.geo] = m; if (m && m.event === 'place') { cur = m.index; built = -1; } },
  step(dt, s, emit) {
    const size = s.ground && s.ground.size; if (cur < 0 || !size) return;
    const d = G[cur], ops = [];
    if (d && built !== cur) { for (const id of made) ops.push({ op: 'remove', id }); made = []; for (const k in G) if (+k !== cur) for (const p of G[k].peaks) ops.push({ op: 'set', id: p[0], show: false });
      ops.push(...quakeOps(d, size)); built = cur; lastStand = null; if (d.quakes.length) emit({ op: 'count', key: 'places with quakes drawn' }); }
    const standing = s.mode === 'stand' && Array.isArray(s.stand);
    if (!standing) { if (standOn) { hideStand(ops); standOn = false; } return ops; }
    if (!standOn) { standOn = true; wait = 0; emit({ op: 'count', key: 'stands with names and rings' }); }
    wait -= dt; if (wait > 0) return ops; wait = 0.25;
    const ex = s.stand[0], ey = s.stand[1], ez = s.stand[2];
    if (!lastStand || Math.hypot(ex - lastStand[0], ez - lastStand[1]) > 50) { ops.push(...ringOps(ex, ez, size)); lastStand = [ex, ez]; }
    if (d) for (const p of d.peaks) { const x = (p[1] - 0.5) * size, z = (p[2] - 0.5) * size, g = nativeGround(x, z), dist = Math.hypot(x - ex, z - ez);
      if (!ok(g) || dist < 400) { ops.push({ op: 'set', id: p[0], show: false }); continue; }
      const w = Math.max(60, Math.hypot(dist, g - ey) * 0.1); ops.push({ op: 'set', id: p[0], show: true, m: M(w, x, g + w * 0.12 + 20, z) }); }
    const h = s.head || [1, 0, 0, 0, 1, 0, 0, 0, 1]; let fx = -h[6], fz = -h[8], fl = Math.hypot(fx, fz); if (fl < 1e-3) { fx = 0; fz = -1; fl = 1; } fx /= fl; fz /= fl;
    for (let k = 0; k < RINGS.length; k++) { const a = (12 + 9 * k) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
      const dx = fx * c - fz * sn, dz = fz * c + fx * sn, R = RINGS[k], x = ex + dx * R, z = ez + dz * R, g = nativeGround(x, z), w = R * 0.08;
      ops.push(ok(g) ? { op: 'set', id: 'gr' + k, show: true, m: M(w, x, g + w * 0.1, z) } : { op: 'set', id: 'gr' + k, show: false }); }
    return ops;
  },
});`;
