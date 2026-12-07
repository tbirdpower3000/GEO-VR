// The view, drawn in a background thread of its own (a module worker with an OffscreenCanvas), so nothing the page does
// can make a picture late. The page sends: the canvas once, the turn of the head whenever the motion sensor gives it,
// taps from the viewer's button, and the screen's size; the hand thread sends its pinches through a channel of its own.
// This builds the terrain from an elevation tile (Terrain Tiles on AWS, bundled with the terrain demo), shows it as a
// model on a table or at full size around you, and draws both eyes, fitted to the Cardboard's lenses, as often as the
// screen allows. Once a second it tells the page how it is going.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';

const D = Math.PI / 180;
const raf = typeof self.requestAnimationFrame === 'function' ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
let renderer = null, scene = null, cam = null, stereo = null, backend = '', W = 1, H = 1, dpr = 1;
let going = false, ready = false;
const head = new THREE.Quaternion();
// what the view last started doing, so a late picture can be put down to it in the report
let lastEvent = { what: '', t: -1e9 }; const note = (what) => { lastEvent = { what, t: performance.now() }; };

// ---------- the terrain ----------
// Heights come as Terrarium-coded pixels (red x 256 + green + blue / 256 - 32768 metres), 512 across. The model is a
// grid of 257 x 257 points; its colours (height bands and hill shading) are worked out once, here, into a picture.
const M = 257, TABLE_W = 1.4, TABLE_EX = 1.5, EYE_H = 1.6;
let loHi = { lo: 0, hi: 1 }, SITES = {}, siteKey = '', site = null, size = 20000, base = 0, heights = null, terrain = null, terrainMat = null, terrainTex = null, buildMs = 0;
const world = new THREE.Group(); // the terrain's own place: on the table, or round you at full size
let tableTop = null, mode = 'table', spot = { x: 0, z: 0 };

// (step 2) Where you are: the phone's GPS position, and the nine elevation tiles round it (Terrain Tiles on AWS, zoom
// 12, each about 9.8 km across at the equator and less further north), fetched and stitched here. You are put at your
// own spot in them, at full size.
const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
let geo = null, here = null, following = false; /* (here: the stitched place's corner tile and size; following: your spot moves with the GPS) */
function mercator(lat, lon, z) { const n = 2 ** z, la = lat * D; return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n }; }
function hereXZ(lat, lon) { const m = mercator(lat, lon, here.z); return { x: ((m.x - here.x0) / 3 - 0.5) * here.size, z: ((m.y - here.y0) / 3 - 0.5) * here.size }; }
// Every place is three by three map tiles (the bundled ones too: sites.json gives them), so a spot's x and z in metres
// and its place on the map go both ways by the same straight sum. frame: the place's corner tile, zoom and size.
let frame = null;
function frameLatLon(x, z) { const n = 2 ** frame.z, mx = frame.x0 + (x / frame.size + 0.5) * 3, my = frame.y0 + (z / frame.size + 0.5) * 3;
  return { lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * my) / n))) / D, lon: (mx / n) * 360 - 180 }; }
