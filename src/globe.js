// (0.10.0) The Earth globe, from the Planetary Modeling Atlas (github.com/tbirdpower3000/planetary-atlas-v15mk2):
// its pictures, its grids of height, gravity and geoid, and its named places, made into assets/earth/ by
// scripts/earth-pack.py. The globe stands on the pedestal where the table model stands, 80 cm across. The sticks spin
// and tip it, the triggers make it bigger; the ring on it says what is under it (a place's name, and the height,
// gravity or geoid there), and a pick opens GEO-VR's own terrain at that spot: a bundled place when the spot is in one
// (Mount St. Helens, say), otherwise the nine elevation tiles round the spot, as Where I am does round the GPS.
// It runs in the view's thread (src/draw-worker.js). The same code shows the Moon (body 'moon', assets/moon/): its colour
// and relief pictures and its landing sites, with no map tiles and no gravity or geoid, as its pack has none.
const D = Math.PI / 180;
const R0 = 0.4, AT = [0, -0.2, -1.15], AL = Math.hypot(AT[1], AT[2]); /* (80 cm across, just above the pedestal's top) */
const SAND = 0xc9854a, CHALK = 0xf0ebe4, LIVE = 0x6cc4e6;
// (0.10.5, Brian 8 Dec: "can we make a more detailed version of atlas") the globe zooms in to 800 times: there a metre
// in front of you is about 30 km of the Earth, the size of a GEO-VR place, so a pick hands over to the terrain. As it
// grows, NASA's Blue Marble map tiles (GIBS, web mercator, zoom 0 to 8; about 610 m a pixel at 8) are laid on the patch
// in front of you, finer the closer you are; the atlas's own picture stays underneath. Checked from the PC on 8 Dec
// 2026: the address answers to zoom 8, with Access-Control-Allow-Origin: *.
const ZMAX = 800;
export const GLOBE_TILES = (z, x, y) => 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/' + z + '/' + y + '/' + x + '.jpeg';
// (0.10.7, step 2) past zoom 8 NASA has no finer picture, so the colour of the zoom-8 tile is stretched and the AWS
// elevation tiles (the same terrarium set the terrain uses; about 600 m a pixel at zoom 8, 38 m at 12) add what it
// lacks: hill shading from the north-west (slopes steepened most at the coarser zooms, where the heights are smoothed), and the
// near patch lifted by three times the ground's height (sea kept flat).
export const GLOBE_ELEV = (z, x, y) => 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + x + '/' + y + '.png';
const PIC_MAX = 8, SHADE_MIN = 6, ELEV_MAX = 12, EARTH_R = 6371000, LIFT_EX = 3; /* (heights lifted three times: at the true height a 1 km hill at 175 times stands 1 cm, too little to see) */
let Z = null;

