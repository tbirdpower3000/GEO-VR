// GEO-VR's service worker (0.10.0): keeps the page and its pinned libraries on the phone, and serves map tiles that were
// saved on purpose (Settings > Offline), so a place works with no signal. Its scope is the page's own folder.
//  - the page's own files: the network first, so an update still arrives; the saved copy when there is no signal (or the
//    network is slower than 4 s and a copy exists). Old copies are deleted when a new version starts.
//  - three.js (pinned) and the hand finder (pinned): saved copy first; they never change under the same address.
//  - map tiles: a saved tile is used even with signal; a tile not saved goes to the network and is NOT kept here. Tiles are
//    only put in 'geo-tiles' by a pack being saved (src/packs.js), so storage grows only on purpose.
//  - Macrostrat's rock answers: the network first (4 s), then the last answer for the same address.
// It counts the tiles served from saved packs and from the network since the page last loaded, for the report. The count
// is kept in 'geo-meta' too, because the browser stops an idle worker and a restarted one would forget it. Two tabs of the
// page share one count. Safari's behaviour with the view's background threads is unverified (see PLAN.md).
const VERSION = '0.10.0'; /* (kept equal to src/main.js's: a check compares them) */
const SHELL = 'geo-shell-' + VERSION, PINNED = 'geo-pinned', TILES = 'geo-tiles', API = 'geo-api', META = 'geo-meta';
const isTile = (u) => /^https:\/\/(s3\.amazonaws\.com\/elevation-tiles-prod\/|tiles\.macrostrat\.org\/|basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/)/.test(u);
const isApi = (u) => /^https:\/\/macrostrat\.org\/api\//.test(u);
const isPinned = (u) => /^https:\/\/(cdn\.jsdelivr\.net\/npm\/(three@0\.178\.0|@mediapipe\/tasks-vision@[\d.]+)\/|storage\.googleapis\.com\/mediapipe-models\/)/.test(u);
// what is kept at install so the page opens with no signal after one visit (each one best effort: one missing file never stops the install)
const CORE = ['index.html', 'src/main.js', 'src/ui.js', 'src/packs.js', 'src/layers.js', 'src/draw-worker.js', 'src/tile-worker.js', 'src/hand-worker.js', 'src/barometer.js', 'src/wmm.js', 'src/arkit.js', 'src/dip.js', 'src/scan-worker.js', 'src/scans.js',
  'wasm/portal_core.wasm', 'demo/sites/sites.json', 'demo/sites/st-helens.png', 'demo/sites/grand-canyon.png', 'demo/sites/yosemite.png', 'assets/icon.svg', 'assets/icon-180.png',
  'assets/fonts/space-grotesk-latin-600-normal.woff2', 'assets/fonts/space-grotesk-latin-700-normal.woff2', 'assets/places/st-helens.jpg', 'assets/places/grand-canyon.jpg', 'assets/places/yosemite.jpg'];
const THREE = ['https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js', 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.core.min.js'];

self.addEventListener('install', (e) => { self.skipWaiting();
  e.waitUntil((async () => { const s = await caches.open(SHELL), p = await caches.open(PINNED);
    await Promise.all([...CORE.map((f) => s.add(new URL(f, self.registration.scope).href).catch(() => {})), ...THREE.map((u) => p.match(u).then((h) => h || p.add(u)).catch(() => {}))]); })()); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (/^geo-shell-/.test(k) && k !== SHELL) await caches.delete(k); await self.clients.claim(); })()); });

// ---------- the count ----------
let C = null, W = Promise.resolve();
const metaReq = () => new Request(self.registration.scope + '__counts');
async function counts() { if (!C) { try { const r = await (await caches.open(META)).match(metaReq()); C = r ? await r.json() : null; } catch (e) {} if (!C || typeof C.pack !== 'number') C = { pack: 0, net: 0 }; } return C; }
const keep = () => { W = W.then(async () => { try { await (await caches.open(META)).put(metaReq(), new Response(JSON.stringify(C), { headers: { 'Content-Type': 'application/json' } })); } catch (e) {} }); return W; };
async function bump(kind) { const c = await counts(); c[kind]++; return keep(); }
async function reset() { C = { pack: 0, net: 0 }; return keep(); }
self.addEventListener('message', (e) => { if (e.data && e.data.ask === 'counts') e.waitUntil(counts().then((c) => { const m = { counts: { pack: c.pack, net: c.net } }; if (e.ports && e.ports[0]) e.ports[0].postMessage(m); else if (e.source) e.source.postMessage(m); })); });

// ---------- the ways of answering ----------
const withTimeout = (p, ms) => new Promise((ok, bad) => { const t = setTimeout(() => bad(new Error('slow')), ms); p.then((v) => { clearTimeout(t); ok(v); }, (er) => { clearTimeout(t); bad(er); }); });
async function tile(e, r) { const hit = await (await caches.open(TILES)).match(r.url); if (hit) { e.waitUntil(bump('pack')); return hit; } const res = await fetch(r); e.waitUntil(bump('net')); return res; } /* (only tiles that came: a failed ask with no signal is not counted) */
async function api(e, r) { const c = await caches.open(API), key = r.url;
  try { const res = await withTimeout(fetch(r), 4000); if (res.ok) { c.put(key, res.clone()).then(async () => { const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 100))) await c.delete(k); }).catch(() => {}); } return res; }
  catch (er) { const hit = await c.match(key); if (hit) return hit; throw er; } }
async function pinned(r) { const c = await caches.open(PINNED), hit = await c.match(r.url); if (hit) return hit; const res = await fetch(r); if (res.ok) c.put(r.url, res.clone()).catch(() => {}); return res; }
async function shell(e, r) { const c = await caches.open(SHELL), u = new URL(r.url); u.search = ''; const key = u.href, hit = await c.match(key);
  const net = fetch(r).then((res) => { if (res.ok && res.type === 'basic') c.put(key, res.clone()).catch(() => {}); return res; });
  if (!hit) return net; /* (nothing kept yet: the network is all there is) */
  e.waitUntil(net.catch(() => {})); /* (a slow network keeps going in the background and refreshes the copy) */
  try { return await withTimeout(net, 4000); } catch (er) { return hit; } }
self.addEventListener('fetch', (e) => { const r = e.request; if (r.method !== 'GET') return; const u = r.url;
  if (isTile(u)) return e.respondWith(tile(e, r));
  if (isApi(u)) return e.respondWith(api(e, r));
  if (isPinned(u)) return e.respondWith(pinned(r));
  if (u.startsWith(self.registration.scope)) { if (r.mode === 'navigate') e.waitUntil(reset()); return e.respondWith(shell(e, r)); } });