async function hereTiles() {
  if (!geo) throw new Error('No GPS position yet'); const z = 12, m = mercator(geo.lat, geo.lon, z), x0 = Math.floor(m.x) - 1, y0 = Math.floor(m.y) - 1;
  const c = new OffscreenCanvas(768, 768), g = c.getContext('2d', { willReadFrequently: true });
  await Promise.all([0, 1, 2].flatMap((j) => [0, 1, 2].map(async (i) => { const r = await fetch(TILES + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png'); if (!r.ok) throw new Error('An elevation tile could not load (' + r.status + ')'); g.drawImage(await createImageBitmap(await r.blob()), i * 256, j * 256); })));
  const tileM = (40075016.686 * Math.cos(geo.lat * D)) / 2 ** z;
  here = { z, x0, y0, size: 3 * tileM, lat: geo.lat, lon: geo.lon };
  return { c, s: { name: 'Where you are, ' + geo.lat.toFixed(4) + ', ' + geo.lon.toFixed(4), sizeM: 3 * tileM } };
}
async function loadSite(k) {
  const t0 = performance.now(); let s = SITES[k], c, N; note('changing place');
  if (k === 'here') { const h = await hereTiles(); c = h.c; s = h.s; N = 768; }
  else { if (!s) return; const r = await fetch(new URL('../demo/sites/' + k + '.png', import.meta.url)); if (!r.ok) throw new Error('The terrain tile could not load (' + r.status + ')');
    const bmp = await createImageBitmap(await r.blob()); N = bmp.width; c = new OffscreenCanvas(N, N); c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0); }
  const g = c.getContext('2d', { willReadFrequently: true }), px = g.getImageData(0, 0, N, N).data;
  const hN = new Float32Array(N * N); let lo = 1e9, hi = -1e9;
  for (let i = 0; i < N * N; i++) { const h = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768; hN[i] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
  siteKey = k; site = s; size = s.sizeM; base = lo; loHi = { lo, hi }; clearPatches();
  if (k === 'here') frame = { z: here.z, x0: here.x0, y0: here.y0, size };
  else { const t = /^(\d+)\/(\d+)-\d+\/(\d+)-\d+$/.exec(s.tiles || ''); frame = t ? { z: +t[1], x0: +t[2], y0: +t[3], size } : null; }
  // the grid's heights, in metres above the lowest point
  heights = new Float32Array(M * M); const st = (N - 1) / (M - 1);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const fx = i * st, fz = j * st, x0 = Math.min(N - 2, fx | 0), z0 = Math.min(N - 2, fz | 0), u = fx - x0, v = fz - z0;
    heights[j * M + i] = hN[z0 * N + x0] * (1 - u) * (1 - v) + hN[z0 * N + x0 + 1] * u * (1 - v) + hN[(z0 + 1) * N + x0] * (1 - u) * v + hN[(z0 + 1) * N + x0 + 1] * u * v - base; }
  // the colours: height bands, shaded by the slope's turn to a sun in the north-west, 40 degrees up
  const img = colourise(hN, N, size / N);
  // the mesh: made once, its heights and colours replaced for each place
  if (!terrain) {
    const g2 = new THREE.BufferGeometry(), pos = new Float32Array(M * M * 3), uvs = new Float32Array(M * M * 2), idx = new Uint32Array((M - 1) * (M - 1) * 6);
    let n = 0; for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + 1, c2 = a + M, d = c2 + 1; idx.set([a, c2, b, b, c2, d], n); n += 6; }
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k2 = j * M + i; uvs[k2 * 2] = i / (M - 1); uvs[k2 * 2 + 1] = j / (M - 1); }
    g2.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g2.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g2.setIndex(new THREE.BufferAttribute(idx, 1));
    terrainTex = new THREE.DataTexture(img, N, N, THREE.RGBAFormat); terrainTex.flipY = false; terrainTex.colorSpace = THREE.SRGBColorSpace; terrainTex.magFilter = THREE.LinearFilter; terrainTex.minFilter = THREE.LinearMipmapLinearFilter; terrainTex.generateMipmaps = true; terrainTex.anisotropy = 4; terrainTex.needsUpdate = true;
    terrainMat = new THREE.MeshBasicNodeMaterial({ map: terrainTex }); terrain = new THREE.Mesh(g2, terrainMat); terrain.frustumCulled = false; world.add(terrain);
  } else if (terrainTex.image.width === N) { terrainTex.image.data.set(img); terrainTex.needsUpdate = true; }
  else { const t2 = new THREE.DataTexture(img, N, N, THREE.RGBAFormat); for (const k2 of ['flipY', 'colorSpace', 'magFilter', 'minFilter', 'generateMipmaps', 'anisotropy']) t2[k2] = terrainTex[k2]; t2.needsUpdate = true; terrainTex.dispose(); terrainTex = t2; terrainMat.map = t2; terrainMat.needsUpdate = true; } /* (a picture of another size: Where you are's is 768 across) */
  const pos = terrain.geometry.attributes.position.array;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k2 = j * M + i; pos[k2 * 3] = (i / (M - 1) - 0.5) * size; pos[k2 * 3 + 1] = heights[k2]; pos[k2 * 3 + 2] = (j / (M - 1) - 0.5) * size; }
  terrain.geometry.attributes.position.needsUpdate = true; terrain.geometry.computeBoundingSphere();
  buildMs = performance.now() - t0; if (k !== 'here') self.postMessage({ saveSite: k });
  if (k === 'here') { standHere(); hint('Where you are', northKnown ? 'Lined up with north by the compass. Walk, and you move in it.' : 'No compass yet: north may be off. Walk, and you move in it.'); }
  else { following = false; setMode('table'); makePanels(); hint(site.name, 'Look at a spot and pinch to stand there. Look down at your feet for other places.'); }
}
function colourise(hN, N, cell) {
  const img = new Uint8Array(N * N * 4), sun = [-0.54, 0.64, -0.54], lo = loHi.lo, hi = loHi.hi;
  const band = (t) => { const S = [[0, [70, 104, 62]], [0.3, [118, 128, 76]], [0.55, [140, 116, 88]], [0.8, [150, 146, 140]], [0.93, [236, 238, 242]], [1, [255, 255, 255]]]; t = Math.max(0, Math.min(1, t));
    for (let q = 1; q < S.length; q++) if (t <= S[q][0]) { const a = S[q - 1], b = S[q], f = (t - a[0]) / (b[0] - a[0]); return [0, 1, 2].map((n) => a[1][n] + (b[1][n] - a[1][n]) * f); } return S[S.length - 1][1]; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k2 = j * N + i, hx = hN[j * N + Math.min(N - 1, i + 1)] - hN[j * N + Math.max(0, i - 1)], hz = hN[Math.min(N - 1, j + 1) * N + i] - hN[Math.max(0, j - 1) * N + i];
    const nx = -hx / (2 * cell), nz = -hz / (2 * cell), nl = Math.hypot(nx, 1, nz), lit = Math.max(0, (nx * sun[0] + sun[1] + nz * sun[2]) / nl), sh = 0.38 + 0.75 * lit;
    const col = band(Math.min((hN[k2] - lo) / Math.max(1, hi - lo), hN[k2] > 2700 ? 1 : 0.8)); /* (grey-white only above 2700 m: the Grand Canyon's high rim is not snow) */ img[k2 * 4] = Math.min(255, col[0] * sh); img[k2 * 4 + 1] = Math.min(255, col[1] * sh); img[k2 * 4 + 2] = Math.min(255, col[2] * sh); img[k2 * 4 + 3] = 255; }
  return img;
}

// ---------- (step 3) detail on demand ----------
// Look at an area and pinch (with Pinch: builds detail chosen at your feet): the nine elevation tiles at zoom 15 round
// it are fetched (each about 1.2 km across at the equator, one height every 5 m or so) and built into a patch of finer
// ground laid over the place. Under a patch the coarse ground is let down out of sight. Up to three patches are kept.
const PM = 257, DETAIL_Z = 15, SINK = 400; let patches = [], pinchBuilds = false, building = false, patchMs = 0, patchesBuilt = 0, patchErr = '';
function clearPatches() { for (const p of patches) { world.remove(p.mesh); p.mesh.geometry.dispose(); p.tex.dispose(); p.mesh.material.dispose(); } patches = []; }
function coarseHeights() { if (!terrain) return; const pos = terrain.geometry.attributes.position.array;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k2 = j * M + i, x = (i / (M - 1) - 0.5) * size, z = (j / (M - 1) - 0.5) * size, edge = (size / (M - 1)) * 1.01;
    const under = patches.some((p) => x > p.x0 + edge && x < p.x0 + p.size - edge && z > p.z0 + edge && z < p.z0 + p.size - edge); pos[k2 * 3 + 1] = heights[k2] - (under ? SINK : 0); }
  terrain.geometry.attributes.position.needsUpdate = true; }
