// GEO-VR's page. It asks for the motion sensor and the camera, starts two background threads (the view, and the hand
// finder), and sends the view the turn of the head, the pinches and the screen's size. The page itself draws nothing,
// so nothing it does can make a picture late. Head tracking, the quarter turn for rotation lock and the lens settings
// are VR Portal's own (VR-Portal-WebGpu, src/main.js), so the phone behaves the same in both.
const VERSION = '0.5.0';
const $ = (id) => document.getElementById(id);
const D = Math.PI / 180;
const Q = new URLSearchParams(location.search);
const AUTO = Q.get('auto') === '1', FAKE_HAND = Q.get('fakehand') === '1', WEBGL = Q.get('webgl') === '1' || location.hash === '#webgl';
const abs = () => performance.timeOrigin + performance.now();
$('ver').textContent = 'Version ' + VERSION;

// the lens settings are VR Portal's own: the same site, so the same saved settings
const LENS = (() => { let v = {}; try { v = JSON.parse(localStorage.getItem('vrLens') || '{}') || {}; } catch (e) {} return { on: v.on !== false, size: Math.min(125, Math.max(80, +v.size || 100)) }; })();
function lensSave() { LENS.on = $('lensOn').checked; LENS.size = +$('lensSize').value; $('lensSizeO').textContent = LENS.size + '%';
  try { localStorage.setItem('vrLens', JSON.stringify({ on: LENS.on, size: LENS.size })); } catch (e) {} if (worker) worker.postMessage({ lens: { ...LENS } }); }
if (Q.get('nolens') === '1') LENS.on = false; /* (for the checks) */
$('lensOn').checked = LENS.on; $('lensSize').value = LENS.size; $('lensSizeO').textContent = LENS.size + '%'; $('lensOn').onchange = lensSave; $('lensSize').oninput = lensSave;

// the places, from the terrain demo's own list
let SITES = {};
fetch('demo/sites/sites.json').then((r) => r.json()).then((s) => { SITES = s; const sel = $('site'); let last = ''; try { last = localStorage.getItem('geoSite') || ''; } catch (e) {}
  for (const [k, v] of Object.entries(s)) { const o = document.createElement('option'); o.value = k; o.textContent = v.name; if (k === last) o.selected = true; sel.appendChild(o); }
  { const o = document.createElement('option'); o.value = 'here'; o.textContent = 'Where I am (uses the GPS)'; if (last === 'here') o.selected = true; sel.appendChild(o); }
  drawStart(); /* (the view's thread starts with the page: the terrain is built and drawn once before Start) */ })
  .catch((e) => { $('msg').textContent = 'The list of places could not load: ' + e.message; });

// the phone's turn, for a phone held in a viewer with its screen to the eyes (VR Portal's sum, word for word)
const fromEuler = (x, y, z) => { const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3]; };
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const screenAngle = () => ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D;
let yaw0 = null;
function recenter() { yaw0 = null; }
// With rotation lock on, the page stays upright when the phone goes sideways into the viewer; the sensors show which
// way it was turned, and the whole view is drawn a quarter turn round to match (as in VR Portal).
const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0; let rot = 0;
function fit() { const pw = innerWidth, ph = innerHeight, land = !TOUCH || pw > ph; if (land) rot = 0;
  const turned = !land && rot !== 0, w = turned ? ph : pw, h = turned ? pw : ph, st = $('view').style;
  st.width = w + 'px'; st.height = h + 'px'; st.transform = 'translate(-50%, -50%) rotate(' + rot + 'deg)'; return { w, h, rot }; }
const turnOf = (e) => { let s = screenAngle(); let q = fromEuler((e.beta || 0) * D, (e.alpha || 0) * D, -(e.gamma || 0) * D);
  q = mul(q, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
  if (TOUCH && innerHeight > innerWidth) { const ry = 2 * (q[0] * q[1] + q[3] * q[2]), nr = ry > 0.6 ? 90 : ry < -0.6 ? -90 : Math.abs(ry) < 0.3 ? 0 : rot;
    if (nr !== rot) { rot = nr; recenter(); if (worker) worker.postMessage({ size: fit() }); } s = rot * D; }
  q = mul(q, [0, 0, Math.sin(-s / 2), Math.cos(-s / 2)]);
  if (yaw0 === null) { const f = [2 * (q[0] * q[2] + q[3] * q[1]), 2 * (q[1] * q[2] - q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])]; yaw0 = Math.atan2(f[0], f[2]); }
  return mul([0, Math.sin(-yaw0 / 2), 0, Math.cos(-yaw0 / 2)], q); };
