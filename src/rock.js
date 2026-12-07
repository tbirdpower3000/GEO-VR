// Scan a rock (rock.html): a rock on a table, scanned with the phone in your hand (no viewer, no map, no GPS needed).
// In the iPhone app, ARKit follows the phone and the LiDAR measures distances; a few times a second the page takes the
// camera's picture and the distances from the app (the "photo" and "depth" methods it already has) and hands them to
// its own thread (src/rock-worker.js), which merges them into the rock's shape (src/rock-fuse.js). The shape so far is
// shown turning below the camera's picture; when you finish it is kept with the other saved scans (src/scans.js).
// Away from the app (a computer, Safari) the same steps run on a made-up rock (src/rock-fake.js), to see how it works.
// ?view=NAME shows a saved scan turning, nothing more.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.module.js';
import { inApp } from './barometer.js';
import { arAvailable, arStart, arStop, arDepth, ar } from './arkit.js';
import { saveScan, saveInfo, shareScan, scansHere, readScan, fromGlb } from './scans.js';
import { measure } from './rock-fuse.js';
const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search), cap = window.Capacitor;
const st = window.rockScan = { textured: false, mode: 'idle', fake: false, frames: 0, used: 0, dist: 0, shapes: 0, saved: '', why: '', size: 'small', loopFps: 0, facts: null };

// ---------- the turning model ----------
const view = $('model'), renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); view.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x131b20);
const camera = new THREE.PerspectiveCamera(32, 1, 0.005, 20);
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f44, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.4, 1, 0.6); scene.add(sun);
const turn = new THREE.Group(); scene.add(turn);
const plate = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color: 0x202c35 })); plate.rotation.x = -Math.PI / 2; turn.add(plate);
let rock = null, radius = 0.1, yaw = 0, pitch = 0.45, zoom = 1, dragging = null, lastT = performance.now();
const LIN = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function setShape(pos, col, idx, centre, uv, image) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(pos.length), c = new Float32Array(pos.length), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  centre = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; /* (turned round its own middle, standing on the plate) */
  for (let i = 0; i < pos.length; i += 3) { p[i] = pos[i] - centre[0]; p[i + 1] = pos[i + 1] - centre[1]; p[i + 2] = pos[i + 2] - centre[2]; }
  for (let i = 0, n = pos.length / 3; i < n; i++) { if (col[i * 4 + 3]) { c[i * 3] = LIN(col[i * 4]); c[i * 3 + 1] = LIN(col[i * 4 + 1]); c[i * 3 + 2] = LIN(col[i * 4 + 2]); } else { c[i * 3] = 0.09; c[i * 3 + 1] = 0.11; c[i * 3 + 2] = 0.14; } }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere();
  if (rock) { rock.geometry.dispose(); turn.remove(rock); }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: !(uv && image), roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  if (uv && image) { /* (a photo scan: Apple's picture wrapped on it) */
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    createImageBitmap(new Blob([image.bytes], { type: image.type })).then((bm) => { const t = new THREE.Texture(bm); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; mat.map = t; mat.needsUpdate = true; st.textured = true; }).catch((e) => say('The rock\'s picture could not be shown: ' + ((e && e.message) || e))); }
  rock = new THREE.Mesh(g, mat); turn.add(rock);
  const bs = g.boundingSphere; radius = Math.max(0.03, bs.radius); plate.scale.setScalar(radius * 1.25); plate.position.y = -0.0005; turn.position.y = -bs.center.y; st.shapes++;
}
function frameCamera() { const half = Math.min(Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect)), (camera.fov * Math.PI) / 360), d = (radius / Math.sin(half)) * 1.1 / zoom; camera.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d); camera.lookAt(0, 0, 0); }
function resize() { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(view);
view.addEventListener('pointerdown', (e) => { dragging = { x: e.clientX, y: e.clientY, yaw, pitch }; view.setPointerCapture(e.pointerId); });
view.addEventListener('pointermove', (e) => { if (!dragging) return; yaw = dragging.yaw + (e.clientX - dragging.x) * 0.01; pitch = Math.max(-0.2, Math.min(1.4, dragging.pitch + (e.clientY - dragging.y) * 0.008)); });
view.addEventListener('pointerup', () => { dragging = null; }); view.addEventListener('pointercancel', () => { dragging = null; });
view.addEventListener('wheel', (e) => { zoom = Math.max(0.6, Math.min(4, zoom * Math.exp(-e.deltaY * 0.001))); e.preventDefault(); }, { passive: false });
let pinch0 = 0, zoom0 = 1; view.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { pinch0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); zoom0 = zoom; dragging = null; } });
view.addEventListener('touchmove', (e) => { if (e.touches.length === 2 && pinch0) { zoom = Math.max(0.6, Math.min(4, zoom0 * Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) / pinch0)); } });
function draw(t) { const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t; if (!dragging) yaw += dt * 0.45; turn.rotation.y = yaw; frameCamera(); renderer.render(scene, camera); pad(); requestAnimationFrame(draw); }
requestAnimationFrame(draw);