async function buildPatch(x, z) {
  if (!frame || building) return; building = true; const t0 = performance.now(); note('building detail');
  try {
    const ll = frameLatLon(x, z), m = mercator(ll.lat, ll.lon, DETAIL_Z), x0 = Math.floor(m.x) - 1, y0 = Math.floor(m.y) - 1, N = 768;
    const c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
    await Promise.all([0, 1, 2].flatMap((j) => [0, 1, 2].map(async (i) => { const r = await fetch(TILES + DETAIL_Z + '/' + (x0 + i) + '/' + (y0 + j) + '.png'); if (!r.ok) throw new Error('A detail tile could not load (' + r.status + ')'); g.drawImage(await createImageBitmap(await r.blob()), i * 256, j * 256); })));
    const px = g.getImageData(0, 0, N, N).data, hN = new Float32Array(N * N); for (let q = 0; q < N * N; q++) hN[q] = px[q * 4] * 256 + px[q * 4 + 1] + px[q * 4 + 2] / 256 - 32768;
    // where the patch lies in the place's own metres: the zoom-15 corner in zoom-12 tiles, by the same straight sum
    const sc = 2 ** (DETAIL_Z - frame.z), pxs = ((x0 / sc - frame.x0) / 3 - 0.5) * frame.size, pzs = ((y0 / sc - frame.y0) / 3 - 0.5) * frame.size, psize = ((3 / sc) / 3) * frame.size;
    const ph = new Float32Array(PM * PM), st = (N - 1) / (PM - 1);
    for (let j = 0; j < PM; j++) for (let i = 0; i < PM; i++) { const fx = i * st, fz = j * st, a = Math.min(N - 2, fx | 0), b = Math.min(N - 2, fz | 0), u = fx - a, v = fz - b;
      ph[j * PM + i] = hN[b * N + a] * (1 - u) * (1 - v) + hN[b * N + a + 1] * u * (1 - v) + hN[(b + 1) * N + a] * (1 - u) * v + hN[(b + 1) * N + a + 1] * u * v - base; }
    const geo2 = new THREE.BufferGeometry(), pos = new Float32Array(PM * PM * 3), uvs = new Float32Array(PM * PM * 2), idx = new Uint32Array((PM - 1) * (PM - 1) * 6); let n = 0;
    for (let j = 0; j < PM - 1; j++) for (let i = 0; i < PM - 1; i++) { const a = j * PM + i, b = a + 1, c2 = a + PM, d = c2 + 1; idx.set([a, c2, b, b, c2, d], n); n += 6; }
    for (let j = 0; j < PM; j++) for (let i = 0; i < PM; i++) { const k2 = j * PM + i; pos[k2 * 3] = pxs + (i / (PM - 1)) * psize; pos[k2 * 3 + 1] = ph[k2]; pos[k2 * 3 + 2] = pzs + (j / (PM - 1)) * psize; uvs[k2 * 2] = i / (PM - 1); uvs[k2 * 2 + 1] = j / (PM - 1); }
    geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo2.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo2.setIndex(new THREE.BufferAttribute(idx, 1)); geo2.computeBoundingSphere();
    const tex = new THREE.DataTexture(colourise(hN, N, psize / N), N, N, THREE.RGBAFormat); for (const k2 of ['flipY', 'colorSpace', 'magFilter', 'minFilter', 'generateMipmaps', 'anisotropy']) tex[k2] = terrainTex[k2]; tex.needsUpdate = true;
    const mesh = new THREE.Mesh(geo2, new THREE.MeshBasicNodeMaterial({ map: tex })); mesh.frustumCulled = false; world.add(mesh);
    patches.push({ mesh, tex, x0: pxs, z0: pzs, size: psize, h: ph }); if (patches.length > 3) { const o = patches.shift(); world.remove(o.mesh); o.mesh.geometry.dispose(); o.tex.dispose(); o.mesh.material.dispose(); }
    coarseHeights(); if (mode === 'stand') setMode('stand', spot.x, spot.z);
    patchMs = performance.now() - t0; patchesBuilt++; patchErr = '';
    hint('Detail built', Math.round(psize / 100) / 10 + ' km across, one height every ' + Math.round((psize / (PM - 1)) * 10) / 10 + ' m, in ' + (patchMs / 1000).toFixed(1) + ' s');
  } catch (e) { patchErr = e.message; hint('No detail', e.message); }
  building = false;
}

// the height of the ground (metres above the lowest point) at x, z in the terrain's own metres; NaN off the edge
function hAt(x, z) { if (!heights) return NaN;
  for (let q = patches.length - 1; q >= 0; q--) { const p = patches[q], fx = ((x - p.x0) / p.size) * (PM - 1), fz = ((z - p.z0) / p.size) * (PM - 1);
    if (fx >= 0 && fz >= 0 && fx <= PM - 1 && fz <= PM - 1) { const i = Math.min(PM - 2, fx | 0), j = Math.min(PM - 2, fz | 0), u = fx - i, v = fz - j, G = p.h;
      return G[j * PM + i] * (1 - u) * (1 - v) + G[j * PM + i + 1] * u * (1 - v) + G[(j + 1) * PM + i] * (1 - u) * v + G[(j + 1) * PM + i + 1] * u * v; } }
  const fx = (x / size + 0.5) * (M - 1), fz = (z / size + 0.5) * (M - 1); if (fx < 0 || fz < 0 || fx > M - 1 || fz > M - 1) return NaN;
  const i = Math.min(M - 2, fx | 0), j = Math.min(M - 2, fz | 0), u = fx - i, v = fz - j, G = heights;
  return G[j * M + i] * (1 - u) * (1 - v) + G[j * M + i + 1] * u * (1 - v) + G[(j + 1) * M + i] * (1 - u) * v + G[(j + 1) * M + i + 1] * u * v; }

