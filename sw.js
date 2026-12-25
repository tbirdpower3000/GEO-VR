// GEO-VR's service worker (0.8.3): keeps the page and its pinned libraries on the phone, and serves map tiles that were
// saved on purpose (Settings > Offline), so a place works with no signal. Its scope is the page's own folder.
//  - the page's own files: the network first, so an update still arrives; the saved copy when there is no signal (or the
//    network is slower than 4 s and a copy exists). Old copies are deleted when a new version starts.
//  - three.js (pinned) and the hand finder (pinned): saved copy first; they never change under the same address.
//  - map tiles: a saved tile is used even with signal; a tile not saved goes to the network and is NOT kept here. Tiles are
//    only put in 'geo-tiles' by a pack being saved (src/packs.js), so storage grows only on purpose.
//  - Macrostrat's rock answers: the network first (4 s), then the last answer for the same address.
// The tile thread (src/tile-worker.js) reads saved tiles itself first and counts them for the report, so packs also work where
// no service worker runs (the iPhone app); this worker's own part is keeping the page for opening with no signal.
// The version comes from this worker's own address (src/main.js registers 'sw.js?v=' + its VERSION), so it is written in
// one place only and pull requests do not clash on it here.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const SHELL = 'geo-shell-' + VERSION, PINNED = 'geo-pinned', TILES = 'geo-tiles', API = 'geo-api';
const isTile = (u) => /^https:\/\/(s3\.amazonaws\.com\/elevation-tiles-prod\/|tiles\.macrostrat\.org\/|basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/)/.test(u);
const isApi = (u) => /^https:\/\/macrostrat\.org\/api\//.test(u);
const isPinned = (u) => /^https:\/\/(cdn\.jsdelivr\.net\/npm\/(three@0\.178\.0|@mediapipe\/tasks-vision@[\d.]+)\/|storage\.googleapis\.com\/mediapipe-models\/)/.test(u);
// what is kept at install (every file in src/: a check compares them) so the page opens with no signal after one visit (each one best effort: one missing file never stops the install)
const CORE = [ /* (one file a line, src/ in a-z order: a new file is one new line, so two pull requests rarely clash here) */
  'index.html',
  'src/aircraft-std.js',
  'src/arkit.js',
  'src/barometer.js',
  'src/city-ui.js',
  'src/city3d.js',
  'src/compare.js',
  'src/deeptime.js',
  'src/device.js',
  'src/dip.js',
  'src/drone-file.js',
  'src/drone.js',
  'src/drone-page.js',
  'src/drones.js',
  'src/scope-page.js',
  'src/draw-worker.js',
  'src/view/balloon-drop.js',
  'src/view/compare-card.js',
  'src/view/deep-time.js',
  'src/view/drone.js',
  'src/view/flight-warn.js',
  'src/view/guide-card.js',
  'src/view/hand-moves.js',
  'src/view/hand.js',
  'src/view/hud.js',
  'src/view/jet-plane.js',
  'src/view/lenses.js',
  'src/view/moon-landing.js',
  'src/view/note-pins.js',
  'src/view/panels.js',
  'src/view/pass-through.js',
  'src/view/microscope.js',
  'src/view/quakes.js',
  'src/view/ring-run.js',
  'src/view/rock-lens.js',
  'src/view/scan.js',
  'src/view/sextant.js',
  'src/view/sources-card.js',
  'src/view/state.js',
  'src/view/xr-eyes.js',
  'src/view/xr-hands.js',
  'src/xr.js',
  'src/view/tools-ring.js',
  'src/flight.js',
  'src/gestures.js',
  'src/glb-mesh.js',
  'src/globe.js',
  'src/guide.js',
  'src/hab/atmosphere.js',
  'src/hab/balloon.js',
  'src/hab/bays.js',
  'src/hab/glider.js',
  'src/hab/mission.js',
  'src/hab/drop.js',
  'src/hab/winds.js',
  'src/hand-worker.js',
  'src/hud-kit.js',
  'src/lag.js',
  'src/lander.js',
  'src/layers.js',
  'src/link.js',
  'src/lod.js',
  'src/looks.js',
  'src/main.js',
  'src/mesh-std.js',
  'src/native-photos.js',
  'src/native-geo.js',
  'src/native-view.js',
  'src/notes.js',
  'src/packs.js',
  'src/pad-nav.js',
  'src/padmap.js',
  'src/pass-cam.js',
  'src/microscope.js',
  'src/microscope-ui.js',
  'src/pc.js',
  'src/peaks.js',
  'src/quakes.js',
  'src/ring-run.js',
  'src/rock-fake.js',
  'src/rock-fuse.js',
  'src/rock-worker.js',
  'src/rock.js',
  'src/scan-worker.js',
  'src/scans.js',
  'src/sky.js',
  'src/sound.js',
  'src/sources-ui.js',
  'src/sources.js',
  'src/standing.js',
  'src/stream.js',
  'src/tiff.js',
  'src/tile-worker.js',
  'src/tour.js',
  'src/ui.js',
  'src/under.js',
  'src/vendor/3d-tiles.js',
  'src/vendor/astronomy.js',
  'src/vsmap.js',
  'src/weather.js',
  'src/wmm.js',
  'rock.html',
  'drones.html',
  'scope.html',
  'wasm/portal_core.wasm',
  'demo/sites/sites.json',
  'demo/sites/st-helens.png',
  'demo/sites/grand-canyon.png',
  'demo/sites/yosemite.png',
  'demo/sites/st-helens-peaks.json',
  'demo/sites/grand-canyon-peaks.json',
  'demo/sites/yosemite-peaks.json',
  'assets/icon.svg',
  'assets/icon-180.png',
  'assets/fonts/space-grotesk-latin-600-normal.woff2',
  'assets/fonts/space-grotesk-latin-700-normal.woff2',
  'assets/places/st-helens.jpg',
  'assets/places/grand-canyon.jpg',
  'assets/places/yosemite.jpg',
  'assets/places/earth.jpg',
  'assets/sky/stars.bin',
  'assets/sky/constellations.json',
  'assets/models/f104.glb',
  'assets/models/f104.json',
  'assets/models/hab-glider.json',
  'assets/models/lm5.glb',
  'assets/models/lm5.json',
];
const THREE = ['https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js', 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.core.min.js'];

self.addEventListener('install', (e) => { self.skipWaiting();
  e.waitUntil((async () => { const s = await caches.open(SHELL), p = await caches.open(PINNED);
    await Promise.all([...CORE.map((f) => s.add(new URL(f, self.registration.scope).href).catch(() => {})), ...THREE.map((u) => p.match(u).then((h) => h || p.add(u)).catch(() => {}))]); })()); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (/^geo-shell-/.test(k) && k !== SHELL) await caches.delete(k); await self.clients.claim(); })()); });