// ---------- the controller: the right bumper (or A) starts and finishes ----------
const was = {};
function pad() { for (const gp of (navigator.getGamepads ? navigator.getGamepads() : [])) { if (!gp) continue;
  for (const b of [5, 0]) { const down = !!(gp.buttons[b] && gp.buttons[b].pressed), k = gp.index + ':' + b; if (down && !was[k] && !$('go').disabled) $('go').click(); was[k] = down; } } }

// ---------- the scan ----------
const W = new Worker(new URL('./rock-worker.js', import.meta.url), { type: 'module' });
const waiting = new Map(); const ask = (msg, key, xfer) => new Promise((ok) => { waiting.set(key, ok); W.postMessage(msg, xfer || []); });
W.onerror = (e) => { st.why = 'the scan thread stopped: ' + ((e && e.message) || 'an error'); say(st.why); };
W.onmessage = (e) => { const m = e.data;
  if (m.shape) { setShape(m.shape.pos, m.shape.col, m.shape.idx, m.shape.centre); if (st.mode === 'scanning') $('modelNote').textContent = 'Seen so far: ' + Math.round(m.shape.seen * 100) + '% of its surface has colour. Dark parts are not seen yet.'; }
  if (m.error) { st.why = m.error; say('Something went wrong: ' + m.error); }
  for (const [k, ok] of waiting) if (m[k] !== undefined) { waiting.delete(k); ok(m); } };
const say = (t) => { $('msg').textContent = t; };
const call = (pl, m, o) => cap.nativePromise(pl, m, o || {});

// one picture and its distances, from the app (or the made-up rock)
let fakeT = 0;
async function grab() {
  if (st.fake) { fakeT += 0.27; const r = await ask({ fake: { t: fakeT } }, 'fakeFrame'); return { photo: r.fakeFrame.photo, depth: r.fakeFrame.depth, jpeg: null }; }
  const p = await call('ARTracking', 'photo', { width: 360 }), d = await arDepth(); return { photo: p.jpeg, depth: d, jpeg: p.jpeg };
}
let looping = false, ticks = [];
async function loop() {
  if (looping) return; looping = true;
  while (st.mode === 'aiming' || st.mode === 'scanning') {
    try { const g = await grab(); if (g.jpeg) $('camImg').src = 'data:image/jpeg;base64,' + g.jpeg; else if (g.photo && g.photo.px) fakePicture(g.photo);
      lastFrame = g; const r = await ask({ frame: { depth: g.depth, photo: g.photo, scan: st.mode === 'scanning' } }, 'framed'); st.dist = r.framed.dist; st.frames = r.framed.frames; st.used += r.framed.used; distHint(st.dist);
      const now = performance.now(); ticks.push(now); ticks = ticks.filter((x) => now - x < 3000); st.loopFps = ticks.length / 3; }
    catch (e) { st.why = (e && e.message) || String(e); say('The camera or the LiDAR did not answer: ' + st.why); await new Promise((r) => setTimeout(r, 500)); }
    if (st.fake) await new Promise((r) => setTimeout(r, 60)); }
  looping = false;
}
let lastFrame = null;
const fakeCanvas = document.createElement('canvas');
function fakePicture(p) { fakeCanvas.width = p.pw; fakeCanvas.height = p.ph; fakeCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.px), p.pw, p.ph), 0, 0); $('camImg').src = fakeCanvas.toDataURL('image/jpeg', 0.7); }
// how far the rock is: the LiDAR is at its best from about 20 to 40 cm
function distHint(d) { const ring = $('ring'), cm = Math.round(d * 100); ring.className = !d ? 'bad' : d < 0.18 || d > 0.5 ? 'bad' : 'good';
  const where = !d ? 'Nothing measured in the ring: aim it at the rock.' : d < 0.18 ? cm + ' cm: too close, the LiDAR cannot measure this near. Move back a little.' : d > 0.5 ? cm + ' cm: come closer (20 to 40 cm is best).' : cm + ' cm: a good distance.';
  const how = ar.on && ar.prev !== null && lastState && lastState !== 'normal' ? ' Tracking: ' + lastState + '.' : '';
  $('hint').textContent = (st.mode === 'scanning' ? 'Walk slowly round it. ' : 'Aim the ring at the rock, then Start. ') + where + how; }