// the two ways of seeing it: a model on a table 1.4 m across, its heights 1.5 times, or at full size with you standing at a spot
// The terrain is turned so its north lies where the compass says north is (step 2), slowly, so the ground does not swing.
let northYaw = 0, northTarget = 0, northKnown = false, northAcc = -1;
const UP = new THREE.Vector3(0, 1, 0), wp = new THREE.Vector3();
function setMode(m, x, z) {
  mode = m; world.rotation.y = northYaw;
  if (m === 'table') { const s = TABLE_W / size; world.scale.set(s, s * TABLE_EX, s); world.position.set(0, -0.62, -1.15); tableTop.visible = true; scene.fog = null; scene.background.set(0x1b2430); }
  else { spot = { x, z }; const g = hAt(x, z); world.scale.set(1, 1, 1); wp.set(x, standY(Number.isNaN(g) ? 0 : g) + EYE_H, z).applyAxisAngle(UP, northYaw).negate(); world.position.copy(wp); tableTop.visible = false; scene.fog = fog; scene.background.set(0x9cc0e0); }
  world.updateMatrixWorld(true); setCam();
}
// Your height: on the ground, unless you are following the GPS and it says you are well above the ground (a tower, a
// bridge, a plane), by more than its own error. The phone's barometer would say it better, but Safari does not let a
// web page read it (checked 7 Dec 2026); an app wrapped round this page could.
let gpsAbove = null; /* (how far above the ground the GPS puts you, in metres, for the report) */
function standY(g) { if (!(following && geo && geo.alt != null && siteKey === 'here')) return g;
  gpsAbove = geo.alt - (g + base); return gpsAbove > Math.max(3, geo.altAcc || 99) ? g + gpsAbove : g; }
function standHere() { if (!here || !geo) return; const p = hereXZ(geo.lat, geo.lon); following = true; setMode('stand', p.x, p.z); makePanels(); }
// each picture: north eased toward the compass's, and, while following, your spot eased toward the GPS's
function settle(dt) {
  let d = northTarget - northYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  const step = Math.min(Math.abs(d), (Math.abs(d) > 20 * D ? 90 : 3) * D * dt); /* (a big first turn quickly, while you look; small ones at 3 degrees a second) */
  let moved = false; if (step > 1e-5) { northYaw += Math.sign(d) * step; moved = true; }
  if (following && here && geo && mode === 'stand' && siteKey === 'here') { const p = hereXZ(geo.lat, geo.lon), dx = p.x - spot.x, dz = p.z - spot.z, dist = Math.hypot(dx, dz);
    if (dist > 0.05) { const k = Math.min(1, dt * 1.5); spot.x += dx * k; spot.z += dz * k; moved = true; } }
  if (moved) { if (mode === 'stand') setMode('stand', spot.x, spot.z); else setMode('table'); }
}
let fog = null;
function setCam() { const near = mode === 'table' ? 0.05 : 0.3, far = mode === 'table' ? 60 : 3 * size; if (cam.near !== near || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); lens.key = ''; } }

// ---------- what you look at ----------
// The ring in the middle of the view; where its line meets the ground, a marker. The line is followed through the
// terrain's grid in steps, then narrowed down, so no triangle by triangle search is needed (fast enough for each picture).
let ring = null, marker = null, aimed = null, aimedPanel = null;
const rayO = new THREE.Vector3(), rayD = new THREE.Vector3(), inv = new THREE.Matrix4(), lo3 = new THREE.Vector3(), ld3 = new THREE.Vector3();
function groundHit() {
  if (!heights) return null; inv.copy(world.matrixWorld).invert();
  lo3.copy(rayO).applyMatrix4(inv); ld3.copy(rayO).add(rayD).applyMatrix4(inv).sub(lo3); const len = ld3.length(); ld3.divideScalar(len);
  const step = size / (M - 1) / 2, maxT = mode === 'table' ? size * 2 : size * 1.5; let t = 0, prev = 0;
  // start where the line enters the grid's square
  for (; t < maxT; t += step) { const x = lo3.x + ld3.x * t, z = lo3.z + ld3.z * t, y = lo3.y + ld3.y * t, h = hAt(x, z);
    if (!Number.isNaN(h) && y <= h) { let a = prev, b = t; for (let q = 0; q < 12; q++) { const mdl = (a + b) / 2, hm = hAt(lo3.x + ld3.x * mdl, lo3.z + ld3.z * mdl); if (lo3.y + ld3.y * mdl <= hm) b = mdl; else a = mdl; }
      return { x: lo3.x + ld3.x * b, z: lo3.z + ld3.z * b, y: hAt(lo3.x + ld3.x * b, lo3.z + ld3.z * b), t: b }; }
    if (ld3.y > 0 && y > 9000) break; prev = t; }
  return null;
}