const lookQ = (yawDeg, pitchDeg) => mul([0, Math.sin((yawDeg * D) / 2), 0, Math.cos((yawDeg * D) / 2)], [Math.sin((pitchDeg * D) / 2), 0, 0, Math.cos((pitchDeg * D) / 2)]);

// ---------- the hand finder: VR Portal's own thread (src/hand-worker.js), started with the page ----------
let handW = null, handBusy = false; const handStats = { ready: false, delegate: 'not started', looks: 0, found: 0, ms: [], pinches: 0, rust: false };
function handStart() {
  handW = new Worker('src/hand-worker.js');
  handW.onmessage = (e) => { const m = e.data;
    if (m.ready) { handStats.ready = true; handStats.delegate = m.delegate; $('handNote').textContent = 'Hand pinch ready'; }
    if (m.error) { handStats.delegate = 'not running: ' + m.error; $('handNote').textContent = 'Viewer button only (no hand finder)'; }
    if (m.done) handBusy = false;
    if (m.stats && running) { handStats.looks += m.stats.looks; handStats.found += m.stats.found; if (m.stats.looks) handStats.ms.push(m.stats.ms); handStats.pinches += m.stats.pinches; handStats.rust = m.stats.rust; } };
  handW.onerror = (e) => { handStats.delegate = 'not running: ' + (e.message || 'it stopped'); $('handNote').textContent = 'Viewer button only (no hand finder)'; };
  handW.postMessage({ start: { fake: FAKE_HAND } });
}
handStart();

// ---------- the view's thread ----------
let fixedLook = null; /* (for the checks: the made-up head held still) */
let siteSent = '';
// (step 2) the GPS and the compass
let gpsDenied = false, gpsWatch = null, gpsErr = '', lastGeo = null, gpsFixes = 0, compass = { n: 0, s: 0, c: 0, acc: -1, sent: 0 };
const GEO_FAKE = Q.get('geo'); /* (for the checks: ?geo=lat,lon,alt) */
function gotGeo(p) { const c = p.coords; gpsFixes++; lastGeo = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy, t: p.timestamp }; if (worker) worker.postMessage({ geo: lastGeo }); }
if (GEO_FAKE) { const [la, lo, al] = GEO_FAKE.split(',').map(Number); navigator.geolocation.watchPosition = (ok) => { setTimeout(() => ok({ coords: { latitude: la, longitude: lo, accuracy: 5, altitude: al == null || Number.isNaN(al) ? null : al, altitudeAccuracy: 4 }, timestamp: Date.now() }), 50); return 1; }; }
// iPhone's compass: webkitCompassHeading is the true heading of the same axis whose turn is alpha (counted the other
// way), so heading + alpha stays the same however the phone turns: where north lies in the motion sensor's own frame.
// Averaged over the readings, then put in the view's frame (less the straight ahead set at Start).
function compassFrom(e) { if (e.webkitCompassHeading == null || !(e.webkitCompassAccuracy >= 0)) return; const c = (e.webkitCompassHeading + e.alpha) * D;
  compass.s = compass.s * 0.97 + Math.sin(c); compass.c = compass.c * 0.97 + Math.cos(c); compass.n++; compass.acc = e.webkitCompassAccuracy;
  const now = performance.now(); if (worker && yaw0 !== null && now - compass.sent > 500) { compass.sent = now; worker.postMessage({ north: Math.atan2(compass.s, compass.c) - yaw0, northAcc: compass.acc }); } }