let lastState = '';

// one GPS fix if it comes quickly; indoors there is often none, and the scan is kept as "indoors"
const geoOnce = () => new Promise((ok) => { if (!navigator.geolocation) return ok(null); const t = setTimeout(() => ok(null), 6000);
  navigator.geolocation.getCurrentPosition((p) => { clearTimeout(t); const c = p.coords; ok({ lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy }); }, () => { clearTimeout(t); ok(null); }, { enableHighAccuracy: false, maximumAge: 600000, timeout: 6000 }); });
let geoP = null;

async function start() {
  if (!lastFrame) { say('Waiting for the first picture.'); return; }
  const r = await ask({ start: { depth: lastFrame.depth, size: st.size } }, 'started');
  if (!r.started) { say(r.why); return; }
  st.mode = 'scanning'; st.used = 0; $('photoRow').hidden = true; $('go').textContent = 'Finish'; $('go').classList.add('stop'); $('sizes').hidden = true; $('intro').hidden = true;
  say('Scanning: a box ' + (st.size === 'large' ? '70' : '26') + ' cm across round where you aimed, in ' + r.started.cubeMm + ' mm cubes. The table is ' + Math.round((r.started.at[1] - r.started.table) * 100) + ' cm below the top of the rock.');
  if (!geoP) geoP = st.fake ? Promise.resolve(null) : geoOnce();
}
async function finish() {
  st.mode = 'finishing'; $('go').disabled = true; $('go').textContent = 'Making the rock…'; say('Putting the rock together…');
  while (looping) await new Promise((r) => setTimeout(r, 30));
  const geo = geoP ? await geoP : null, r = await ask({ finish: { geo } }, 'file');
  if (!st.fake) arStop();
  if (!r.file) { st.mode = 'aiming'; say('No rock was made: ' + r.why + '.'); $('go').disabled = false; $('go').textContent = 'Start'; $('go').classList.remove('stop'); if (!st.fake) beginAR(); else loop(); return; }
  const info = st.facts = r.file.info; st.mode = 'done';
  const g = fromGlb(r.file.glb); setShape(g.pos, g.col, g.idx, [0, 0, 0]);
  showFacts(info); $('cam').hidden = true; $('go').hidden = true; $('after').hidden = false; $('modelNote').textContent = 'Drag to turn it; pinch to zoom.';
  if (scansHere() && !st.fake) { try { await saveScan(info, r.file.glb); st.saved = info.name; say('Kept on this phone with your other scans (Files app: On My iPhone, GEO-VR, Scans, ' + info.name + '.glb).'); } catch (e) { say('It was not saved: ' + ((e && e.message) || e)); } }
  else { $('share').hidden = true; say('A made-up rock: not saved.'); }
}
function showFacts(info) { const s = info.size || [0, 0, 0], cm = (v) => (v * 100).toFixed(1);
  $('facts').hidden = false;
  $('facts').textContent = cm(s[0]) + ' x ' + cm(s[2]) + ' cm across, ' + cm(s[1]) + ' cm tall' + (info.volumeCm3 ? '; about ' + info.volumeCm3 + ' cm³' : '') + (info.seenShare != null ? '; ' + Math.round(info.seenShare * 100) + '% of it seen by the camera' : '') + (info.method ? '; ' + info.method.split(':')[0] : '') + (info.place ? '; ' + info.place : info.gps ? '; GPS ' + info.gps.lat.toFixed(4) + ', ' + info.gps.lon.toFixed(4) : '') + '.'; }

$('go').onclick = () => { if (st.mode === 'aiming') start(); else if (st.mode === 'scanning') finish(); else if (st.mode === 'idle' && st.fake) { st.mode = 'aiming'; $('cam').hidden = false; $('go').textContent = 'Start'; loop(); } };
for (const k of ['small', 'large']) $(k).onclick = () => { st.size = k; $('small').setAttribute('aria-pressed', k === 'small'); $('large').setAttribute('aria-pressed', k === 'large'); };
$('back').onclick = $('done').onclick = () => { arStop(); location.href = 'index.html'; };
$('again').onclick = () => location.reload();