// ---------- your hand, as the camera sees it ----------
// The hand finder's 21 points (in parts of the camera's picture) are drawn as joints and bones 45 cm ahead, in
// the direction the camera sees each one, as VR Portal does: amber, and green while pinching. The back camera looks the
// same way as your eyes, so the drawn hand sits about where your real hand is.
const BONES = [0, 1, 1, 2, 2, 3, 3, 4, 0, 5, 5, 6, 6, 7, 7, 8, 5, 9, 9, 10, 10, 11, 11, 12, 9, 13, 13, 14, 14, 15, 15, 16, 13, 17, 0, 17, 17, 18, 18, 19, 19, 20];
let handJoints = null, handBones = null, handPtsIn = null, camAcross = 68, picAspect = 0.5625, rot = 0;
const hp = new THREE.Vector3(), mtx = new THREE.Matrix4();
function makeHand() {
  handJoints = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0042, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc94a, depthTest: false, transparent: true, opacity: 0.95, fog: false }), 21);
  handJoints.renderOrder = 40; handJoints.frustumCulled = false; handJoints.visible = false; cam.add(handJoints);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 3), 3));
  handBones = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffc94a, depthTest: false, transparent: true, opacity: 0.8, fog: false }));
  handBones.renderOrder = 39; handBones.frustumCulled = false; handBones.visible = false; cam.add(handBones);
}
const jp = new Float32Array(63);
function placeHand(now) {
  const on = !!handPtsIn && now - handSeen < 300; handJoints.visible = handBones.visible = on; if (!on) return;
  const k = 2 * Math.tan((camAcross * D) / 2), c = Math.cos(rot * D), sn = Math.sin(rot * D), H2 = handPtsIn;
  for (let i = 0; i < 21; i++) { const px = (H2[i * 3] - 0.5) * k, py = (0.5 - H2[i * 3 + 1]) * k * picAspect;
    hp.set(px * c - py * sn, px * sn + py * c, -1).normalize().multiplyScalar(0.45); jp[i * 3] = hp.x; jp[i * 3 + 1] = hp.y; jp[i * 3 + 2] = hp.z; mtx.makeTranslation(hp.x, hp.y, hp.z); handJoints.setMatrixAt(i, mtx); }
  const bp = handBones.geometry.attributes.position.array; for (let b = 0; b < BONES.length; b++) { bp[b * 3] = jp[BONES[b] * 3]; bp[b * 3 + 1] = jp[BONES[b] * 3 + 1]; bp[b * 3 + 2] = jp[BONES[b] * 3 + 2]; }
  handBones.geometry.attributes.position.needsUpdate = true; handJoints.instanceMatrix.needsUpdate = true;
  const col = pinch ? 0x6fe39a : 0xffc94a; handJoints.material.color.set(col); handBones.material.color.set(col);
}

// ---------- the panels at your feet: the places, and the way back to the table ----------
// They show when you look more than 50 degrees down, laid out round the way you were facing then, 1.1 m off.
let panels = [], menuOn = false, menuYaw = 0;
function textPanel(lines, wide, tall, opts = {}) {
  const px = 512, c = new OffscreenCanvas(px, Math.round((px * tall) / wide)), g = c.getContext('2d');
  const draw = (lit) => { g.clearRect(0, 0, c.width, c.height); g.fillStyle = lit ? 'rgba(255,216,138,0.95)' : opts.bg || 'rgba(16,24,34,0.86)'; const r = 26;
    g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, r); g.fill(); g.lineWidth = 4; g.strokeStyle = lit ? '#fff3d6' : 'rgba(255,255,255,0.35)'; g.stroke();
    g.fillStyle = lit ? '#1b1300' : '#eef3f8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length; lines.forEach((l, q) => { g.font = (q === 0 ? '700 ' : '500 ') + (q === 0 ? opts.big || 46 : opts.small || 30) + 'px system-ui, -apple-system, sans-serif'; g.fillText(l, c.width / 2, (c.height * (q + 0.5 + (n === 1 ? 0 : 0.05 * (q ? 1 : -1)))) / n, c.width - 40); });
    tex.needsUpdate = true; };
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 20; draw(false); m.userData.draw = draw; m.userData.lit = false; return m;
}
const menu = new THREE.Group();
function makePanels() {
  for (const p of panels) { menu.remove(p); p.geometry.dispose(); p.material.map.dispose(); p.material.dispose(); } panels = [];
  const items = [];
  if (geo && !(siteKey === 'here' && following)) items.push({ lines: ['Where I am', 'GPS, ' + Math.round(geo.acc) + ' m'], act: () => blink(() => { if (siteKey === 'here' && here && Math.hypot(hereXZ(geo.lat, geo.lon).x, hereXZ(geo.lat, geo.lon).z) < here.size * 0.35) standHere(); else loadSite('here').catch((e) => { self.postMessage({ error: e.message }); hint('Where you are', e.message); }); }) });
  items.push({ lines: [pinchBuilds ? 'Pinch: builds detail' : 'Pinch: moves you', 'pick to change'], act: () => { pinchBuilds = !pinchBuilds; makePanels(); } });
  if (mode === 'stand') items.push({ lines: ['Back to the table'], act: () => { setMode('table'); makePanels(); hint(site.name, 'Look at a spot and pinch to stand there.'); } });
  for (const [k, s] of Object.entries(SITES)) items.push({ lines: [s.name.split(',')[0], k === siteKey ? 'here now' : (s.name.split(',')[1] || '').trim()], act: () => { if (k !== siteKey) blink(() => loadSite(k).catch((e) => self.postMessage({ error: e.message }))); } });
  items.forEach((it, q) => { const p = textPanel(it.lines, 0.3, 0.13); p.userData.act = it.act; p.userData.slot = q - (items.length - 1) / 2; panels.push(p); menu.add(p); });
  placeMenu();
}
function placeMenu() { const y = menuYaw * D, pitch = -56 * D, r = 1.05, cx = -Math.sin(y) * Math.cos(pitch) * r, cy = Math.sin(pitch) * r, cz = -Math.cos(y) * Math.cos(pitch) * r;
  for (const p of panels) { const off = p.userData.slot * 0.33; p.position.set(cx + Math.cos(y) * off, cy, cz - Math.sin(y) * off); p.lookAt(0, 0, 0); } } /* (in a row across the way you faced, 33 cm apart, each turned to you) */
const fwd = new THREE.Vector3(); const plane = new THREE.Plane(), hitP = new THREE.Vector3(), lp = new THREE.Vector3(), r3 = new THREE.Ray();
function panelHit() { if (!menuOn) return null; r3.set(rayO, rayD); let best = null, bt = 1e9;
  for (const p of panels) { p.updateMatrixWorld(); plane.setFromNormalAndCoplanarPoint(fwd.set(0, 0, 1).applyQuaternion(p.quaternion), p.position); if (!r3.intersectPlane(plane, hitP)) continue;
    lp.copy(hitP); p.worldToLocal(lp); const g = p.geometry.parameters; if (Math.abs(lp.x) <= g.width / 2 && Math.abs(lp.y) <= g.height / 2) { const t = hitP.distanceTo(rayO); if (t < bt) { bt = t; best = p; } } }
  return best; }