export function makeGlobe(THREE, { scene, label, base, body = 'earth' }) {
  const MOON = body === 'moon'; /* (the pack file is earth.json or moon.json; the map tiles, finer grids and the GEO-VR places are Earth's alone) */
  Z = new THREE.Vector3(0, 0, 1);
  const group = new THREE.Group(), spinner = new THREE.Group(); group.add(spinner); group.visible = false; scene.add(group);
  group.position.set(AT[0], AT[1], AT[2]);
  let pack = null, grids = null, gridsAsked = false, layer = 0, sphere = null, air = null, pins = null, siteDots = null, aimMark = null, tag = null, tagKey = '', tagAt = 0;
  const tex = {}; let loading = null;
  const view = { spin: 0, tilt: 0, zoom: 1, spinT: 0, tiltT: 0, zoomT: 1 };
  const counts = { opened: 0, picks: 0, places: 0, spots: 0, layers: 0, spun: 0 };
  let SITES = {};

  // a latitude and longitude to a point on the unit sphere, as three.js's sphere lays its picture (west edge at 180 W)
  const unit = (lat, lon, v = new THREE.Vector3()) => { const p = (lon + 180) * D, c = Math.cos(lat * D); return v.set(-Math.cos(p) * c, Math.sin(lat * D), Math.sin(p) * c); };
  const latLon = (v) => { const lat = Math.asin(Math.max(-1, Math.min(1, v.y))) / D; let lon = Math.atan2(v.z, -v.x) / D - 180; if (lon < -180) lon += 360; return { lat, lon }; };

  async function picture(name) {
    if (tex[name]) return tex[name];
    const r = await fetch(base + name); if (!r.ok) throw new Error('the globe picture ' + name + ' did not load (' + r.status + ')');
    const bmp = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' }); /* (turned upside down here, as three.js's sphere wants it; ImageBitmaps cannot be flipped on the graphics chip) */
    const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; tex[name] = t; return t;
  }
  async function getGrids() { if (gridsAsked) return; gridsAsked = true;
    try { const r = await fetch(base + pack.grids.file); if (!r.ok) throw new Error(r.status); const b = await r.arrayBuffer(); grids = {}; const n = pack.grids.rows * pack.grids.cols;
      for (const g of pack.grids.list) grids[g.id] = { a: new Int16Array(b, g.offset || 0, n), scale: g.scale, unit: g.unit }; } catch (e) { grids = null; } }
  // (0.10.9) the Gravity and Geoid maps' ring values from the finer grids (assets/earth/gravity10.bin, geoid10.bin: every
  // sixth of a degree, about 18 km; 2161 by 1081, rows from 90 N, columns 180 W to 180 E both included), the same the
  // ground uses; asked for only when that map is shown (4.7 MB each), the half-degree value until it comes
  const fine = {}, fineAsked = {}, FINE_FILE = { fa: 'gravity10.bin', geo: 'geoid10.bin' };
  async function getFine(id) { if (fineAsked[id] || !FINE_FILE[id]) return; fineAsked[id] = true;
    try { const meta = await (await fetch(base + 'grids10.json')).json(), g = meta.grids.find((m) => m.file === FINE_FILE[id]), r = await fetch(base + g.file); if (!r.ok) throw new Error(r.status);
      fine[id] = { a: new Int16Array(await r.arrayBuffer(), 0, meta.rows * meta.cols), scale: g.scale, rows: meta.rows, cols: meta.cols }; } catch (e) { /* (the half-degree value stays) */ } }
  function fineValue(id, lat, lon) { const g = fine[id]; if (!g) return null; const R = g.rows, C = g.cols, P = (C - 1) / 360;
    const y = Math.max(0, Math.min(R - 1.001, (90 - lat) * P)), x = Math.max(0, Math.min(C - 1.001, ((((lon + 180) % 360) + 360) % 360) * P)), i = Math.floor(y), j = Math.floor(x), fy = y - i, fx = x - j, a = g.a;
    return ((a[i * C + j] * (1 - fx) + a[i * C + j + 1] * fx) * (1 - fy) + (a[(i + 1) * C + j] * (1 - fx) + a[(i + 1) * C + j + 1] * fx) * fy) * g.scale; }
  // a grid's value at a spot (rows from 90 N, columns from 180 W, every half degree; the nearest four, blended)
  function value(id, lat, lon) { const g = grids && grids[id]; if (!g) return null; const R = pack.grids.rows, C = pack.grids.cols, st = 180 / (R - 1);
    const y = Math.max(0, Math.min(R - 1.001, (90 - lat) / st)), x = (((lon + 180) % 360) + 360) % 360 / st, i = Math.floor(y), j = Math.floor(x) % C, j1 = (j + 1) % C, fy = y - i, fx = x - Math.floor(x), a = g.a;
    return ((a[i * C + j] * (1 - fx) + a[i * C + j1] * fx) * (1 - fy) + (a[(i + 1) * C + j] * (1 - fx) + a[(i + 1) * C + j1] * fx) * fy) * g.scale; }

  async function load() {
    if (pack) return; if (loading) return loading;
    loading = (async () => {
      const r = await fetch(base + body + '.json'); if (!r.ok) throw new Error('the ' + (MOON ? 'Moon' : 'Earth') + ' pack did not load (' + r.status + ')'); pack = await r.json();
      const t = await picture(pack.layers[layer].pic);
      sphere = new THREE.Mesh(new THREE.SphereGeometry(R0, 96, 48), new THREE.MeshBasicMaterial({ map: t, fog: false })); spinner.add(sphere);
      // a thin rim of air round the edge, as the atlas draws it
      air = new THREE.Mesh(new THREE.SphereGeometry(R0 * 1.035, 64, 32), new THREE.MeshBasicMaterial({ color: LIVE, transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false, fog: false })); group.add(air);
      // the atlas's named places as small dots (launch sites blue, craters and features chalk), GEO-VR's own places larger, in sandstone
      const dot = new THREE.SphereGeometry(1, 10, 6), list = pack.places.filter((p) => p[3] !== 'feature');
      pins = new THREE.InstancedMesh(dot, new THREE.MeshBasicMaterial({ fog: false }), Math.max(1, list.length)); const m = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color();
      list.forEach((p, i) => { unit(p[1], p[2], v).multiplyScalar(R0 * 1.002); m.makeScale(0.0028, 0.0028, 0.0028).setPosition(v); pins.setMatrixAt(i, m); pins.setColorAt(i, c.set(p[3] === 'port' || p[3] === 'ret' || p[3] === 'crew' ? LIVE : CHALK)); });
      pins.count = list.length; spinner.add(pins);
      siteDots = new THREE.Group(); spinner.add(siteDots); placeSites();
      aimMark = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.0095, 32), new THREE.MeshBasicMaterial({ color: SAND, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide, fog: false })); aimMark.renderOrder = 26; aimMark.visible = false; scene.add(aimMark);
      getGrids();
    })();
    try { await loading; } finally { loading = null; }
  }
  function placeSites() { if (!siteDots) return; for (const c of [...siteDots.children]) { siteDots.remove(c); c.geometry.dispose(); c.material.dispose(); }
    for (const s of Object.values(SITES)) { const lat = (s.north + s.south) / 2, lon = (s.east + s.west) / 2, v = unit(lat, lon).multiplyScalar(R0 * 1.004);
      const d = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.0075, 24), new THREE.MeshBasicMaterial({ color: SAND, side: THREE.DoubleSide, fog: false })); d.position.copy(v); d.quaternion.setFromUnitVectors(Z, v.clone().normalize()); siteDots.add(d); } }
  function setSites(s) { SITES = s || {}; placeSites(); }

  // turn the globe so a spot faces you (the globe sits about 15 degrees below your eyes)
  function faceTo(lat, lon, now) { const v = unit(lat, lon); view.spinT = -Math.atan2(v.x, v.z); view.tiltT = Math.max(-75, Math.min(75, lat - 10)) * D;
    if (now) { unwrap(); view.spin = view.spinT; view.tilt = view.tiltT; } }
  function unwrap() { while (view.spinT - view.spin > Math.PI) view.spinT -= 2 * Math.PI; while (view.spinT - view.spin < -Math.PI) view.spinT += 2 * Math.PI; }
  function spinBy(a) { view.spinT += a; counts.spun++; }
  function tiltBy(a) { view.tiltT = Math.max(-75 * D, Math.min(75 * D, view.tiltT + a)); }
  function zoomBy(f) { view.zoomT = Math.max(1, Math.min(ZMAX, view.zoomT * f)); }
  // the left stick: sideways spins, up and down tips (slower when the globe is big, so the ground under the ring moves alike)
  function stick(w, dt) { if (!w || (!w.x && !w.y)) return; view.spinT -= w.x * 70 * D * dt / view.zoom; tiltBy(w.y * 50 * D * dt / view.zoom); if (Math.abs(w.x) > 0.3) counts.spun += dt; }

  async function nextLayer() { if (!pack) return null; layer = (layer + 1) % pack.layers.length; counts.layers++; const L = pack.layers[layer];
    try { const t = await picture(L.pic); if (pack.layers[layer] === L) { sphere.material.map = t; sphere.material.needsUpdate = true; } } catch (e) { return { label: L.label, err: e.message }; }
    tagKey = ''; return { label: L.label, note: L.note }; }
  const layerNow = () => (pack ? pack.layers[layer] : null);

  // where the ring's line meets the globe, if it does
  const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), c3 = new THREE.Vector3(), hp = new THREE.Vector3();
  function hit(rayO, rayD) { if (!group.visible || !sphere) return null; group.updateMatrixWorld(true);
    const r = R0 * view.zoom; c3.setFromMatrixPosition(group.matrixWorld); o.copy(rayO).sub(c3); const b = o.dot(rayD), cc = o.lengthSq() - r * r, disc = b * b - cc; if (disc < 0) return null;
    const t = -b - Math.sqrt(disc); if (t < 0) return null; hp.copy(rayD).multiplyScalar(t).add(rayO); const world = hp.clone();
    inv.copy(spinner.matrixWorld).invert(); hp.applyMatrix4(inv).normalize(); const ll = latLon(hp); return { ...ll, at: world, normal: world.clone().sub(c3).normalize(), ...near(ll.lat, ll.lon) }; }
  // the named place nearest the spot: GEO-VR's own place when the spot is inside one, else an atlas place within reach
  function near(lat, lon) {
    for (const [k, s] of Object.entries(SITES)) { const pad = Math.max(0.15, 1 / view.zoom); /* (a degree round the place: on the globe a place is a few millimetres, so the ring need not land inside it exactly) */ if (lat >= s.south - pad && lat <= s.north + pad && lon >= s.west - pad && lon <= s.east + pad) return { site: k, name: s.name.split(',')[0] }; }
    let best = null, bd = 1e9; const reach = 2.2 / view.zoom, cl = Math.cos(lat * D);
    for (const p of pack.places) { let dl = Math.abs(p[2] - lon); if (dl > 180) dl = 360 - dl; const dd = Math.hypot(p[1] - lat, dl * cl); if (dd < bd) { bd = dd; best = p; } }
    return best && bd < reach ? { name: best[0], kind: pack.kinds[best[3]] || '', note: best[4] || '' } : {}; }
  const fmt = (v) => Math.round(v).toLocaleString('en-US');
  function lines(h) {
    const L = layerNow(), where = Math.abs(h.lat).toFixed(1) + '° ' + (h.lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(h.lon).toFixed(1) + '° ' + (h.lon >= 0 ? 'E' : 'W');
    const top = value('topo', h.lat, h.lon), bits = [];
    if (L.grid === 'fa') { getFine('fa'); const f = fineValue('fa', h.lat, h.lon), g = f != null ? f : value('fa', h.lat, h.lon); if (g != null) bits.push('Gravity ' + (g >= 0 ? '+' : '') + fmt(g) + ' mGal'); }
    else if (L.grid === 'geo') { getFine('geo'); const f = fineValue('geo', h.lat, h.lon), g = f != null ? f : value('geo', h.lat, h.lon); if (g != null) bits.push('Geoid ' + (g >= 0 ? '+' : '') + g.toFixed(1) + ' m'); }
    if (top != null) bits.push(MOON ? (top < 0 ? 'Low ground ' + fmt(-top) + ' m below' : 'High ground ' + fmt(top) + ' m above') + ' the Moon\'s mean radius' : top < 0 ? 'Sea floor ' + fmt(-top) + ' m down' : 'Height ' + fmt(top) + ' m');
    const title = h.site ? h.name : h.name ? h.name + (h.kind ? ' (' + h.kind.toLowerCase() + ')' : '') : where;
    return [title, (h.site ? 'GEO-VR place: pick to stand in it. ' : '') + bits.join(' · ')]; }

  // ---- (0.10.5) the sharper globe: map tiles laid on the patch in front of you ----
  // Which tiles: the one under the middle of the view at the zoom the size wants (about 700 pixels across the view),
  // with the 5 by 5 round it, and 3 by 3 at each coarser zoom down to 4 so there is always something while the fine ones
  // come. A tile is a piece of the sphere cut along its web-mercator edges, a hair above the atlas's picture (finer zooms
  // a hair higher). At most 6 asked at once; at most 90 kept, the least lately wanted let go.
  const dtiles = new Map(), dcount = { asked: 0, got: 0, failed: 0, level: 0, shown: 0, shaded: 0 }; let dBusy = 0, dWant = [], dLast = 0, dOn = !MOON; /* (no tiles for the Moon: the pack's own pictures only) */
  const dlevel = () => Math.max(0, Math.min(ELEV_MAX, Math.ceil(Math.log2(5.7 * view.zoom))));
  function tileMesh(z, x, y) { const n = z >= SHADE_MIN ? 32 : Math.max(2, Math.ceil(64 / 2 ** Math.max(0, z - 2))), k = 2 ** z, lift = 1 + 0.0002 * (1 + 0.15 * z), pos = [], uv = [], idx = [], v = new THREE.Vector3();
    for (let j = 0; j <= n; j++) { const my = (y + j / n) / k, lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180) / Math.PI;
      for (let i = 0; i <= n; i++) { unit(lat, ((x + i / n) / k) * 360 - 180, v).multiplyScalar(R0 * lift); pos.push(v.x, v.y, v.z); uv.push(i / n, j / n); } }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ fog: false })); m.visible = false; m.renderOrder = 1 + z; return m; }
  // the ground's heights in a terrarium tile: (red * 256 + green + blue / 256) - 32768 metres
  async function elevOf(z, x, y) { const r = await fetch(GLOBE_ELEV(z, x, y)); if (!r.ok) throw new Error(r.status); const bmp = await createImageBitmap(await r.blob());
    const c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, 256, 256); bmp.close && bmp.close();
    const px = g.getImageData(0, 0, 256, 256).data, e = new Float32Array(256 * 256); for (let i = 0; i < e.length; i++) e[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768; return e; }
  // hill shading, lit from the north-west 45 degrees up (the ground's normal dotted with the light; no trig per pixel);
  // flat ground keeps its colour, the sea is left as it is (NASA's picture already shades the sea floor)
  function shade(px, e, z, y) { const k = 2 ** z, lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / k))), cell = (40075016 * Math.cos(lat)) / (256 * k);
    const ex = Math.max(1.5, Math.min(4.5, 4.5 - 0.75 * (z - 8))) / (2 * cell), lc = Math.cos(45 * D) * Math.SQRT1_2, lx = -lc, ly = lc, lz = Math.sin(45 * D);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const o = j * 256 + i; if (e[o] <= 0) continue;
      const gx = (e[j * 256 + Math.min(255, i + 1)] - e[j * 256 + Math.max(0, i - 1)]) * ex, gs = (e[Math.min(255, j + 1) * 256 + i] - e[Math.max(0, j - 1) * 256 + i]) * ex;
      const hs = (-gx * lx + gs * ly + lz) / Math.sqrt(gx * gx + gs * gs + 1); /* (normal east, north, up = -dz/dx, +dz/dsouth, 1) */
      const f = Math.max(0.3, Math.min(1.5, 1 + 0.95 * (Math.max(0, hs) / lz - 1))), q = o * 4; px[q] = Math.min(255, px[q] * f); px[q + 1] = Math.min(255, px[q + 1] * f); px[q + 2] = Math.min(255, px[q + 2] * f); } }
  // the near patch lifted by three times the ground's height (at 800 times a 4 km mountain stands about 60 cm, at 175 times 13 cm)
  function bump(mesh, e) { const pos = mesh.geometry.attributes.position, n = Math.round(Math.sqrt(pos.count)) - 1, v = new THREE.Vector3();
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const o = j * (n + 1) + i, h = e[Math.round((j / n) * 255) * 256 + Math.round((i / n) * 255)];
      if (h > 0) { v.fromBufferAttribute(pos, o).multiplyScalar(1 + (LIFT_EX * h) / EARTH_R); pos.setXYZ(o, v.x, v.y, v.z); } }
    pos.needsUpdate = true; mesh.geometry.computeBoundingSphere(); }
  async function tileLoad(t) { dBusy++; dcount.asked++;
    try { const up = Math.max(0, t.z - PIC_MAX), pz = t.z - up, px0 = t.x >> up, py0 = t.y >> up;
      const r = await fetch(GLOBE_TILES(pz, px0, py0)); if (!r.ok) throw new Error(r.status); let bmp = await createImageBitmap(await r.blob());
      if (t.z >= SHADE_MIN) { /* from zoom 6 every tile is shaded and lifted alike, so no edge shows where the shaded ones end; finer than NASA's finest (8), the part of the zoom-8 picture under the tile is stretched */
        const f = 2 ** up, w = 256 / f, c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingEnabled = true; g.drawImage(bmp, (t.x - px0 * f) * w, (t.y - py0 * f) * w, w, w, 0, 0, 256, 256); bmp.close && bmp.close();
        try { const e = await elevOf(t.z, t.x, t.y); if (t.gone) return; const img = g.getImageData(0, 0, 256, 256); shade(img.data, e, t.z, t.y); g.putImageData(img, 0, 0); bump(t.mesh, e); dcount.shaded++; }
        catch (e) { /* (no heights: the picture alone) */ }
        bmp = c.transferToImageBitmap(); }
      if (t.gone) { bmp.close && bmp.close(); return; } const tx = new THREE.Texture(bmp); tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; tx.needsUpdate = true;
      t.mesh.material.map = tx; t.mesh.material.needsUpdate = true; t.ready = true; dcount.got++; }
    catch (e) { t.failed = true; dcount.failed++; } finally { dBusy--; } }
  function tileFree(key) { const t = dtiles.get(key); if (!t) return; t.gone = true; spinner.remove(t.mesh); t.mesh.geometry.dispose(); if (t.mesh.material.map) t.mesh.material.map.dispose(); t.mesh.material.dispose(); dtiles.delete(key); }
  function tilesWanted(lat, lon) { const L = dlevel(), out = []; dcount.level = L; if (L < 4) return out;
    const sx = (lon + 180) / 360, s = Math.sin(Math.max(-85, Math.min(85, lat)) * D), sy = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    for (let z = Math.max(4, L - 4); z <= L; z++) { const k = 2 ** z, cx = Math.floor(sx * k), cy = Math.floor(sy * k), r = z === L ? 2 : 1;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const y = cy + dy; if (y < 0 || y >= k) continue; out.push([z, (((cx + dx) % k) + k) % k, y]); } }
    return out; }
  const fwd = new THREE.Vector3(), camAt = new THREE.Vector3();
  function tilesStep(cam, now) { const L = layerNow(), on = dOn && L && (L.id === 'colour' || L.id === 'relief') && view.zoom > 1.4;
    if (!on) { for (const t of dtiles.values()) t.mesh.visible = false; dcount.shown = 0; return; }
    if (now - dLast > 250) { dLast = now; cam.getWorldDirection(fwd); camAt.setFromMatrixPosition(cam.matrixWorld); const h = hit(camAt, fwd);
      if (h) { dWant = tilesWanted(h.lat, h.lon); const keep = new Set();
        for (const [z, x, y] of dWant) { const key = z + '/' + x + '/' + y; keep.add(key); let t = dtiles.get(key); if (!t) { t = { z, x, y, mesh: tileMesh(z, x, y) }; dtiles.set(key, t); spinner.add(t.mesh); } t.used = now; }
        for (const [key, t] of dtiles) t.wanted = keep.has(key);
        if (dtiles.size > 90) [...dtiles.entries()].filter(([, t]) => !t.wanted).sort((a, b) => a[1].used - b[1].used).slice(0, dtiles.size - 90).forEach(([key]) => tileFree(key)); } }
    for (const [z, x, y] of dWant) { if (dBusy >= 6) break; const t = dtiles.get(z + '/' + x + '/' + y); if (t && !t.ready && !t.failed && !t.asking) { t.asking = true; tileLoad(t); } }
    let shown = 0; for (const t of dtiles.values()) { t.mesh.visible = !!(t.ready && t.wanted); if (t.mesh.visible) shown++; } dcount.shown = shown; }
  // the dots and rings are a size on the globe: zoomed in they would be metres across, so they shrink as it grows
  function marksStep() { const z = view.zoom; if (pins) pins.visible = z < 12; if (siteDots) for (const d of siteDots.children) d.scale.setScalar(Math.max(0.02, 1 / Math.sqrt(z)) * (z > 50 ? 0.3 : 1)); }

  // each picture: ease the turn and size, and show what the ring is on
  function update(dt, cam, h) {
    if (!group.visible) { if (aimMark) aimMark.visible = false; if (tag) tag.visible = false; return; }
    const k = 1 - Math.exp(-dt * 7); unwrap(); view.spin += (view.spinT - view.spin) * k; view.tilt += (view.tiltT - view.tilt) * k; view.zoom += (view.zoomT - view.zoom) * k;
    spinner.rotation.set(view.tilt, view.spin, 0, 'XYZ'); group.scale.setScalar(view.zoom);
    const back = (view.zoom - 1) * R0 / AL; group.position.set(AT[0], AT[1] * (1 + back), AT[2] * (1 + back)); /* (bigger, it stands back along the line from your eyes, so its near side stays where it was, under the ring, and never comes into your face; it used to rise as well, out from under the ring) */
    if (air) air.material.opacity = 0.16; tilesStep(cam, performance.now()); marksStep();
    if (!h) { aimMark.visible = false; if (tag && performance.now() - tagAt > 1200) tag.visible = false; return; }
    aimMark.visible = true; aimMark.position.copy(h.at).addScaledVector(h.normal, 0.002); aimMark.lookAt(hp.copy(h.at).add(h.normal)); aimMark.scale.setScalar(h.site ? 1.5 : 1);
    const key = lines(h).join('|'), now = performance.now();
    if (key !== tagKey && now - tagAt > 120) { tagKey = key; tagAt = now; if (tag) { scene.remove(tag); tag.material.map.dispose(); tag.material.dispose(); tag.geometry.dispose(); }
      tag = label(key.split('|'), 0.5, 0.12, { icon: h.site ? 'mountain' : 'globe', small: 28, big: 40, wrap: true }); scene.add(tag); }
    if (tag) { tagAt = key === tagKey ? now : tagAt; c3.setFromMatrixPosition(group.matrixWorld); if (view.zoom < 1.6) tag.position.set(c3.x, c3.y + R0 * view.zoom + 0.12, c3.z); else tag.position.copy(h.at).add(hp.set(0, 0.14, 0)); /* (zoomed in, the globe's top is far over your head: the card sits just over the ring) */ tag.lookAt(cam.position); tag.visible = true; } }

  function show(on) { group.visible = !!on; if (!on) { if (aimMark) aimMark.visible = false; if (tag) tag.visible = false; } }
  function opened() { counts.opened++; }
  function picked(h) { counts.picks++; if (h.site) counts.places++; else counts.spots++; }
  const stats = () => ({ body, credit: credit(), ...counts, tiles: { ...dcount, kept: dtiles.size }, spun: Math.round(counts.spun), layer: pack ? pack.layers[layer].label : '', loaded: !!pack, grids: !!grids, fine: Object.keys(fine), spin: Math.round(view.spin / D), tilt: Math.round(view.tilt / D), zoom: Math.round(view.zoom * 100) / 100 });
  // for the checks: which way to look (yaw, pitch in degrees) to put the ring on a spot, with the globe as it is
  function lookAt(lat, lon, camPos) { group.updateMatrixWorld(true); const v = unit(lat, lon).multiplyScalar(R0).applyMatrix4(spinner.matrixWorld).sub(camPos), l = v.length(); return [Math.atan2(-v.x, -v.z) / D, Math.asin(v.y / l) / D]; }
  const credit = () => (!pack ? '' : MOON ? 'The Moon globe\'s maps are from the Planetary Modeling Atlas: the LRO camera colour picture (NASA), LOLA relief, and the landing sites (all credits in assets/moon/SOURCES.md)' : 'The globe\'s maps are from the Planetary Modeling Atlas: NASA Blue Marble, Celestia, ETOPO1 relief, EIGEN-6C4 gravity and geoid, the Earth Impact Database (all credits in assets/earth/SOURCES.md)');
  return { load, show, update, hit, faceTo, spinBy, tiltBy, zoomBy, stick, nextLayer, layerNow, setSites, opened, picked, stats, lookAt, credit, group, get ready() { return !!pack; }, get view() { return view; } };
}