// ---------- a photo scan: Apple's Object Capture (the app's native part, number 3) ----------
// Apple's own guided capture screen takes over; when it has built the rock, the app keeps it as .usdz and .glb in the
// Scans folder and the page writes the .json beside them, then shows it turning here.
const stamp = (d) => d.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
async function photoScan() {
  st.mode = 'photo'; while (looping) await new Promise((r) => setTimeout(r, 30)); arStop();
  $('cam').hidden = true; $('go').disabled = true; $('sizes').hidden = true; $('photoRow').hidden = true; $('intro').hidden = true;
  say('Apple\'s capture screen is open. Building the rock takes a few minutes after the photos; keep the app open.');
  const name = 'rock-photo-' + stamp(new Date()), gp = geoOnce();
  try {
    const r = await call('ObjectCapture', 'capture', { name }), geo = await gp, g = fromGlb(await readScan(name)), q = measure(g);
    const info = { name, time: new Date().toISOString(), kind: 'rock', method: 'Apple Object Capture: ' + r.photos + ' photos, built on the phone (reduced detail, the finest on an iPhone)', points: r.points, triangles: r.triangles,
      size: (r.size || q.size).map((v) => Math.round(v * 1000) / 1000), volumeCm3: Math.round(q.volume * 1e6), textured: !!r.textured, usdz: r.usdz, units: 'metres; y up; centred, standing on y = 0', gps: geo, note: '', ...(geo ? {} : { place: 'indoors (no GPS position)' }) };
    await saveInfo(info); st.facts = info; st.saved = name; st.mode = 'done';
    setShape(g.pos, g.col, g.idx, [0, 0, 0], g.uv, g.image); showFacts(info);
    $('go').hidden = true; $('after').hidden = false; $('modelNote').textContent = 'Drag to turn it; pinch to zoom.';
    say('Kept on this phone with your other scans (Files app: On My iPhone, GEO-VR, Scans, ' + name + '.glb and .usdz).');
  } catch (e) { const why = (e && e.message) || String(e);
    say(why === 'cancelled' ? 'Photo scan cancelled.' : 'The photo scan did not finish: ' + why); st.mode = 'idle'; $('go').disabled = false; $('sizes').hidden = false; beginAR(); showPhoto(); }
}
let photoOK = false;
function showPhoto() { $('photoRow').hidden = !photoOK; $('photoIntro').hidden = !photoOK; }
$('photoGo').onclick = photoScan;
$('share').onclick = () => st.saved && shareScan(st.saved).catch((e) => say(e.message));

async function beginAR() {
  st.mode = 'aiming'; $('cam').hidden = false;
  try { await arStart((p) => { lastState = p.s; }, () => {}, (why) => say('ARKit: ' + why), false); } catch (e) { st.why = (e && e.message) || String(e); say('ARKit did not start: ' + st.why); return; }
  $('go').disabled = false; loop();
}
(async () => {
  if (Q.get('view')) { /* a saved scan, turning */
    $('sizes').hidden = true; $('go').hidden = true; $('done').parentElement.hidden = false; $('again').hidden = true;
    try { const name = Q.get('view'), g = fromGlb(await readScan(name)); setShape(g.pos, g.col, g.idx, [0, 0, 0], g.uv, g.image); st.saved = name; st.mode = 'viewing'; showFacts(g.extras || {}); $('modelNote').textContent = 'Drag to turn it; pinch to zoom.'; }
    catch (e) { say('That scan could not be read: ' + ((e && e.message) || e)); } return; }
  const a = inApp ? await arAvailable() : null;
  $('intro').hidden = false;
  if (a && a.supported && a.lidar && !Q.has('fake')) {
    try { const oc = await call('ObjectCapture', 'available'); photoOK = !!(oc.capture && oc.build); } catch (e) { photoOK = false; } /* (an app without it, before number 3, says no such plugin) */
    showPhoto(); beginAR(); return; }
  st.fake = true; $('go').disabled = false; $('go').textContent = 'Try it with a made-up rock';
  say(inApp ? (a && a.supported ? 'This phone has no LiDAR, which Scan a rock needs (iPhone 12 Pro or a newer Pro).' : 'ARKit is not available here.') + ' You can still try it with a made-up rock.'
    : 'Scanning needs the GEO-VR iPhone app on an iPhone with LiDAR (12 Pro or a newer Pro). Here you can try it with a made-up rock.');
  if (Q.has('fake') && Q.has('auto')) $('go').click();
})();