// a line of words that floats ahead for a few seconds
let hintMesh = null, hintUntil = 0;
function hint(title, line) { if (hintMesh) { scene.remove(hintMesh); hintMesh.material.map.dispose(); hintMesh.material.dispose(); hintMesh.geometry.dispose(); }
  hintMesh = textPanel([title, line], 0.62, 0.12, { big: 40, small: 22, bg: 'rgba(12,18,26,0.8)' }); fwd.set(0, 0, -1).applyQuaternion(head); const hy = Math.atan2(-fwd.x, -fwd.z); hintMesh.position.set(-Math.sin(hy) * 1.4, 0.3, -Math.cos(hy) * 1.4); hintMesh.lookAt(0, 0, 0); scene.add(hintMesh); /* (placed in the world ahead of you and a little up, not fixed to the head) */ hintUntil = performance.now() + 6000; }

// ---------- moving: a short blink to black, the move, and back (a glide at this scale would make you sick) ----------
let fade = null, fadeT = 0, fadeAct = null, moves = 0, picks = 0, missed = 0;
function blink(act) { if (fadeAct) return; fadeAct = act; fadeT = performance.now(); }
function fadeStep(now) { if (!fadeAct && fade.material.opacity === 0) return; const e = now - fadeT, half = 140;
  if (fadeAct && e >= half) { const a = fadeAct; fadeAct = null; fadeT = now; note('moving'); try { a(); } catch (er) { self.postMessage({ error: er.message }); } fade.material.opacity = 1; return; }
  fade.material.opacity = fadeAct ? Math.min(1, e / half) : Math.max(0, 1 - e / half); fade.visible = fade.material.opacity > 0; }

function pick() {
  if (!ready || fadeAct) return; picks++; note('a pick');
  if (aimedPanel) { aimedPanel.userData.act(); return; }
  if (!aimed) { missed++; return; } const x = aimed.x, z = aimed.z;
  if (pinchBuilds) { if (!building) { hint('Building detail', 'Fetching the elevation round that spot...'); buildPatch(x, z); } return; }
  moves++;
  if (mode === 'table') blink(() => { following = false; setMode('stand', x, z); makePanels(); hint(site.name.split(',')[0], 'Pinch on the ground to walk there. Look at your feet for the table.'); });
  else blink(() => { if (following) { following = false; makePanels(); } setMode('stand', x, z); });
}

// ---------- fitting each eye's picture to the viewer's lenses (VR Portal's own, VR-Portal-WebGpu src/draw-worker.js) ----------
// For the Google Cardboard of 2015, with the figures from Google's viewer profile: lenses 63.9 mm apart, 39.3 mm from
// the screen, their centres 35 mm above the edge the phone rests on, and a pincushion stretch of 1 + k1 r^2 + k2 r^4.
// Each eye is drawn flat into a picture of its own, then put on the screen through the opposite of the lens's stretch.
const VIEWER = { lensSep: 63.9, toScreen: 39.3, baseline: 35, k1: 0.33582564, k2: 0.55348791, maxDeg: 45 };
const PT_PER_MM = 460 / 3 / 25.4, BEZEL_MM = 2.8, EYE_CAP = 2200;
const lens = { on: true, size: 100, key: '', eyes: [], fov: null, ew: 0, eh: 0 };
const lensStretch = (r) => r * (1 + VIEWER.k1 * r * r + VIEWER.k2 * r * r * r * r);
let lensScene = null, lensCam = null;
function lensBuild() {
  const { Fn, uniform, uv, vec2, vec3, vec4, float, texture, smoothstep, length, dot, select, positionGeometry } = THREE.TSL;
  lensScene = new THREE.Scene(); lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  lens.eyes = [-1, 1].map((side) => {
    const rt = new THREE.RenderTarget(64, 64, { depthBuffer: true }); rt.depthTexture = new THREE.DepthTexture(64, 64, THREE.FloatType); /* (32-bit depth: a 16-bit one cannot tell 2 m from 20 km apart at full size) */ rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
    const U = { size: uniform(new THREE.Vector2(1, 1)), c: uniform(new THREE.Vector2(0.5, 0.5)), f: uniform(new THREE.Vector4(1, 1, 1, 1)), k: uniform(new THREE.Vector2(VIEWER.k1, VIEWER.k2)), rmax: uniform(1) };
    const map = texture(rt.texture), m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.vertexNode = vec4(positionGeometry.xy, 0, 1);
    m.colorNode = Fn(() => {
      const su = vec2(uv().x.mul(0.5).add(side < 0 ? 0 : 0.5), uv().y);
      const p = su.sub(U.c).mul(U.size), r2 = dot(p, p);
      const v = p.mul(float(1).add(r2.mul(U.k.x)).add(r2.mul(r2).mul(U.k.y)));
      const t = vec2(v.x.add(U.f.x).div(U.f.x.add(U.f.y)), v.y.add(U.f.z).div(U.f.z.add(U.f.w)));
      const shade = float(1).sub(smoothstep(U.rmax.mul(0.87), U.rmax, length(v)));
      const inside = t.x.greaterThanEqual(0).and(t.x.lessThanEqual(1)).and(t.y.greaterThanEqual(0)).and(t.y.lessThanEqual(1));
      return vec4(select(inside, map.sample(vec2(t.x, float(1).sub(t.y))).rgb.mul(shade), vec3(0)), 1);
    })();
    const g = new THREE.PlaneGeometry(1, 2); g.translate(side * 0.5, 0, 0);
    const q = new THREE.Mesh(g, m); q.frustumCulled = false; lensScene.add(q);
    const ec = new THREE.PerspectiveCamera(); ec.matrixAutoUpdate = false;
    return { side, rt, U, cam: ec };
  });
}
function lensFit(w, h) {
  const pr = renderer.getPixelRatio(), key = [w, h, pr, lens.size, cam.near, cam.far].join(); if (key === lens.key) return; lens.key = key;
  const mm = PT_PER_MM * (lens.size / 100), wmm = w / mm, hmm = h / mm, d = VIEWER.toScreen, cap = Math.tan(VIEWER.maxDeg * D);
  const see = (dist) => Math.min(cap, lensStretch(Math.max(0, dist) / d));
  const below = Math.min(hmm * 0.7, Math.max(hmm * 0.3, VIEWER.baseline - BEZEL_MM));
  const outer = see((wmm - VIEWER.lensSep) / 2), inner = see(VIEWER.lensSep / 2), down = see(below), up = see(hmm - below);
  lens.fov = { outer: Math.atan(outer) / D, inner: Math.atan(inner) / D, up: Math.atan(up) / D, down: Math.atan(down) / D };
  const perTan = d * mm * pr, k = Math.min(1, EYE_CAP / ((outer + inner) * perTan), EYE_CAP / ((up + down) * perTan));
  const ew = Math.max(64, Math.round((outer + inner) * perTan * k)), eh = Math.max(64, Math.round((up + down) * perTan * k)); lens.ew = ew; lens.eh = eh;
  const n = cam.near, f = cam.far;
  lens.eyes.forEach((e) => { const lft = e.side < 0 ? outer : inner, rgt = e.side < 0 ? inner : outer;
    e.U.size.value.set(wmm / d, hmm / d); e.U.rmax.value = cap;
    e.U.c.value.set(0.5 + (e.side * VIEWER.lensSep) / 2 / wmm, below / hmm); e.U.f.value.set(lft, rgt, down, up);
    e.cam.coordinateSystem = renderer.coordinateSystem;
    e.cam.projectionMatrix.makePerspective(-lft * n, rgt * n, up * n, -down * n, n, f, renderer.coordinateSystem);
    e.cam.projectionMatrixInverse.copy(e.cam.projectionMatrix).invert();
    e.rt.setSize(ew, eh); });
}
const eyeM = new THREE.Matrix4();
function lensRender() {
  lensFit(W, H); const half = stereo.eyeSep / 2;
  lens.eyes.forEach((e) => {
    e.cam.matrix.copy(cam.matrixWorld).multiply(eyeM.makeTranslation(e.side * half, 0, 0)); e.cam.matrixWorld.copy(e.cam.matrix); e.cam.matrixWorldInverse.copy(e.cam.matrixWorld).invert();
    renderer.setRenderTarget(e.rt); renderer.clear(); renderer.render(scene, e.cam); });
  renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.render(lensScene, lensCam);
}
function plainRender() { // each eye's plain view, side by side, when the lens fitting is switched off
  if (mono) { if (cam.aspect !== W / H) { cam.aspect = W / H; cam.fov = 70; cam.updateProjectionMatrix(); } renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.render(scene, cam); return; } /* (?mono=1: one picture, for showing on a screen) */
  cam.updateMatrixWorld(); stereo.update(cam); renderer.setScissorTest(true);
  [[stereo.cameraL, 0], [stereo.cameraR, W / 2]].forEach(([c, x]) => { renderer.setScissor(x, 0, W / 2, H); renderer.setViewport(x, 0, W / 2, H); renderer.render(scene, c); });
  renderer.setScissorTest(false);
}

