// Offline map packs (0.10.0). A pack is the map tiles of one place, saved on the phone on purpose (Settings > Offline) so the
// place works with no signal: the place's own terrain, each ticked layer at the zoom the viewer asks for it, and "detail
// round the middle": zoom-15 elevation tiles over a square (1, 3 or 5 km) with each ticked layer at the detail zoom over the
// same square. The service worker (sw.js) serves them; this page module plans, saves and deletes them. Saving runs here, on
// the start page, never in the viewer. The pack list is kept in this phone's own storage (localStorage 'geoPacks'); each
// pack's address list is kept in Cache Storage (cache 'geo-packs'), since it can be long. No position is ever written to the
// repository; a saved "Where I am" pack is named by the day, never by where it is.
import { LAYERS, drapePlan } from './layers.js';
export const ELEV = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'; /* (the same address src/draw-worker.js asks for) */
const TILES = 'geo-tiles', LISTS = 'geo-packs', DETAIL_Z = 15, SIZES = { elev12: 90e3, elev15: 60e3, imagery: 25e3, geology: 15e3 };
const D = Math.PI / 180;
export const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof caches !== 'undefined' && !(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'ios');
const mercator = (lat, lon, z) => { const n = 2 ** z, la = lat * D; return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n }; };
const latOf = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / D;

// The place's own 3 x 3 tile frame: a bundled place from its "tiles" text ("12/656-658/1453-1455"), Where I am from the fix
// (the same sum as src/draw-worker.js's hereJob). place: { key, name?, tiles? , fix?: { lat, lon } }
export function frameOf(place) {
  if (place.key === 'here') { if (!place.fix) return null; const m = mercator(place.fix.lat, place.fix.lon, 12); return { z: 12, x0: Math.floor(m.x) - 1, y0: Math.floor(m.y) - 1, own: false }; }
  const t = /^(\d+)\/(\d+)-\d+\/(\d+)-\d+$/.exec(place.tiles || ''); return t ? { z: +t[1], x0: +t[2], y0: +t[3], own: true } : null; /* (own: the place's picture is a page file, not tiles) */
}
// The addresses a pack of this place holds. opts: { layers: ['imagery', 'geology'], detailKm: 0 | 1 | 3 | 5 }.
// Returns { urls, parts: { elevation, imagery, geology, detail }, bytes } (bytes is an estimate from typical sizes).
export function planPack(place, opts) {
  const fr = frameOf(place), set = new Set(), parts = { elevation: 0, imagery: 0, geology: 0, detail: 0 }, ids = (opts.layers || []).filter((id) => LAYERS[id]); let bytes = 0;
  if (!fr) return { urls: [], parts, bytes: 0 };
  const add = (u, kind, part) => { if (set.has(u)) return; set.add(u); parts[part]++; bytes += SIZES[kind]; };
  if (!fr.own) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) add(ELEV + fr.z + '/' + (fr.x0 + i) + '/' + (fr.y0 + j) + '.png', 'elev12', 'elevation');
  for (const id of ids) for (const t of drapePlan(LAYERS[id], { z: fr.z, x0: fr.x0, y0: fr.y0, n: 3 }, fr.z + 1).tiles) add(t[0], id, id);
  const km = +opts.detailKm || 0;
  if (km > 0) { // the square round the middle, in zoom-15 tile units
    const c = place.key === 'here' ? mercator(place.fix.lat, place.fix.lon, DETAIL_Z) : { x: (fr.x0 + 1.5) * 2 ** (DETAIL_Z - fr.z), y: (fr.y0 + 1.5) * 2 ** (DETAIL_Z - fr.z) };
    const tileM = (40075016.686 * Math.cos(latOf(c.y, DETAIL_Z) * D)) / 2 ** DETAIL_Z, h = (km * 1000) / 2 / tileM;
    const ax = Math.floor(c.x - h), bx = Math.floor(c.x + h), ay = Math.floor(c.y - h), by = Math.floor(c.y + h);
    // a patch is the 3 x 3 tiles round the tile you pinch on (src/draw-worker.js's buildPatch), so every pinch in the square is covered
    for (let y = ay - 1; y <= by + 1; y++) for (let x = ax - 1; x <= bx + 1; x++) add(ELEV + DETAIL_Z + '/' + x + '/' + y + '.png', 'elev15', 'detail');
    for (const id of ids) for (let cy = ay; cy <= by; cy++) for (let cx = ax; cx <= bx; cx++)
      for (const t of drapePlan(LAYERS[id], { z: DETAIL_Z, x0: cx - 1, y0: cy - 1, n: 3 }, DETAIL_Z + 1).tiles) add(t[0], id, 'detail');
  }
  return { urls: [...set], parts, bytes };
}
export const mb = (b) => b < 1e6 ? '< 1 MB' : b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB';