// ---------- the ways of answering ----------
const withTimeout = (p, ms) => new Promise((ok, bad) => { const t = setTimeout(() => bad(new Error('slow')), ms); p.then((v) => { clearTimeout(t); ok(v); }, (er) => { clearTimeout(t); bad(er); }); });
async function tile(e, r) { const hit = await (await caches.open(TILES)).match(r.url); return hit || fetch(r); }
async function api(e, r) { const c = await caches.open(API), key = r.url;
  try { const res = await withTimeout(fetch(r), 4000); if (res.ok) { c.put(key, res.clone()).then(async () => { const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 100))) await c.delete(k); }).catch(() => {}); } return res; }
  catch (er) { const hit = await c.match(key); if (hit) return hit; throw er; } }
async function pinned(r) { const c = await caches.open(PINNED), hit = await c.match(r.url); if (hit) return hit; const res = await fetch(r); if (res.ok) c.put(r.url, res.clone()).catch(() => {}); return res; }
// One page load uses one source: when the page itself (the navigation) had to come from the saved copy, its files come from the
// saved copy too for the next 60 s, and when it came from the network they wait for the network (the saved copy only if the
// network fails), so a load never mixes an old file with a new one.
let shellMode = '', shellUntil = 0;
async function shell(e, r) { const c = await caches.open(SHELL), u = new URL(r.url); u.search = ''; if (u.pathname.endsWith('/')) u.pathname += 'index.html'; /* (the folder's own address is index.html) */
  const key = u.href, hit = await c.match(key), nav = r.mode === 'navigate', mode = !nav && Date.now() < shellUntil ? shellMode : '';
  if (mode === 'saved' && hit) return hit;
  const net = fetch(r).then((res) => { if (res.ok && res.type === 'basic') c.put(key, res.clone()).catch(() => {}); return res; });
  if (!hit) return net; /* (nothing kept yet: the network is all there is) */
  e.waitUntil(net.catch(() => {})); /* (a slow network keeps going in the background and refreshes the copy) */
  if (mode === 'net') { try { return await net; } catch (er) { return hit; } }
  let res, from = 'net'; try { res = await withTimeout(net, 4000); } catch (er) { res = hit; from = 'saved'; }
  if (nav) { shellMode = from; shellUntil = Date.now() + 60000; } return res; }
self.addEventListener('fetch', (e) => { const r = e.request; if (r.method !== 'GET') return; const u = r.url;
  if (isTile(u)) return e.respondWith(tile(e, r));
  if (isApi(u)) return e.respondWith(api(e, r));
  if (isPinned(u)) return e.respondWith(pinned(r));
  if (u.startsWith(self.registration.scope)) return e.respondWith(shell(e, r)); });