// ---------- building the scene ----------
function build() {
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b2430); fog = new THREE.Fog(0x9cc0e0, 4000, 40000);
  cam = new THREE.PerspectiveCamera(80, W / 2 / H, 0.05, 60); scene.add(cam);
  stereo = new THREE.StereoCamera(); stereo.eyeSep = 0.064;
  scene.add(world);
  // the room the table stands in: the table, and a floor round you 1.6 m down
  tableTop = new THREE.Group(); scene.add(tableTop);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.04, 64), new THREE.MeshBasicMaterial({ color: 0x3a2f26 })); top.position.set(0, -0.66, -1.15); tableTop.add(top);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshBasicMaterial({ color: 0x232c38 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -EYE_H; tableTop.add(floor);
  ring = new THREE.Mesh(new THREE.RingGeometry(0.010, 0.014, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, fog: false })); ring.renderOrder = 30; ring.position.z = -1.25; cam.add(ring);
  marker = new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffd88a, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false })); marker.rotation.x = -Math.PI / 2; marker.renderOrder = 25; marker.visible = false; scene.add(marker);
  menu.visible = false; scene.add(menu);
  fade = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); fade.renderOrder = 50; fade.position.z = -0.33; /* (inside both near planes: 0.05 m on the table, 0.3 m at full size) */ fade.visible = false; cam.add(fade);
  makeHand(); lensBuild();
}