// ---------- the list ----------
export function listPacks() { try { const v = JSON.parse(localStorage.getItem('geoPacks') || '[]'); return Array.isArray(v) ? v.filter((p) => p && p.key) : []; } catch (e) { return []; } }
const setList = (l) => { try { localStorage.setItem('geoPacks', JSON.stringify(l)); } catch (e) {} };
const listKey = (k) => new Request(location.origin + '/__pack/' + encodeURIComponent(k));
async function addressesOf(k) { try { const r = await (await caches.open(LISTS)).match(listKey(k)); return r ? await r.json() : []; } catch (e) { return []; } }
// remove addresses from the tile cache, except any another pack still holds
async function dropTiles(urls, exceptKey) { const keepers = new Set(); for (const p of listPacks()) if (p.key !== exceptKey) for (const u of await addressesOf(p.key)) keepers.add(u);
  const c = await caches.open(TILES); let n = 0; for (const u of urls) if (!keepers.has(u) && await c.delete(u)) n++; return n; }
export async function deletePack(key) { const urls = await addressesOf(key); await dropTiles(urls, key); await (await caches.open(LISTS)).delete(listKey(key)); setList(listPacks().filter((p) => p.key !== key)); }
export async function storageInfo() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, free: Math.max(0, (e.quota || 0) - (e.usage || 0)) }; } catch (e) { return null; } }

// ---------- saving ----------
// Fetches 6 at a time into the tile cache. A failed tile is tried once more, then counted. onProgress({ done, total, failed }).
// signal: an AbortSignal; stopping takes back the tiles this run added. Resolves with the pack's entry (or null if stopped).
export async function savePack(place, opts, onProgress, signal) {
  const plan = planPack(place, opts), urls = plan.urls, c = await caches.open(TILES), key = place.key === 'here' ? 'here' : place.key;
  const name = place.key === 'here' ? 'Where I am, ' + new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : (place.name || key).split(',')[0];
  if (!listPacks().length && navigator.storage && navigator.storage.persist && !localStorage.getItem('geoPersist')) { try { localStorage.setItem('geoPersist', '1'); navigator.storage.persist(); } catch (e) {} } /* (asked once, for the first pack) */
  let done = 0, failed = 0, bytes = 0, next = 0; const added = [];
  const one = async (u) => { for (let t = 0; t < 2; t++) { if (signal && signal.aborted) return; try { if (await c.match(u)) return 'had'; const r = await fetch(u, { signal }); if (!r.ok) continue; const b = await r.blob();
        await c.put(u, new Response(b, { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || b.type || 'application/octet-stream' } })); added.push(u); bytes += b.size; return 'ok'; } catch (e) { if (signal && signal.aborted) return; } } failed++; };
  const lane = async () => { while (next < urls.length && !(signal && signal.aborted)) { const u = urls[next++]; await one(u); done++; onProgress && onProgress({ done, total: urls.length, failed }); } };
  onProgress && onProgress({ done: 0, total: urls.length, failed: 0 });
  await Promise.all(Array.from({ length: 6 }, lane));
  if (signal && signal.aborted) { await dropTiles(added, null); return null; }
  const old = await addressesOf(key), all = [...new Set([...old, ...urls])]; /* (a place saved again keeps what it held before) */
  await (await caches.open(LISTS)).put(listKey(key), new Response(JSON.stringify(all), { headers: { 'Content-Type': 'application/json' } }));
  const prev = listPacks().find((p) => p.key === key), entry = { key, name, when: Date.now(), tiles: urls.length - failed, bytes: bytes + (prev ? prev.bytes : 0), failed, layers: (opts.layers || []).filter((id) => LAYERS[id]), detailKm: +opts.detailKm || 0 };
  setList([...listPacks().filter((p) => p.key !== key), entry]); return entry;
}
// ---------- the service worker's count ----------
export async function swCounts() { if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return null;
  return new Promise((ok) => { const ch = new MessageChannel(), t = setTimeout(() => ok(null), 1500); ch.port1.onmessage = (e) => { clearTimeout(t); ok(e.data && e.data.counts || null); }; navigator.serviceWorker.controller.postMessage({ ask: 'counts' }, [ch.port2]); }); }
// the report's line
export function offlineLine(counts, inApp) { const l = listPacks(), tot = l.reduce((s, p) => s + (p.bytes || 0), 0);
  if (inApp) return 'Offline: not available in the app yet';
  return 'Offline: ' + (l.length ? l.length + (l.length === 1 ? ' place' : ' places') + ' saved (' + mb(tot) + ')' : 'no places saved') + '; ' + (counts ? 'this run ' + counts.pack + ' tiles from saved packs, ' + counts.net + ' from the network' : 'the service worker is not running'); }
