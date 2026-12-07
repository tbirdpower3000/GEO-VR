// (0.9.1) Buildings and city 3D: an optional, online-only layer of 3D Tiles (the open format Cesium made), drawn by NASA
// JPL's loader for three.js (3d-tiles-renderer, src/vendor/3d-tiles.js) in the view's own thread, with the view's own
// three.js. It is off unless switched on in Settings, and it needs the person's own key, which stays on the device.
// The loader is only fetched when the layer is first switched on, so the app is the same without it.
//
// Sources: 'osm'        Cesium OSM Buildings (Cesium ion asset 96188), with a Cesium ion key
//          'google-ion' Google Photorealistic 3D Tiles through Cesium ion (asset 2275207), with a Cesium ion key
//          'google'     Google Photorealistic 3D Tiles straight from Google's Map Tiles API, with a Google Maps key
//          'scans'      (the iPhone app) the person's own saved LiDAR scans, each set where it was made, made into a
//                       3D Tiles set on the phone itself: nothing is sent anywhere
//
// Placing: the globe is turned so the middle of the place is flat at 0, north -z and east +x, as the terrain is. The
// tiles' heights are above the ellipsoid, the terrain's above sea level; the two differ by tens of metres (the geoid).
// So the gap is measured: for each piece that comes in, its lowest point is compared with the terrain's height under
// it, and the middle of those gaps is taken off (from the first piece, refined as up to 9 come). Only what lies inside the place is drawn (four clipping
// planes), so the globe beyond its edge never shows.
const ION_ASSET = { osm: 96188, 'google-ion': 2275207 };
export const CITY_SOURCES = { osm: 'Cesium OSM Buildings', 'google-ion': 'Google 3D through Cesium ion', google: 'Google 3D', scans: 'My scans' };
const LIB = new URL('./vendor/3d-tiles.js', import.meta.url).href;