// ---------- each picture ----------
let prevNow = 0, worstWhy = '', last = 0, pictures = 0, late = 0, worst = 0, drawMs = [], sinceReport = 0, pinch = false, wasPinch = false, handSeen = 0;
function draw(now) {
  if (!going) return; raf(draw);
  if (last) { const gap = now - last; pictures++; if (gap > 25) late++; if (gap > worst) { worst = gap; worstWhy = gap > 100 ? (now - lastEvent.t < gap + 400 ? lastEvent.what : 'nothing the view had started') : ''; } } last = now;
  const t0 = performance.now(); settle(last ? Math.min(0.1, (now - prevNow) / 1000) : 0); prevNow = now;
  cam.quaternion.copy(head); cam.updateMatrixWorld();
  // what the ring is on
  rayO.setFromMatrixPosition(cam.matrixWorld); rayD.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const pitch = Math.asin(Math.max(-1, Math.min(1, rayD.y))) / D;
  if (!menuOn && pitch < -50) { menuOn = true; note('showing the places at your feet'); menuYaw = Math.atan2(-rayD.x, -rayD.z) / D; placeMenu(); } else if (menuOn && pitch > -35) menuOn = false;
  menu.visible = menuOn && ready;
  aimedPanel = panelHit(); for (const p of panels) { const lit = p === aimedPanel; if (p.userData.lit !== lit) { p.userData.lit = lit; p.userData.draw(lit); } }
  aimed = aimedPanel ? null : groundHit();
  if (aimed) { lp.set(aimed.x, aimed.y, aimed.z).applyMatrix4(world.matrixWorld); marker.position.copy(lp); const dist = lp.distanceTo(rayO); marker.scale.setScalar(Math.max(0.004, dist * 0.018)); marker.visible = true; } else marker.visible = false;
  // the hand: a pinch, or the viewer's button, picks
  if (pinch && !wasPinch) pick(); wasPinch = pinch;
  ring.material.color.set(pinch ? 0x7fe08a : performance.now() - handSeen < 400 ? 0xffd88a : 0xffffff);
  if (hintMesh) hintMesh.visible = performance.now() < hintUntil && !menuOn;
  placeHand(performance.now()); fadeStep(now);
  if (lens.on) lensRender(); else plainRender();
  drawMs.push(performance.now() - t0);
  if (now - sinceReport >= 1000) { sinceReport = now;
    self.postMessage({ stats: { pictures, late, worst, drawMs: drawMs.length ? drawMs.reduce((a, b) => a + b, 0) / drawMs.length : 0, backend, lens: lens.on ? { size: lens.size, fov: lens.fov, ew: lens.ew, eh: lens.eh } : null, picks, moves, missed, worstWhy, detail: { built: patchesBuilt, ms: patchMs, err: patchErr, on: pinchBuilds }, compass: northKnown ? { acc: northAcc, yaw: Math.round(((northYaw / D) % 360 + 360) % 360) } : null, gps: geo ? { acc: geo.acc, alt: geo.alt, altAcc: geo.altAcc, above: gpsAbove, following, where: here && siteKey === 'here' } : null, mode: mode === 'table' ? 'on the table' : 'standing at full size', site: site ? site.name : '', buildMs, hand: performance.now() - handSeen < 1000 } });
    pictures = 0; late = 0; worst = 0; worstWhy = ''; drawMs = []; }
}

self.onmessage = async (e) => { const m = e.data;
  try {
    if (m.canvas) { mono = !!m.mono; if (mono) lens.on = false; W = m.w; H = m.h; dpr = m.dpr || 1; SITES = m.sites || {}; Object.assign(lens, m.lens || {});
      renderer = new THREE.WebGPURenderer({ canvas: m.canvas, antialias: false, forceWebGL: !!m.webgl });
      renderer.onDeviceLost = (info) => self.postMessage({ error: 'The graphics chip was lost: ' + ((info && info.message) || '') });
      await renderer.init(); backend = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
      renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); build();
      await loadSite(m.site); await warm(); ready = true; if (pendingSite && pendingSite !== siteKey) { const k = pendingSite; pendingSite = null; await loadSite(k); } if (wantGo) { going = true; last = 0; raf(draw); } }
    if (m.site && !m.canvas) { if (!ready) pendingSite = m.site; else if (m.site !== siteKey) await loadSite(m.site); }
    if (m.go) { if (m.size) { W = m.size.w; H = m.size.h; if (renderer) { renderer.setSize(W, H, false); cam.aspect = W / 2 / H; cam.updateProjectionMatrix(); lens.key = ''; } }
      if (ready) { if (!going) { going = true; last = 0; raf(draw); } } else wantGo = true; }
    if (m.size && !m.go && renderer) { W = m.size.w; H = m.size.h; renderer.setSize(W, H, false); cam.aspect = W / 2 / H; cam.updateProjectionMatrix(); lens.key = ''; }
    if (m.pinchBuilds != null) { pinchBuilds = !!m.pinchBuilds; if (ready) makePanels(); }
    if (m.geo) { const first = !geo; geo = m.geo; if (first && ready) makePanels(); }
    if (m.north != null) { northTarget = m.north; northAcc = m.northAcc; if (!northKnown) { northKnown = true; } }
    if (m.cam) { if (m.cam.w && m.cam.h) picAspect = Math.min(m.cam.w, m.cam.h) / Math.max(m.cam.w, m.cam.h); if (m.cam.across) camAcross = m.cam.across; }
    if (m.size && m.size.rot != null) rot = m.size.rot;
    if (m.lens) { Object.assign(lens, m.lens); if (mono) lens.on = false; lens.key = ''; }
    if (m.head) head.fromArray(m.head);
    if (m.tap) pick();
    if (m.stop) going = false;
    if (m.handPort) m.handPort.onmessage = (ev) => { const h = ev.data; if (h.hand) { handSeen = performance.now(); pinch = !!h.pinch; handPtsIn = h.hand; } else pinch = false; };
  } catch (er) { self.postMessage({ error: (er && er.message) || String(er) }); }
};
let wantGo = false, pendingSite = null, mono = false;
// Before Start, everything that can show is drawn once, out of sight of the person (the start page covers the screen):
// the places at your feet, the words ahead, the marker and the blink. Their graphics-chip programs are made now, not
// the first time each shows (on the phone, 7 Dec 2026, one picture came 399 ms late).
async function warm() {
  const was = [menu.visible, marker.visible, fade.visible, fade.material.opacity, hintMesh ? hintMesh.visible : false];
  menu.visible = true; marker.visible = true; handJoints.visible = handBones.visible = true; fade.visible = true; fade.material.opacity = 0.01; if (hintMesh) hintMesh.visible = true;
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, cam); } catch (e) {}
  if (lens.on) lensRender(); else plainRender();
  for (const p of panels) { p.userData.draw(true); } if (lens.on) lensRender(); for (const p of panels) { p.userData.draw(false); p.userData.lit = false; }
  [menu.visible, marker.visible, fade.visible, fade.material.opacity] = was; handJoints.visible = handBones.visible = false; if (hintMesh) hintMesh.visible = was[4];
}