let worker = null, running = false, video = null, stream = null, sensor = false, timer = 0, startedAt = 0;
const stats = {}; let lastStats = null;
function drawStart() {
  const off = $('view').transferControlToOffscreen(), f = fit();
  worker = new Worker(new URL('./draw-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const m = e.data;
    if (m.error) { $('msg').textContent = m.error; if (/lost|device/i.test(m.error) && !WEBGL && !location.hash) { location.hash = 'webgl'; location.reload(); } }
    if (m.stats) { const s = m.stats; lastStats = s; stats.seconds++; stats.pictures += s.pictures; stats.late += s.late; if (stats.seconds > 2) stats.worst = Math.max(stats.worst, s.worst); stats.drawMs.push(s.drawMs); stats.backend = s.backend; stats.lens = s.lens; stats.picks = s.picks; stats.moves = s.moves; stats.missed = s.missed; if (stats.seconds > 2 && s.worst >= stats.worst) stats.worstWhy = s.worstWhy; stats.mode = s.mode; stats.compass = s.compass; stats.detail = s.detail; stats.gps = s.gps; stats.site = s.site; stats.buildMs = s.buildMs;
      $('live').textContent = s.pictures + ' pictures a second · ' + s.mode + ' · ' + (s.site || '') + (s.hand ? ' · hand seen' : ''); }
    if (m.saveSite) { try { localStorage.setItem('geoSite', m.saveSite); } catch (e) {} } };
  worker.onerror = (e) => { $('msg').textContent = 'The view stopped: ' + (e.message || 'an error'); };
  siteSent = $('site').value === 'here' ? Object.keys(SITES)[0] : $('site').value || Object.keys(SITES)[0]; $('site').onchange = () => { try { localStorage.setItem('geoSite', $('site').value); } catch (e) {} if (worker && $('site').value !== 'here') { siteSent = $('site').value; worker.postMessage({ site: siteSent }); } };
  worker.postMessage({ canvas: off, w: f.w, h: f.h, dpr: Math.min(devicePixelRatio || 1, 2.5), lens: { ...LENS }, webgl: WEBGL, sites: SITES, site: siteSent, mono: Q.get('mono') === '1' }, [off]);
}

async function start() {
  $('msg').textContent = '';
  if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) { $('msg').textContent = 'This browser cannot draw in a background thread (no OffscreenCanvas). Use Safari on iOS 17 or later, or a current Chrome.'; return; }
  if (!Object.keys(SITES).length) { $('msg').textContent = 'The list of places has not loaded yet.'; return; }
  try {
    if (!AUTO && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') throw new Error('The view follows your head with the motion sensor. Press Start again and choose Allow. If the question does not come up, close GEO-VR (or the Safari tab) and open it again.'); }
    if (!FAKE_HAND && navigator.mediaDevices && handW && !/^not running/.test(handStats.delegate)) {
      try { video = document.createElement('video'); video.playsInline = true; video.muted = true;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        video.srcObject = stream; await video.play(); } catch (e) { video = null; $('handNote').textContent = 'Viewer button only (no camera)'; handStats.delegate = 'no camera: ' + ((e && e.message) || e); } }
    // (step 2) the GPS: asked for here, on the start page, so its question never comes up inside the viewer
    if (navigator.geolocation && !gpsWatch) { gpsDenied = false; const first = new Promise((res) => { gpsWatch = navigator.geolocation.watchPosition((p) => { gotGeo(p); res(true); }, (er) => { gpsErr = er.message || 'refused'; gpsDenied = er.code === 1; if (gpsDenied) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; } res(false); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); });
      if ($('site').value === 'here') { $('msg').textContent = 'Finding where you are...'; const okGeo = await Promise.race([first, new Promise((r) => setTimeout(() => r(false), 12000))]); $('msg').textContent = '';
        if (!okGeo) throw new Error(gpsDenied && inAppUI
          ? 'Open the iPhone\'s Settings, tap GEO-VR, then Location, and choose While Using the App. Then press Start again.'
          : gpsDenied
          ? '1. In Safari, tap aA beside the address, then Website Settings.\n2. Set Location to Allow, then press Start again.\nIf it is already set: the iPhone\'s Settings, Privacy & Security, Location Services, Safari Websites, While Using the App.'
          : 'The GPS gave no position yet' + (gpsErr ? ' (' + gpsErr + ')' : '') + '. Try outdoors with a clear view of the sky, or choose a place instead.'); } }
  } catch (e) { $('msg').textContent = (e && e.message) || String(e); return; }
  for (const k of Object.keys(stats)) delete stats[k]; Object.assign(stats, { seconds: 0, pictures: 0, late: 0, worst: 0, drawMs: [] });
  Object.assign(handStats, { looks: 0, found: 0, ms: [], pinches: 0 });
  baroStart(); /* (in the iPhone app only) */
  $('panel').hidden = true; $('bar').hidden = false; $('out').hidden = true; running = true; startedAt = performance.now(); recenter();
  if (!worker) drawStart(); if (lastGeo) worker.postMessage({ geo: lastGeo }); if ($('site').value !== siteSent) { siteSent = $('site').value; worker.postMessage({ site: siteSent }); }
  worker.postMessage({ go: true, size: fit() });
  if (video) worker.postMessage({ cam: { w: video.videoWidth, h: video.videoHeight } }); /* (the hand is drawn where the camera sees it: its picture's shape) */
  // the hand thread talks to the view through a channel of its own
  if (handW) { const ch = new MessageChannel(); handW.postMessage({ port: ch.port1 }, [ch.port1]); worker.postMessage({ handPort: ch.port2 }, [ch.port2]); }
  addEventListener('resize', () => worker && worker.postMessage({ size: fit() }));
  // the head: the motion sensor, or for the checks a head that looks slowly round (?auto=1)
  if (AUTO) { const t0 = abs(); timer = setInterval(() => { const t = (abs() - t0) / 1000; worker.postMessage({ head: fixedLook ? lookQ(fixedLook[0], fixedLook[1]) : lookQ(20 * Math.sin(t * 0.6), -22 + 10 * Math.sin(t * 0.4)), t: abs() }); }, 16); }
  else { addEventListener('deviceorientation', onTurn); setTimeout(() => { if (!sensor) mouseLook(); }, 800); }
  // each camera picture, as it comes, to the hand finder (one at a time)
  if (video && handW) { const canFrame = typeof VideoFrame !== 'undefined';
    const onFrame = () => { if (!running) return; try { if (!handBusy) { const f = canFrame ? new VideoFrame(video) : null; if (f) { handBusy = true; handW.postMessage({ frame: f }, [f]); } } } catch (e) {}
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(onFrame); else setTimeout(onFrame, 33); };
    onFrame(); }
  else if (FAKE_HAND && handW) { timer = timer || 0; const iv = setInterval(() => { if (!running) { clearInterval(iv); return; } if (!handBusy) { handBusy = true; handW.postMessage({ frame: {} }); } }, 33); }
}
document.addEventListener('visibilitychange', () => { if (worker && running && document.hidden) worker.postMessage({ hidden: true }); }); /* (a long gap while out of sight is put down to that in the report) */
function onTurn(e) { if (e.alpha == null) return; sensor = true; if (worker && running) { worker.postMessage({ head: turnOf(e), t: abs() }); compassFrom(e); } }
// with no motion sensor (a desktop), the view is turned by dragging
let mouse = null;
function mouseLook() { let yaw = 0, pitch = -20; const v = $('view'); v.onpointerdown = (e) => { mouse = [e.clientX, e.clientY, false]; };
  v.onpointermove = (e) => { if (!mouse) return; const dx = e.clientX - mouse[0], dy = e.clientY - mouse[1]; if (Math.abs(dx) + Math.abs(dy) > 4) mouse[2] = true; mouse[0] = e.clientX; mouse[1] = e.clientY; yaw += dx * 0.25; pitch = Math.max(-85, Math.min(85, pitch + dy * 0.25)); worker.postMessage({ head: lookQ(yaw, pitch), t: abs() }); };
  worker.postMessage({ head: lookQ(yaw, pitch), t: abs() }); }
// the viewer's button touches the screen: a pick, the same as a pinch (a drag on a desktop is a look, not a pick)
$('view').addEventListener('pointerup', (e) => { const dragged = mouse && mouse[2]; mouse = null; if (!dragged && running && worker) worker.postMessage({ tap: true }); });
addEventListener('keydown', (e) => { if (e.code === 'Space' && running && worker) { e.preventDefault(); worker.postMessage({ tap: true }); } });

// the barometer, read in the iPhone app only (src/barometer.js); on the site these do nothing
import { inApp, baroStart, baroStop, baroLine } from './barometer.js';
import { inApp as inAppUI } from './barometer.js'; /* (the start page's words differ in the app: its own Settings entry) */
function stop() {
  running = false; if (timer) clearInterval(timer); timer = 0; removeEventListener('deviceorientation', onTurn);
  if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video = null;
  if (worker) worker.postMessage({ stop: true }); baroStop();
  $('panel').hidden = false; $('bar').hidden = true; $('out').hidden = false; $('txt').value = report();
}
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
function report() {
  const secs = Math.max(1, stats.seconds), L = stats.lens;
  return [
    'GEO-VR ' + VERSION + (inApp ? ' (iPhone app)' : '') + ', ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ', ' + secs + ' s',
    'Drawn with: ' + (stats.backend || '?') + (WEBGL ? ' (WebGL asked for)' : ''),
    'Pictures a second: ' + (stats.pictures / secs).toFixed(1) + '; late (more than 25 ms after the one before): ' + Math.round((100 * stats.late) / Math.max(1, stats.pictures)) + '%; worst gap after the first 2 s: ' + Math.round(stats.worst) + ' ms' + (stats.worstWhy ? ' (while ' + stats.worstWhy + ')' : '') + '; a picture takes ' + med(stats.drawMs).toFixed(1) + ' ms to draw (middle value)',
    'Lens: ' + (L && L.fov ? 'fitted to the 2015 Cardboard, picture size ' + L.size + '%; each eye ' + L.ew + 'x' + L.eh + ' pixels, seeing ' + Math.round(L.fov.outer + L.fov.inner) + ' degrees across and ' + Math.round(L.fov.up + L.fov.down) + ' up and down' : 'not fitted (switched off)'),
    'Head: ' + (AUTO ? 'the checks\' made-up head' : sensor ? 'the motion sensor' : 'dragged on the screen'),
    'Place: ' + (stats.site || '?') + '; terrain built in ' + Math.round(stats.buildMs || 0) + ' ms; ended ' + (stats.mode || '?'),
    'Picks: ' + (stats.picks || 0) + ', of which ' + (stats.moves || 0) + ' moved you and ' + (stats.missed || 0) + ' found nothing under the ring',
    'Compass: ' + (stats.compass ? 'north lined up (' + compass.n + ' readings, ' + Math.round(stats.compass.acc) + ' degrees off at worst, as the phone says)' : 'not used (' + (compass.n ? 'no readings in the view' : 'the phone gave no compass heading') + ')'),
    'GPS: ' + (stats.gps ? gpsFixes + ' fixes, ' + Math.round(stats.gps.acc) + ' m across' + (stats.gps.alt != null ? '; height ' + Math.round(stats.gps.alt) + ' m, to ' + Math.round(stats.gps.altAcc || 0) + ' m' + (stats.gps.above != null ? ', ' + Math.round(stats.gps.above) + ' m above the ground the map shows' : '') : '; no height') + (stats.gps.where ? (stats.gps.following ? '; following you' : '; at Where you are, not following') : '') : 'no position' + (gpsErr ? ' (' + gpsErr + ')' : '')),
    'Detail on demand: ' + (stats.detail && stats.detail.built ? stats.detail.built + ' patches built, the last in ' + (stats.detail.ms / 1000).toFixed(1) + ' s from the pinch' : 'none built') + (stats.detail && stats.detail.err ? '; last failure: ' + stats.detail.err : ''),
    'Hand: ' + handStats.delegate + '; ' + (handStats.looks ? 'found in ' + Math.round((100 * handStats.found) / handStats.looks) + '% of ' + handStats.looks + ' looks, ' + med(handStats.ms).toFixed(1) + ' ms a look, ' + handStats.pinches + ' pinches' : 'no looks') + (handStats.rust ? '; steadied by the Rust part' : ''),
    baroLine(),
    'Screen: ' + innerWidth + 'x' + innerHeight + ' at ' + (devicePixelRatio || 1) + 'x' + (rot ? ', turned ' + rot + ' degrees' : ''),
  ].filter((l) => l !== null).join('\n');
}
$('go').onclick = () => start();
$('stop').onclick = stop;
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('txt').value); $('copy').textContent = 'Copied'; } catch (e) { $('txt').select(); document.execCommand('copy'); $('copy').textContent = 'Copied'; } setTimeout(() => { $('copy').textContent = 'Copy report'; }, 1500); };
if (AUTO) { const iv = setInterval(() => { if (Object.keys(SITES).length) { clearInterval(iv); start(); } }, 50); }
// for the checks: the page's state
window.geoVR = { stats, handStats, report, stop, tap: () => worker && worker.postMessage({ tap: true }), last: () => lastStats, look: (y, p) => { fixedLook = y == null ? null : [y, p]; }, send: (m) => worker && worker.postMessage(m) };