export function makeCity3d(THREE, h) { /* h: { world, scene(), hAt(x, z), xz(lat, lon) -> { x, z }, frame() -> { lat, lon, size, base } | null, hint(title, line) } */
  let lib = null, tiles = null, want = { on: false, source: 'osm', key: '' }, sig = '', err = '', state = 'off';
  const clip = new THREE.ClippingGroup(); clip.visible = false; h.world.add(clip);
  const turn = new THREE.Group(); turn.rotation.y = Math.PI; clip.add(turn); /* (the loader's own east is -x and north +z: turned half round, they are the terrain's; the lift is set here too, as the loader sets its own group's place) */
  /* (Cesium OSM Buildings are plain lit shapes; Google's are photos, drawn unlit. The lights are in the scene only while
     the layer is on, so nothing else changes when it is off) */
  const lights = [new THREE.HemisphereLight(0xdfe8ee, 0x3a3a34, 2.2), new THREE.DirectionalLight(0xffffff, 1.6)]; lights[1].position.set(0.4, 1, 0.3);
  const planes = [0, 1, 2, 3].map(() => new THREE.Plane()); clip.clippingPlanes = planes;
  const gaps = [], v = new THREE.Vector3(), m4 = new THREE.Matrix4(), inv = new THREE.Matrix4();
  let lift = 0, liftSet = false, shown = 0, loaded = 0, failed = 0, credits = '', creditSaid = '', scanList = null, scanUrls = [], tLoad = 0, firstMs = 0;
  const stats = () => ({ drawn: !!(tiles && tiles.group.visible), on: want.on, source: want.on ? want.source : '', state: state === 'asking' && !standing ? 'waits until you stand at full size' : state, err, loaded, shown, failed, lift: liftSet ? Math.round(lift * 10) / 10 : null, firstMs: Math.round(firstMs), credits });

  function drop() {
    if (tiles) { turn.remove(tiles.group); tiles.dispose(); tiles = null; } turn.position.y = 0;
    for (const u of scanUrls) URL.revokeObjectURL(u); scanUrls = [];
    gaps.length = 0; lift = 0; liftSet = false; shown = loaded = failed = 0; credits = ''; clip.visible = false; for (const l of lights) if (l.parent) l.parent.remove(l);
  }
  // the gap between the tiles' heights and the terrain's, from the lowest point of each piece that comes in
  function measure(scene) {
    if (liftSet && gaps.length >= 9) return; let lo = null;
    h.world.updateMatrixWorld(true); inv.copy(h.world.matrixWorld).invert(); /* (each piece as it is first shown, hung under the loader's group) */
    scene.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position; m4.multiplyMatrices(inv, o.matrixWorld);
      const step = Math.max(1, Math.floor(p.count / 4000)); for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(m4); if (!lo || v.y < lo.y) lo = v.clone(); } });
    if (!lo) return; lo.y -= lift; /* (back to where the tiles put it before the lift) */
    const g = h.hAt(lo.x, lo.z); if (Number.isNaN(g)) return; gaps.push(lo.y - g);
    if (gaps.length >= 1) { const s = gaps.slice().sort((a, b) => a - b); lift = -s[s.length >> 1]; liftSet = true; turn.position.y = lift; }
  }
  async function start() {
    const f = h.frame(); if (!f) { state = 'waiting for a place'; return; }
    if (want.source !== 'scans' && !want.key) { state = 'needs a key'; err = 'Add your own key in Settings, Map layers.'; return; }
    const scansTs = want.source === 'scans' && scanList ? scanTileset(scanList, f) : null;
    if (want.source === 'scans' && !scansTs) { state = 'no scans'; err = 'No saved scans with a position.'; return; }
    state = 'loading the loader'; err = '';
    if (!lib) { try { lib = await import(LIB); } catch (e) { state = 'failed'; err = 'The 3D Tiles loader did not load (no signal?)'; return; } }
    if (!want.on) return;
    const L = lib; const my = sig; tLoad = performance.now();
    if (want.source === 'scans') { tiles = new L.TilesRenderer(scansTs); }
    else { tiles = new L.TilesRenderer(); if (want.source === 'google') tiles.registerPlugin(new L.GoogleCloudAuthPlugin({ apiToken: want.key, autoRefreshToken: true }));
      else tiles.registerPlugin(new L.CesiumIonAuthPlugin({ apiToken: want.key, assetId: ION_ASSET[want.source], autoRefreshToken: true })); }
    const draco = new L.DRACOLoader(); draco.setDecoderPath(L.DRACO_PATH);
    tiles.registerPlugin(new L.GLTFExtensionsPlugin({ dracoLoader: draco }));
    tiles.registerPlugin(new L.TileCompressionPlugin());
    tiles.registerPlugin(new L.UnloadTilesPlugin());
    tiles.registerPlugin(new L.ReorientationPlugin({ lat: f.lat * Math.PI / 180, lon: f.lon * Math.PI / 180, height: f.base, up: '+y', recenter: true }));
    tiles.errorTarget = 20; tiles.lruCache.maxBytesSize = 160 * 2 ** 20; tiles.lruCache.minBytesSize = 100 * 2 ** 20; /* (a phone's share: about 160 MB of meshes and pictures at most) */
    tiles.addEventListener('load-model', (e) => { if (sig !== my) return; loaded++; if (!firstMs) firstMs = performance.now() - tLoad;
      e.scene.traverse((o) => { if (o.material) { o.material.side = THREE.FrontSide; } });
      state = 'drawing'; }); /* (each scan is already set on the terrain: see scanTileset) */
    tiles.addEventListener('load-error', (e) => { if (sig !== my) return; failed++; const t = (e.error && e.error.message) || String(e.error);
      if (!e.tile) { state = 'failed'; err = /401|403|Unauthorized|Forbidden|key|token/i.test(t) ? 'The key was refused. Check it in Settings, Map layers.' : 'The 3D tiles did not come: ' + t.slice(0, 80); } });
    const seen = new WeakSet();
    tiles.addEventListener('tile-visibility-change', (e) => { shown += e.visible ? 1 : -1; if (e.visible && e.scene && !seen.has(e.scene) && want.source !== 'scans') { seen.add(e.scene); measure(e.scene); } }); /* (each scan is already set on the terrain: see scanTileset) */
    turn.add(tiles.group); clip.visible = true; state = 'asking'; for (const l of lights) h.scene().add(l);
  }
  function set(o) {
    if (o.scans !== undefined) scanList = o.scans && o.scans.length ? o.scans : null;
    if (o.on !== undefined) want = { on: !!o.on, source: CITY_SOURCES[o.source] ? o.source : 'osm', key: String(o.key || '').trim() };
    const s = want.on ? [want.source, want.key, scanList ? scanList.length : 0].join('|') : ''; if (s === sig) return; sig = s;
    drop(); if (!want.on) { state = 'off'; err = ''; return; } start(); }
  // a new place: the globe is turned again for its middle
  function place() { if (!want.on) return; sig = ''; set({}); }
  // the scans as one tileset, built here: each scan's .glb (y up, -z toward true north, set on the ground at 0, which
  // is what a 3D Tiles piece expects) placed by a local east-north-up frame at its GPS position. Its height is the
  // terrain's under it, on the same ellipsoid sum the globe is turned by, so it stands on the ground whatever the GPS
  // height said. Scans outside the place are left out.
  function scanTileset(list, f) {
    const kids = []; const R = 6378137, E2 = 6.69437999014e-3;
    for (const s of list) { if (!s.gps || s.gps.lat == null || !s.glb) continue; const p = h.xz(s.gps.lat, s.gps.lon); if (!p || Math.abs(p.x) > f.size / 2 || Math.abs(p.z) > f.size / 2) continue;
      const g = h.hAt(p.x, p.z); if (Number.isNaN(g)) continue;
      const la = s.gps.lat * Math.PI / 180, lo = s.gps.lon * Math.PI / 180, ht = f.base + g, sl = Math.sin(la), cl = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo);
      const N = R / Math.sqrt(1 - E2 * sl * sl), X = (N + ht) * cl * co, Y = (N + ht) * cl * so, Z = (N * (1 - E2) + ht) * sl;
      const u = URL.createObjectURL(new Blob([s.glb], { type: 'model/gltf-binary' })); scanUrls.push(u);
      const r = Math.max(1, Math.hypot(...(s.size || [5, 5, 5])));
      kids.push({ transform: [-so, co, 0, 0, -sl * co, -sl * so, cl, 0, cl * co, cl * so, sl, 0, X, Y, Z, 1], boundingVolume: { sphere: [0, 0, 0, r] }, geometricError: 0, content: { uri: u } }); }
    if (!kids.length) return null;
    const ts = { asset: { version: '1.1' }, geometricError: 1e4, root: { boundingVolume: { sphere: [kids[0].transform[12], kids[0].transform[13], kids[0].transform[14], 1e5] }, geometricError: 1e4, refine: 'ADD', children: kids } };
    const u = URL.createObjectURL(new Blob([JSON.stringify(ts)], { type: 'application/json' })); scanUrls.push(u); return u;
  }
  // each picture: the clipping planes follow the place's edges, and the loader picks what to fetch for the cameras
  const nrm = new THREE.Matrix3(), pts = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  function update(cams, w, hh) {
    if (!tiles || !clip.visible) return; const f = h.frame(); if (!f) return; const half = f.size / 2;
    h.world.updateMatrixWorld(); nrm.getNormalMatrix(h.world.matrixWorld);
    pts.forEach(([a, , c], i) => { planes[i].set(v.set(-a, 0, -c), half); planes[i].applyMatrix4(h.world.matrixWorld, nrm); });
    for (const c of cams) { if (!tiles.hasCamera(c)) tiles.setCamera(c); tiles.setResolution(c, w, hh); }
    for (const c of tiles.cameras.slice()) if (!cams.includes(c)) tiles.deleteCamera(c);
    tiles.update();
    const a = []; try { for (const x of tiles.getAttributions()) if (x.type !== 'image' && x.value) a.push(String(x.value).replace(/<[^>]*>/g, '').trim()); } catch (e) {}
    credits = [...new Set(a)].filter(Boolean).join('; '); if (want.source === 'google' || want.source === 'google-ion') credits = 'Google' + (credits ? '; ' + credits : '');
    if (credits && credits !== creditSaid && loaded) { creditSaid = credits; h.hint('3D data', credits); }
  }
  let standing = false; function show(yes) { standing = yes; if (tiles) tiles.group.visible = yes; }
  return { set, place, update, show, stats, get visible() { return clip.visible; } };
}
