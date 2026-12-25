// GEO-VR's page. It asks for the motion sensor and the camera, starts two background threads (the view, and the hand
// finder), and sends the view the turn of the head, the pinches and the screen's size. The page itself draws nothing,
// so nothing it does can make a picture late. Head tracking, the quarter turn for rotation lock and the lens settings
// are VR Portal's own (VR-Portal-WebGpu, src/main.js), so the phone behaves the same in both.
const VERSION = '0.11.33';
import { deviceOf, controllerName, SCHEMES } from './device.js'; /* (0.11.33: what it is running on) */
import { xr, xrFind, viewOnPage, xrStart, xrStop, xrFrame, xrPad, xrTrigger, xrTurn, xrScheme, xrSources, xrRumble, xrWords, xrReady } from './xr.js'; /* (0.11.32: a WebXR headset, Meta Quest) */
const $ = (id) => document.getElementById(id);
const D = Math.PI / 180;
const Q = new URLSearchParams(location.search);
const AUTO = Q.get('auto') === '1', FAKE_HAND = Q.get('fakehand') === '1', WEBGL = Q.get('webgl') === '1' || location.hash === '#webgl';
const abs = () => performance.timeOrigin + performance.now();
$('ver2').textContent = VERSION; /* (in Settings > About, as on an iPhone) */

// (0.7.5) map layers (Settings > Map layers), kept as one object under geoLayers, such as {"geology":true}. Keys this page
// does not own (another layer added by another change) are kept as they are. The view thread is told at start and on each change.
const LAYERS = (() => { let v = {}; try { v = JSON.parse(localStorage.getItem('geoLayers') || '{}') || {}; } catch (e) {} v = (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; return { ...v, quakes: v.quakes !== false, imagery: v.imagery != null ? !!v.imagery : Q.get('photos') !== '0' }; })(); /* (earthquakes on unless switched off; (0.9.0) aerial photos too, where they are available (US only): the standing view is a bare slope without them. ?photos=0 starts without them unless they were switched on, for the checks) */
const LAYER_IDS = { imagery: 'layImagery', geology: 'layGeology', gravity: 'layGravity', geoid: 'layGeoid' };
function layerLines() { const n = $('layerNote'); if (!n) return; if (!n.dataset.was) n.dataset.was = n.textContent; const cr = Object.keys(LAYER_IDS).filter((k) => LAYERS[k]).map((k) => layerDefs[k].credit); n.textContent = n.dataset.was + (cr.length ? ' ' + cr.join('. ') + '.' : ''); } /* (the credits of the layers that are on, under the switches) */
// (0.10.4) the atlas's gravity and geoid on the ground, from the Tools ring or the voice: off, gravity, geoid, off again
// (one at a time from here; both can be on from Settings). want: 'gravity' | 'geoid' | 'off', or nothing to step on.
let atlasSteps = 0;
// the report's line: which of the two is on, how far its numbers go across the place (a value, never where), and how often the Tools ring or voice stepped it
function atlasLine() { const a = stats.atlas || {}, one = (k, L) => { const x = a[k] || {}; if (!x.on) return null; const s = x.span; return L + ' on' + (s ? ', ' + (Math.round(s.lo * 10) / 10) + ' to ' + (Math.round(s.hi * 10) / 10) + ' ' + s.unit + ' across the place' : x.got ? '' : ', not drawn yet'); };
  const on = [one('gravity', 'gravity'), one('geoid', 'geoid')].filter(Boolean); return 'Atlas maps on the ground: ' + (on.length ? on.join('; ') : 'off') + (atlasSteps ? '; stepped ' + atlasSteps + ' times from Tools or the voice' : ''); }
function atlasCycle(want) { const now = LAYERS.gravity ? 'gravity' : LAYERS.geoid ? 'geoid' : 'off', next = want || { off: 'gravity', gravity: 'geoid', geoid: 'off' }[now]; atlasSteps++;
  for (const k of ['gravity', 'geoid']) { LAYERS[k] = k === next; $(LAYER_IDS[k]).checked = LAYERS[k]; }
  let all = {}; try { all = JSON.parse(localStorage.getItem('geoLayers') || '{}') || {}; } catch (e) {} all.gravity = LAYERS.gravity; all.geoid = LAYERS.geoid; try { localStorage.setItem('geoLayers', JSON.stringify(all)); } catch (e) {}
  layerLines(); if (worker) worker.postMessage({ layers: { ...LAYERS } }); }
for (const [k, id] of Object.entries(LAYER_IDS)) { $(id).checked = !!LAYERS[k]; $(id).onchange = () => { LAYERS[k] = $(id).checked; let all = {}; try { all = JSON.parse(localStorage.getItem('geoLayers') || '{}') || {}; } catch (e) {} all[k] = LAYERS[k]; try { localStorage.setItem('geoLayers', JSON.stringify(all)); } catch (e) {} layerLines(); if (worker) worker.postMessage({ layers: { ...LAYERS } }); }; }

// (0.5.0) the easier ways to pick and move, each switched on or off on the start page and kept for next time
const MONO = Q.get('mono') === '1';
// (0.7.1) the look: how the terrain, sky and air are drawn (src/looks.js); ?look= for a check, else the one last chosen
const LOOKS = ['plain', 'clear', 'dusk', 'survey']; let LOOK = (() => { let v = Q.get('look'); if (!LOOKS.includes(v)) try { v = localStorage.getItem('geoLook'); } catch (e) {} return LOOKS.includes(v) ? v : 'clear'; })();
function setLook(v) { if (!LOOKS.includes(v)) return; LOOK = v; try { localStorage.setItem('geoLook', v); } catch (e) {} if (worker) worker.postMessage({ look: v }); }
const CTL = (() => { let v = {}; try { v = JSON.parse(localStorage.getItem('geoControls') || '{}') || {}; } catch (e) {} return { rest: v.rest !== false, restGround: !!v.restGround, tilt: !!v.tilt, voice: !!v.voice, wake: typeof v.wake === 'string' ? v.wake.slice(0, 30) : 'Geo', touch: v.touch !== false, pad: v.pad !== false, hand: v.hand !== false }; })();
// (0.8.4) Control with: the game controller (the default) or your hands. With the controller the hand finder never
// starts: no camera, no hand thread, no hand from ARKit, so the graphics chip and the battery do less. The made-up hand
// of the checks (?fakehand=1) means hands for that visit.
let controlWith = (() => { if (FAKE_HAND) return 'hands'; try { return localStorage.getItem('geoControlWith') === 'hands' ? 'hands' : 'pad'; } catch (e) { return 'pad'; } })();
const useHands = () => controlWith === 'hands' && !xr.on; /* (a headset has its own controllers and pinch) */
const ctlOut = () => ({ ...CTL, hand: CTL.hand && useHands(), with: xr.on ? (xr.scheme === 'hands' ? 'hands' : 'pad') : controlWith, ...(xr.on ? { scheme: xr.scheme, ...(xr.scheme === 'pad' ? {} : { rest: false, restGround: false, tilt: false }) } : {}) }); /* (what the view is told: hand moves only with hands; 0.11.33: pointing with a hand, resting on a thing never picks it) */
// (0.11.33) the device, and on a headset Comfort (Settings): turns by steps and a dark rim as you move; kept for next time
const DEVICE = deviceOf({ ua: navigator.userAgent, touch: navigator.maxTouchPoints || 0, app: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) });
xr.slow = !!DEVICE.slow; try { xr.comfort = localStorage.getItem('geoComfort') !== 'off'; } catch (e) {}
$('xrComfort').checked = xr.comfort; $('xrComfort').onchange = () => { xr.comfort = $('xrComfort').checked; try { localStorage.setItem('geoComfort', xr.comfort ? 'on' : 'off'); } catch (e) {} };
const CTL_IDS = { rest: 'cRest', restGround: 'cRestGround', tilt: 'cTilt', voice: 'cVoice', touch: 'cTouch', pad: 'cPad', hand: 'cHand' };
// (0.8.1) the wake word: voice commands run only after it ("Geo, zoom in"); changed in Settings, blank for none
$('cWake').value = CTL.wake; $('cWake').onchange = () => { CTL.wake = $('cWake').value.trim().slice(0, 30); $('cWake').value = CTL.wake; try { localStorage.setItem('geoControls', JSON.stringify(CTL)); } catch (e) {} };
for (const [k, id] of Object.entries(CTL_IDS)) { $(id).checked = CTL[k]; $(id).onchange = () => { CTL[k] = $(id).checked; try { localStorage.setItem('geoControls', JSON.stringify(CTL)); } catch (e) {} if (worker) worker.postMessage({ ctl: ctlOut() }); }; }

// (0.7.4) the map layers, each switched on or off in Settings and kept for next time (one saved object, geoLayers,
// shared with the other layers); the view's thread is told at once
$('lQuakes').checked = LAYERS.quakes;
$('lQuakes').onchange = () => { LAYERS.quakes = $('lQuakes').checked; try { localStorage.setItem('geoLayers', JSON.stringify(LAYERS)); } catch (e) {} if (worker) worker.postMessage({ layers: { ...LAYERS } }); if (LAYERS.quakes) quakesAsk(); };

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
  { const o = document.createElement('option'); o.value = 'earth'; o.textContent = 'Earth, the whole globe'; if (last === 'earth') o.selected = true; sel.appendChild(o); } /* (0.10.0: the globe from the Planetary Modeling Atlas; pick a spot on it) */
  xrFind(Q.get('xr')).then((on) => { if (on) { handEnd(); padNote(); xrWords(DEVICE.kind === 'quest' ? DEVICE.name : 'A headset'); } drawStart(); }); /* (the view's thread starts with the page: the terrain is built and drawn once before Start) */ })
  .catch((e) => { $('msg').textContent = 'The list of places could not load: ' + e.message; });

// the phone's turn, for a phone held in a viewer with its screen to the eyes (VR Portal's sum, word for word)
const fromEuler = (x, y, z) => { const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3]; };
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const screenAngle = () => ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D;
let yaw0 = null;
function recenter() { yaw0 = null; if (worker) worker.postMessage({ headReset: true }); }
// With rotation lock on, the page stays upright when the phone goes sideways into the viewer; the sensors show which
// way it was turned, and the whole view is drawn a quarter turn round to match (as in VR Portal).
const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0; let rot = 0;
function fit() { const pw = innerWidth, ph = innerHeight, land = !TOUCH || pw > ph; if (land) rot = 0;
  const turned = !land && rot !== 0, w = turned ? ph : pw, h = turned ? pw : ph, st = $('view').style;
  st.width = w + 'px'; st.height = h + 'px'; st.transform = 'translate(-50%, -50%) rotate(' + rot + 'deg)'; return { w, h, rot }; }
const turnOf = (e) => screenFix(mul(fromEuler((e.beta || 0) * D, (e.alpha || 0) * D, -(e.gamma || 0) * D), [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]));
// q: the phone's turn as a camera held upright (portrait), in a world with y up; from the motion sensor, or from ARKit
function screenFix(q) { let s = screenAngle();
  if (TOUCH && innerHeight > innerWidth) { const ry = 2 * (q[0] * q[1] + q[3] * q[2]), nr = ry > 0.6 ? 90 : ry < -0.6 ? -90 : Math.abs(ry) < 0.3 ? 0 : rot;
    if (nr !== rot) { rot = nr; recenter(); if (worker) worker.postMessage({ size: fit() }); } s = rot * D; }
  q = mul(q, [0, 0, Math.sin(-s / 2), Math.cos(-s / 2)]);
  if (yaw0 === null) { const f = [2 * (q[0] * q[2] + q[3] * q[1]), 2 * (q[1] * q[2] - q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])]; yaw0 = Math.atan2(f[0], f[2]); }
  return mul([0, Math.sin(-yaw0 / 2), 0, Math.cos(-yaw0 / 2)], q); };
const lookQ = (yawDeg, pitchDeg, rollDeg = 0) => mul(mul([0, Math.sin((yawDeg * D) / 2), 0, Math.cos((yawDeg * D) / 2)], [Math.sin((pitchDeg * D) / 2), 0, 0, Math.cos((pitchDeg * D) / 2)]), [0, 0, Math.sin((rollDeg * D) / 2), Math.cos((rollDeg * D) / 2)]);
// a point or a direction in ARKit's world, turned to the view's (less the straight ahead set at Start)
const toView = (x, y, z) => { const c = Math.cos(-yaw0), s = Math.sin(-yaw0); return [c * x + s * z, y, -s * x + c * z]; };

// ---------- the hand finder: VR Portal's own thread (src/hand-worker.js), started with the page ----------
// (0.8.7) the hand finder's pace: every camera picture while a hand has been seen in the last 2 s; ten looks a second
// while none has; five after 30 s with none. Each look costs the graphics chip 10 to 16 ms on the phone, and most of the
// time no hand is up: a raised hand is still found within a tenth (or a fifth) of a second, then followed at full speed.
// ?handpace=full looks at every picture, as before, to compare.
let handSeenAt = 0, handLastLook = 0, handSent = 0; const HAND_FULL = Q.get('handpace') === 'full';
function handDue() { const now = performance.now(), since = now - handSeenAt, gap = HAND_FULL || since < 2000 ? 0 : since < 30000 ? 100 : 200;
  if (now - handLastLook < gap - 8) return false; handLastLook = now; handSent++; return true; }
let handW = null, handBusy = false; const handStats = { ready: false, delegate: 'not started', looks: 0, found: 0, ms: [], pinches: 0, rust: false };
function handStart() {
  handW = new Worker('src/hand-worker.js');
  handW.onmessage = (e) => { const m = e.data;
    if (m.ready) { handStats.ready = true; handStats.delegate = m.delegate; $('handNote').textContent = 'Hand pinch ready'; }
    if (m.error) { handStats.delegate = 'not running: ' + m.error; $('handNote').textContent = 'Hand pinch off: use the viewer button'; }
    if (m.done) handBusy = false;
    if (m.stats && running) { streamPut('hand', m.stats); handStats.looks += m.stats.looks; handStats.found += m.stats.found; if (m.stats.looks) handStats.ms.push(m.stats.ms); handStats.pinches += m.stats.pinches; handStats.rust = m.stats.rust; } };
  handW.onerror = (e) => { handStats.delegate = 'not running: ' + (e.message || 'it stopped'); $('handNote').textContent = 'Hand pinch off: use the viewer button'; };
  handW.postMessage({ start: { fake: FAKE_HAND } });
}
function handEnd() { if (!handW) return; handW.terminate(); handW = null; handBusy = false; handStats.ready = false; handStats.delegate = 'off (the controller is chosen)'; }
// the note on the start page: the hand finder's, or with the controller, whether one is connected
function padNote() { if (xr.on) { $('handNote').textContent = 'Controllers or hands'; return; } if (useHands()) return; const g = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean)[0] : null;
  $('handNote').textContent = g ? 'Controller ready' : 'Controller: press any button on it'; }
function setControlWith(v) { controlWith = v === 'hands' ? 'hands' : 'pad'; try { localStorage.setItem('geoControlWith', controlWith); } catch (e) {}
  for (const b of document.querySelectorAll('[data-cw]')) { const on = b.dataset.cw === controlWith; b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  document.body.dataset.cw = controlWith; /* (Settings shows the hand switch only with hands) */
  if (useHands()) { if (!handW) { $('handNote').textContent = 'Getting hand pinch ready'; handStart(); } }
  else { handEnd(); if (!CTL.pad) { CTL.pad = true; $('cPad').checked = true; try { localStorage.setItem('geoControls', JSON.stringify(CTL)); } catch (e) {} } padNote(); }
  if (worker) worker.postMessage({ ctl: ctlOut() }); }
for (const b of document.querySelectorAll('[data-cw]')) b.onclick = () => setControlWith(b.dataset.cw);
addEventListener('gamepadconnected', () => { padNote(); }); addEventListener('gamepaddisconnected', () => { padNote(); });

// ---------- ARKit, in the iPhone app (src/arkit.js) ----------
let arMode = false, arNorthSent = 0;
arAvailable().then((a) => { if (!a || !a.supported) return; showScans(); $('arRow').hidden = false; $('arLidar').textContent = a.lidar ? ' This iPhone has LiDAR: Scan with LiDAR is among the choices at your feet.' : '';
  try { $('arOn').checked = localStorage.getItem('geoARKit') !== 'off'; } catch (e) {} $('arOn').onchange = () => { try { localStorage.setItem('geoARKit', $('arOn').checked ? 'on' : 'off'); } catch (e) {} }; });
function onArPose(d) {
  if (!running || !worker) return;
  const head = screenFix(d.q), pos = toView(d.p[0], d.p[1], d.p[2]);
  worker.postMessage({ head, pos, track: d.s, t: abs() }); streamPut('head', { q: head, p: pos, track: d.s }, true); /* (ARKit: the position in metres too) */
  // ARKit's world has true north at -z (it sets it from the compass as it starts): north lies at -yaw0 in the view's
  const now = performance.now(); if (now - arNorthSent > 500) { arNorthSent = now; worker.postMessage({ north: -yaw0, northAcc: -1, northFrom: 'ARKit' }); streamPut('north', { rad: -yaw0, acc: -1, from: 'ARKit' }); }
}
function onArHand(d) {
  if (!running || !worker) return;
  if (!d.j) { arPinch(null); worker.postMessage({ hand3: null }); return; }
  const pinch = arPinch(d.j), rel = new Float32Array(63); /* (each point from the camera, in the view's frame) */
  for (let i = 0; i < 21; i++) { const v = toView(d.j[i * 3] - d.c[0], d.j[i * 3 + 1] - d.c[1], d.j[i * 3 + 2] - d.c[2]); rel[i * 3] = v[0]; rel[i * 3 + 1] = v[1]; rel[i * 3 + 2] = v[2]; }
  worker.postMessage({ hand3: rel, pinch }, [rel.buffer]);
}
// the scan: asked for by the view (Scan with LiDAR at your feet); the pieces read twice a second and passed on
let scanTimer = 0, scanBusy = false;
// (LiDAR step 3) standing at Where I am, the LiDAR's distances about once a second, for the view to line its ground up
// with the map (the scan's thread makes them into points; the view's thread does the fit, in wasm/ground_snap.wasm)
let groundTimer = 0, groundBusy = false; const GROUND_ANY = Q.get('groundany') === '1'; /* (for the checks: any place's map stands in for Where I am) */
function groundStart() { clearInterval(groundTimer); groundTimer = 0; if (!arMode || !ar.avail || !ar.avail.lidar) return;
  groundTimer = setInterval(async () => { const s = lastStats; if (groundBusy || !scanW || ar.scan.on || !s || s.mode !== 'standing at full size' || (!GROUND_ANY && (!s.gps || !s.gps.following || !s.gps.where))) return;
    /* (app 5) while the phone is hot the app switches the LiDAR's distances off and says so: the ground waits for it to cool */
    groundBusy = true; try { const r = await arDepth(); scanW.postMessage({ ground: { ...r, yaw: yaw0 || 0 } }); } catch (e) { const t = (e && e.message) || String(e); if (/while the phone is hot/.test(t)) ar.groundHot = (ar.groundHot || 0) + 1; else ar.groundErr = t; } groundBusy = false; }, 1000); }
function groundLine(g) {
  return 'Ground (app): the LiDAR lined up with the map ' + g.runs + ' times (' + g.ms.toFixed(1) + ' ms each)' + (g.loaded ? '' : ', the fitting part did not load') + '; height from it ' + g.height + ', sideways too ' + g.side + ', held (far off the map: a roof or a bridge) ' + g.held + (g.few ? ', too few points ' + g.few : '') +
    '; eyes now ' + (g.dy >= 0 ? '+' : '') + g.dy.toFixed(2) + ' m from the 1.6 m guess' + (g.side ? ', moved ' + g.off.toFixed(1) + ' m from the GPS spot' : '') + (ar.groundHot ? '; paused ' + ar.groundHot + ' s while the phone was hot (the LiDAR off to cool it)' : '') + (ar.groundErr ? '; last failure: ' + ar.groundErr : ''); }
let scanAgain = [], scanReads = 0; /* (app 4: pieces whose block of bytes did not come, asked for again; reads the scan's thread has not finished) */
async function scanPass(final) {
  if (scanBusy && !final) return;
  if (!final && !ar.scan.route && performance.now() - ar.scan.t0 < 3000) return; /* (the scan's thread is still checking whether bytes can come: wait for it, at most 3 s) */
  scanBusy = true;
  const again = scanAgain.splice(0); /* (the last read is always text: nothing comes after it to ask again) */
  try { const r = await arScanRead(!final && ar.scan.route === 'binary', again); /* (passed on as it came: src/scan-worker.js unpacks it, off this thread) */
    if (scanW && ((r.pieces || []).length || (r.removed || []).length || final)) { scanReads++; scanW.postMessage({ read: { pieces: r.pieces || [], blob: r.blob || null, removed: r.removed || [], done: !!final, yaw: yaw0 || 0, geo: lastGeo } }); } }
  catch (e) { scanAgain.push(...again); ar.scan.err = (e && e.message) || String(e); if (worker) worker.postMessage({ scanErr: ar.scan.err }); }
  scanBusy = false;
}
async function scanCmd(what) {
  if (what === 'start') { scanAgain = []; scanReads = 0; if (scanW) scanW.postMessage({ start: true, probe: (ar.avail && ar.avail.bytes) || '' }); try { await arScanStart(); clearInterval(scanTimer); scanTimer = setInterval(() => scanPass(false), 500); } catch (e) { ar.scan.err = (e && e.message) || String(e); worker.postMessage({ scanErr: ar.scan.err }); } }
  if (what === 'stop') { clearInterval(scanTimer); scanTimer = 0; while (scanBusy) await new Promise((r) => setTimeout(r, 30));
    if (ar.scan.route === 'binary') { /* (app 4: what is new comes as bytes once more, and once the scan's thread has it (or has asked for a block again), the last read, as text, takes the rest) */
      await scanPass(false); for (let t = 0; scanReads > 0 && t < 100; t++) await new Promise((r) => setTimeout(r, 30)); }
    await scanPass(true); await arScanStop(); } /* (the scan worker then sends the finished file, below) */
}
// the scan's own thread (the app only): it tells the view the pieces directly, and the page the counts and the file
let scanW = null;
let scanName = null; /* (the saved scan on the table now, which a strike and dip is kept with) */
// (LiDAR step 2) a strike and dip measured on the model: counted for the report and kept in the scan's .json
function onDip(d) { ar.scan.dips.push(d); if (scanName && scansHere()) addMeasure(scanName, d).catch((e) => { $('msg').textContent = 'The strike and dip was not saved with the scan: ' + ((e && e.message) || e); }); }
function scanStartW() {
  if (!inApp || scanW) return; scanW = new Worker(new URL('./scan-worker.js', import.meta.url), { type: 'module' }); scanW.onerror = (e) => { ar.scan.err = 'the scan thread stopped: ' + ((e && e.message) || 'an error'); };
  const ch = new MessageChannel(); scanW.postMessage({ port: ch.port1 }, [ch.port1]); worker.postMessage({ scanPort: ch.port2 }, [ch.port2]);
  scanW.onmessage = (e) => { const m = e.data;
    if (m.stats) Object.assign(ar.scan, m.stats);
    if (m.readDone) scanReads = Math.max(0, scanReads - 1);
    if (m.route) { ar.scan.route = m.route; ar.scan.routeWhy = m.why || ''; } /* (app 4: bytes or text, as the test fetch found) */
    if (m.again) { scanAgain.push(...m.again); ar.scan.again += m.again.length; ar.scan.route = 'text'; ar.scan.routeWhy = m.why; } /* (a block did not come: those pieces again, and text from now on) */
    if (m.error) { ar.scan.err = m.error; if (worker) worker.postMessage({ scanErr: m.error }); }
    // Scan a rock: kept on the phone as a true-size 3D file, with the GPS position and the time
    if (m.file) saveScan(m.file.info, m.file.glb).then((i) => { scanName = i.name; if (worker) worker.postMessage({ scanSaved: i.name }); }).catch((er) => worker && worker.postMessage({ scanSaveErr: (er && er.message) || String(er) })); };
}
// ---------- field notes (src/notes.js): dropped in the viewer, kept on this phone, listed on the start page ----------
import { PAD_NAMES, padButtons, setScheme, TOOLS, TOOL_GROUPS, groupTools } from './padmap.js';
import { lagLine } from './lag.js'; import { ringLine, ringShort } from './ring-run.js'; /* (0.11.12: how fast the app answers; your reactions in Ring run) */
import { makeTour, heatRung, heatLine, HEAT_MS } from './tour.js'; /* (GEO-VR 2.0 step 1, Brian 10 Dec: the phone test tour and the heat test, Settings > Phone tests) */
import { compareWords } from './compare.js'; /* (0.10.6: the report's Scan and compare line) */
import { sfx, soundWake, soundOn, sounds } from './sound.js'; /* (0.11.0: the console's sound cues) */
try { $('sndOn').checked = soundOn(); $('sndOn').onchange = () => { try { localStorage.setItem('geoSound', $('sndOn').checked ? 'on' : 'off'); } catch (e) {} if ($('sndOn').checked) { soundWake(); sfx('pick'); } }; } catch (e) {}
import { listNotes, addNote, updateNote, removeNote, pinsOf, memoOk, memoStart, memoStop, memoBusy, memoPut, memoGet, exportNotes, notesLine } from './notes.js';
const notesRun = { dropped: 0, memos: 0, memoErr: '' }; let rbDown = 0, rbRec = false, memoWait = null;
function notesToView() { if (worker) worker.postMessage({ notesHere: pinsOf(listNotes()) }); }
// a field note (Tools, then A): a short press drops a note; A held past 0.4 s it records a voice memo until let go, then drops it
let noteKey = null; /* (the button held for the note: A in the Tools ring) */
function noteButton(isDown, pressed) {
  if (pressed != null && !rbDown) { rbDown = performance.now(); noteKey = pressed; }
  if (isDown && rbDown && !rbRec && performance.now() - rbDown > 400) { rbRec = true;
    if (!memoOk()) { notesRun.memoErr = 'this browser cannot record'; } else memoStart().then((ok) => { if (!ok) notesRun.memoErr = 'the microphone was not allowed'; else if (worker) worker.postMessage({ noteRec: true }); }); }
  if (!isDown && rbDown) { rbDown = 0; noteKey = null; if (rbRec) { rbRec = false; memoWait = memoStop(); } else memoWait = null; worker.postMessage({ cmd: 'note', by: 'pad' }); } }
async function noteKeep(f) {
  const dips = (ar.scan && ar.scan.dips) || [], d = dips[dips.length - 1], recent = d && Date.now() - Date.parse(d.time) < 120000;
  const n = addNote({ place: f.place, lat: f.lat, lon: f.lon, elev: f.elev, text: f.text || '', standing: !!f.standing, dip: recent ? { words: d.words, rough: !!d.rough } : null, scan: f.onScan ? scanName || 'the scan on the table' : '' });
  notesRun.dropped++; const w = memoWait; memoWait = null;
  if (w) { const r = await w; if (r && r.blob) { try { await memoPut(n.id, r.blob); updateNote(n.id, { memo: r.secs }); notesRun.memos++; } catch (e) { notesRun.memoErr = 'the memo was not saved: ' + ((e && e.message) || e); } } }
  notesToView(); showNotes(); }
function showNotes() {
  const list = listNotes(), box = $('noteList'); if (!box) return; $('notes').hidden = !list.length; box.textContent = ''; $('noteCount').textContent = list.length ? '(' + list.length + ')' : '';
  for (const n of list) {
    const d = document.createElement('div'); d.className = 'fnote glassrow'; d.dataset.id = n.id;
    const h = document.createElement('div'); h.className = 'fnHead'; const b = document.createElement('b'); b.textContent = n.place || 'A note';
    const meta = document.createElement('span'); meta.className = 'fnMeta'; meta.textContent = new Date(n.time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (n.elev != null ? ' · ' + n.elev.toLocaleString('en-US') + ' m' : '') + (n.lat != null ? ' · ' + n.lat.toFixed(5) + ', ' + n.lon.toFixed(5) : '');
    h.append(b, meta);
    const tags = document.createElement('div'); tags.className = 'fnTags';
    for (const t of [n.dip ? 'Strike and dip: ' + n.dip.words + (n.dip.rough ? ' (rough)' : '') : '', n.scan ? 'Scan: ' + n.scan : '', n.memo ? 'Voice memo, ' + n.memo + ' s' : '']) if (t) { const s = document.createElement('span'); s.textContent = t; tags.appendChild(s); }
    const ta = document.createElement('textarea'); ta.className = 'fnText'; ta.rows = 2; ta.placeholder = 'Add words: the rock, the layer, what you saw...'; ta.value = n.text || ''; ta.onchange = () => updateNote(n.id, { text: ta.value });
    const acts = document.createElement('div'); acts.className = 'acts';
    const bt = (label, fn, cls) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = label; x.className = 'btn2' + (cls ? ' ' + cls : ''); x.onclick = fn; return x; };
    if (n.memo) acts.appendChild(bt('Play memo', async () => { const blob = await memoGet(n.id).catch(() => null); if (!blob) { $('msg').textContent = 'That voice memo is not on this phone any more.'; return; } const a = new Audio(URL.createObjectURL(blob)); a.play().catch(() => {}); }));
    acts.appendChild(bt('Delete', () => { if (confirm('Delete this note for good?')) removeNote(n.id).then(() => { showNotes(); notesToView(); }); }, 'del'));
    d.append(h, tags, ta, acts); box.appendChild(d);
  }
}
if ($('noteExport')) $('noteExport').onclick = () => exportNotes().then((how) => { $('noteHow').textContent = how === 'downloaded' ? 'Saved as a .geojson file in Downloads (Files app, Downloads).' : how === 'shared' ? 'Shared.' : ''; }).catch((e) => { $('msg').textContent = 'The notes could not be exported: ' + e.message; });
showNotes();

// ---------- the saved scans, on the start page (iPhone app) ----------
let viewName = null;
async function showScans() {
  if (!scansHere() || !(ar.avail && ar.avail.lidar)) return; let list = [];
  try { list = await listScans(); } catch (e) { $('scanList').textContent = 'The saved scans could not be read: ' + ((e && e.message) || e); $('scans').hidden = false; return; }
  $('scans').hidden = false; const box = $('scanList'); box.className = ''; box.textContent = '';
  if (!list.length) { box.className = 'fn'; box.textContent = 'None yet. Scan a rock above, or in the viewer look down at your feet and pick Scan with LiDAR; a pinch ends the scan and keeps it here.'; return; }
  for (const f of list) {
    const d = document.createElement('div'); d.className = 'scan glass'; d.dataset.name = f.name;
    const h = document.createElement('div'); h.className = 'scanHead';
    const when = new Date(f.time), sz = f.size ? f.size.map((v) => v.toFixed(1)).join(' x ') + ' m' : '', g = f.gps;
    h.textContent = when.toLocaleString() + (sz ? ' · ' + sz : '') + (f.points ? ' · ' + f.points + ' points' : '') + (g ? ' · ' + g.lat.toFixed(5) + ', ' + g.lon.toFixed(5) + ' (to ' + Math.round(g.acc) + ' m)' : ' · no GPS position');
    const ms = f.measures || [], dipsEl = document.createElement('div'); dipsEl.className = 'hint dips'; dipsEl.textContent = ms.map((x) => x.words + (x.rough ? ' (rough)' : '')).join(' · '); dipsEl.hidden = !ms.length; /* (strike and dip, step 2) */
    const note = document.createElement('textarea'); note.className = 'note'; note.placeholder = 'A note: what it is, the rock, the layer...'; note.value = f.note || '';
    note.onchange = () => setNote(f, note.value).catch((e) => { $('msg').textContent = 'The note was not saved: ' + e.message; });
    const bt = (label, fn, cls) => { const b = document.createElement('button'); b.textContent = label; b.className = 'btn2' + (cls ? ' ' + cls : ''); b.onclick = fn; return b; };
    const acts = document.createElement('div'); acts.className = 'acts';
    acts.append(bt('View on the table', () => { viewName = f.name; start(); }), bt('Turn it round', () => { location.href = 'rock.html?view=' + encodeURIComponent(f.name); }), bt('Share', () => shareScan(f.name).catch((e) => { $('msg').textContent = e.message; })),
      bt('Delete', () => { if (confirm('Delete this scan for good?')) removeScan(f.name).then(showScans).catch((e) => { $('msg').textContent = e.message; }); }, 'del'));
    d.append(h, dipsEl, note, acts);
    box.appendChild(d);
  }
}

// ---------- the view's thread ----------
let fixedLook = null; /* (for the checks: the made-up head held still) */
let siteSent = '';
// (step 2) the GPS and the compass
let gpsDenied = false, gpsWatch = null, gpsErr = '', lastGeo = null, gpsFixes = 0, compass = { n: 0, s: 0, c: 0, acc: -1, sent: 0 };
const GEO_FAKE = Q.get('geo'); /* (for the checks: ?geo=lat,lon,alt) */
function gotGeo(p) { const c = p.coords; gpsFixes++; window.geoSpot = { lat: c.latitude, lon: c.longitude }; /* (0.10.1: in memory only, for the OpenStreetMap edit link in Settings, Data sources) */ lastGeo = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy, speed: c.speed, t: p.timestamp };
  try { magDecl = declination(c.latitude, c.longitude, c.altitude || 0); } catch (e) {} if (worker) worker.postMessage({ geo: lastGeo }); streamPut('geo', lastGeo); if (running && wx && wx.by !== 'gps' && !wxBusy) wxRefresh(); }
// (after the review, 7 Dec 2026) Safari's compass heading is measured from magnetic north (WebKit passes Core
// Location's magneticHeading on), so the magnetic difference where you are (the World Magnetic Model, src/wmm.js,
// worked out here on the phone) is added to make it true north. Before the first GPS fix it is 0, and the report says so.
let magDecl = null;
if (GEO_FAKE) { const [la, lo, al] = GEO_FAKE.split(',').map(Number); navigator.geolocation.watchPosition = (ok) => { setTimeout(() => ok({ coords: { latitude: la, longitude: lo, accuracy: 5, altitude: al == null || Number.isNaN(al) ? null : al, altitudeAccuracy: 4 }, timestamp: Date.now() }), 50); return 1; };
  navigator.geolocation.getCurrentPosition = (ok) => { setTimeout(() => ok({ coords: { latitude: la, longitude: lo, accuracy: 5, altitude: al == null || Number.isNaN(al) ? null : al, altitudeAccuracy: 4 }, timestamp: Date.now() }), 50); }; }
// iPhone's compass: webkitCompassHeading (made true by adding magDecl) is the heading of the same axis whose turn is alpha (counted the other
// way), so heading + alpha stays the same however the phone turns: where north lies in the motion sensor's own frame.
// Averaged over the readings, then put in the view's frame (less the straight ahead set at Start).
function compassFrom(e) { if (e.webkitCompassHeading == null || !(e.webkitCompassAccuracy >= 0)) return; const c = (e.webkitCompassHeading + (magDecl || 0) + e.alpha) * D;
  streamPut('heading', { deg: (e.webkitCompassHeading + (magDecl || 0) + 360) % 360, acc: e.webkitCompassAccuracy, decl: magDecl }, true); compass.s = compass.s * 0.97 + Math.sin(c); compass.c = compass.c * 0.97 + Math.cos(c); compass.n++; compass.acc = e.webkitCompassAccuracy;
  const now = performance.now(); if (worker && yaw0 !== null && now - compass.sent > 500) { compass.sent = now; worker.postMessage({ north: Math.atan2(compass.s, compass.c) - yaw0, northAcc: compass.acc }); streamPut('north', { rad: Math.atan2(compass.s, compass.c) - yaw0, acc: compass.acc }); } }
let worker = null, running = false, video = null, stream = null, sensor = false, timer = 0, startedAt = 0;
setControlWith(controlWith); /* (here, once the view's names exist: it starts the hand finder only with hands) */
const stats = {}; let lastStats = null;
const city = cityUI((m, moved) => worker && worker.postMessage(m, moved || [])); /* (0.9.1: Settings, Buildings and city 3D; src/city-ui.js) */
function drawStart() {
  const off = xr.on ? $('view') : $('view').transferControlToOffscreen(), f = fit();
  worker = xr.on ? viewOnPage() : new Worker(new URL('./draw-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const m = e.data;
    if (m.error) { $('msg').textContent = m.error; if (/lost|device/i.test(m.error) && !WEBGL && !xr.on && !location.hash) { location.hash = 'webgl'; location.reload(); } }
    if (m.first && stats.firstMs == null && startAt) stats.firstMs = Math.max(0, m.first - startAt);
    if (m.droneOn != null) { droneOn = m.droneOn; padStick2 = [0, 0]; if (droneOn) worker.postMessage({ droneWind: droneWindNow() }); } /* (0.11.13: Fly drone started or stopped) */
    if (m.cmpStats) stats.cmp = m.cmpStats; /* (0.10.6: scan and compare, for the report) */
    if (m.stats) { const s = m.stats; lastStats = s; streamPut('stats', s); stats.city3d = s.city3d; city.line(s); stats.seconds++; stats.pictures += s.pictures; stats.late += s.late; if (stats.seconds > 2) stats.worst = Math.max(stats.worst, s.worst); stats.drawMs.push(s.drawMs); stats.backend = s.backend; stats.lens = s.lens; stats.picks = s.picks; stats.moves = s.moves; stats.missed = s.missed; stats.missWhy = s.missWhy; if (stats.seconds > 2 && s.worst >= stats.worst) stats.worstWhy = s.worstWhy; stats.mode = s.mode; stats.compass = s.compass; stats.detail = s.detail; stats.loading = s.loading; stats.gps = s.gps; stats.site = s.site; stats.globe = s.globe; stats.moonGlobe = s.moonGlobe; stats.buildMs = s.buildMs; stats.pickedBy = s.pickedBy; stats.voiceCmds = s.voiceCmds; stats.tableView = s.tableView; stats.gaps = s.gaps; stats.predict = s.predict; stats.geology = s.geology; stats.rockLens = s.rockLens; stats.imagery = s.imagery; stats.atlas = s.atlas; stats.quakes = s.quakes; stats.handMoves = s.handMoves; stats.eyes = s.eyes; stats.heat = s.heat; stats.lod = s.lod; stats.standing = s.standing; stats.under = s.under; stats.deep = s.deep; stats.sextant = s.sextant; stats.flight = s.flight; stats.drone = s.drone; if (s.chip) (stats.chip = stats.chip || []).push(s.chip); stats.ground = s.ground; stats.scanVs = s.scan; if (s.guideNow) guideLine = s.guideNow; /* (0.9.5: a Stop before the guide ends says how far it got) */ if (s.predict && s.predict.rate > (stats.turnMax || 0)) stats.turnMax = s.predict.rate;
      $('live').textContent = noPos((s.site || '').split(',')[0] + ', ' + s.mode + ($('showSpeed') && $('showSpeed').checked ? ' · ' + s.pictures + ' pictures a second' + (s.hand ? ' · hand seen' : '') : '')); } /* (the figures only when Settings asks for them) */
    if (m.viewReady && xr.on) xrReady(); if (m.xrOn && xrGo) { xrGo(); xrGo = null; }
    if (m.toolsOpen && !tools.open) toolsOpen();
    if (m.scan) scanCmd(m.scan);
    if (m.dip) onDip(m.dip);
    if (m.saveLook) { LOOK = m.saveLook; try { localStorage.setItem('geoLook', m.saveLook); } catch (e) {} }
    if (m.quakeLook) window.__quakeLook = m.quakeLook;
    if (m.globeLook) window.__globeLook = m.globeLook; /* (0.10.0, for the checks) */
    if (m.quakeArea) { quakeArea = m.quakeArea; quakesAsk(); }
    if (m.peakArea) { const a = m.peakArea; peaksFor(a).then((r) => { peakInfo = r; if (worker) worker.postMessage({ peaks: { key: a.key, list: r.list } }); }); } /* (0.9.0: peak names, src/peaks.js) */
    if (m.handSeen) handSeenAt = performance.now();
    if (m.rumble) rumble(m.rumble, 'pad', 'warning'); /* (0.11.9: jet flight's warnings: felt, never heard) */
    if (m.feel) { rumble(m.feel, m.by, m.guideAt != null ? 'guide' : 'pick'); sfx(m.feel === 'miss' ? 'miss' : m.feel === 'back' ? 'back' : 'pick'); }
    if (m.sfx) { sfx(m.sfx); if (m.focus) rumble('tick', 'pad', 'focus'); } /* (0.11.0: the focus moved to a tile: a tick, heard and, where the controller can, felt) */ /* (0.8.4: a pick made with the controller, felt in it; 0.8.12: in the app, any pick) */
    if (m.guideAt != null) guideAt = m.guideAt;
    if (m.fieldNote) noteKeep(m.fieldNote);
    if (m.guide) { guideLine = m.guide; if (m.guideDone) { try { localStorage.setItem('geoGuide', 'done'); } catch (e) {} } } /* (the guided first 30 s, src/guide.js: shown once) */
    if (m.saveSite) { try { localStorage.setItem('geoSite', m.saveSite); } catch (e) {} } };
  worker.addEventListener('message', (e) => { const m = e.data; if (m && m.frameLog) window.__frameLog = m.frameLog; if (m && m.mem) { stats.mem = m.mem; stats.memTop = Math.max(stats.memTop || 0, m.mem.map + m.mem.shapes + m.mem.scan + m.mem.eyes); } }); /* (0.8.18) the Memory figures */
  worker.onerror = (e) => { $('msg').textContent = 'The view stopped: ' + (e.message || 'an error'); };
  passWire(worker, { arMode: () => arMode, video: () => video }); /* (0.11.11: See-through opens and closes the camera) */
  siteSent = $('site').value === 'here' || $('site').value === 'earth' ? Object.keys(SITES)[0] : $('site').value || Object.keys(SITES)[0]; $('site').onchange = () => { try { localStorage.setItem('geoSite', $('site').value); } catch (e) {} if (worker && $('site').value !== 'here') { siteSent = $('site').value; worker.postMessage({ site: siteSent }); } };
  setTimeout(notesToView, 0);
  worker.postMessage({ canvas: off, w: f.w, h: f.h, dpr: Math.min(devicePixelRatio || 1, 2.5), lens: { ...LENS, on: LENS.on && !xr.on }, xr: xr.on, webgl: WEBGL || xr.on, sites: SITES, site: siteSent, mono: MONO, detail: Q.get('detail'), lod: Q.get('lod'), skirt: Q.get('skirt'), autoDetail: Q.get('autodetail') !== '0', ahead: Q.get('ahead') !== '0', gputime: Q.get('gputime') === '1', eyes: Q.get('eyes'), layers: { ...LAYERS } }, [off]); worker.postMessage({ look: LOOK }); if (Q.get('nopredict') === '1') worker.postMessage({ predict: false }); worker.postMessage({ ctl: ctlOut() }); worker.postMessage({ layers: { ...LAYERS } });
  scanStartW(); /* (in the iPhone app: the LiDAR scan's thread) */
  city.tell();
}

// (0.7.4) the earthquakes in the place in view (src/quakes.js): asked for when a place is built, again every 10 minutes
// while the viewer runs, and handed to the view's thread to draw. With no signal, the saved copy is shown.
let quakeArea = null, quakeLast = null, quakeBusy = false, quakeIv = 0;
async function quakesAsk() { if (!LAYERS.quakes || !quakeArea || quakeBusy) return; const a = quakeArea; quakeBusy = true;
  try { const q = await quakesFor(a.key, a); if (quakeArea && quakeArea.key === a.key) { quakeLast = q; if (worker) worker.postMessage({ quakes: { key: a.key, list: q.list, at: q.at, cached: !!q.cached } }); } }
  finally { quakeBusy = false; } }

let startAt = 0, xrGo = null; /* (0.8.11: when Start was pressed, on the clock the draw thread shares) */
async function start() { soundWake(); /* (0.11.0: iOS lets a page make sound only after a touch: Start is one) */
  startAt = performance.timeOrigin + performance.now();
  $('msg').textContent = '';
  if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) { $('msg').textContent = 'This browser cannot draw in a background thread (no OffscreenCanvas). Use Safari on iOS 17 or later, or a current Chrome.'; return; }
  if (!Object.keys(SITES).length) { $('msg').textContent = 'The list of places has not loaded yet.'; return; }
  try {
    arMode = false;
    if (ar.avail && ar.avail.supported && $('arOn').checked && heatTest !== 'noar') { $('msg').textContent = 'Starting ARKit...';
      try { await arStart(onArPose, onArHand, undefined, useHands()); arMode = true; $('msg').textContent = ''; ar.groundErr = ''; ar.groundHot = 0; } catch (e) { $('msg').textContent = 'ARKit did not start (' + ((e && e.message) || e) + '): using the motion sensor and the web camera.'; } }
    if (!arMode && !AUTO && !xr.on && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') throw new Error('The view follows your head with the motion sensor. Press Start again and choose Allow. If the question does not come up, close GEO-VR (or the Safari tab) and open it again.'); }
    if (!arMode && !FAKE_HAND && useHands() && navigator.mediaDevices && handW && !/^not running/.test(handStats.delegate)) {
      try { video = document.createElement('video'); video.playsInline = true; video.muted = true;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        video.srcObject = stream; await video.play(); } catch (e) { video = null; $('handNote').textContent = 'No camera: use the viewer button'; handStats.delegate = 'no camera: ' + ((e && e.message) || e); } }
    // (step 2) the GPS: asked for here, on the start page, so its question never comes up inside the viewer
    if (navigator.geolocation && !gpsWatch && (!xr.on || $('site').value === 'here')) { /* (a headset: asked only for Where I am, so no question comes up as the view opens) */ gpsDenied = false; const first = new Promise((res) => { gpsWatch = navigator.geolocation.watchPosition((p) => { gotGeo(p); res(true); }, (er) => { gpsErr = er.message || 'refused'; gpsDenied = er.code === 1; if (gpsDenied) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; } res(false); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); });
      if ($('site').value === 'here') { $('msg').textContent = 'Finding where you are...'; const okGeo = await Promise.race([first, new Promise((r) => setTimeout(() => r(false), 12000))]); $('msg').textContent = '';
        if (!okGeo) throw new Error(gpsDenied && inAppUI
          ? 'Open the iPhone\'s Settings, tap GEO-VR, then Location, and choose While Using the App. Then press Start again.'
          : gpsDenied
          ? '1. In Safari, tap aA beside the address, then Website Settings.\n2. Set Location to Allow, then press Start again.\nIf it is already set: the iPhone\'s Settings, Privacy & Security, Location Services, Safari Websites, While Using the App.'
          : 'The GPS gave no position yet' + (gpsErr ? ' (' + gpsErr + ')' : '') + '. Try outdoors with a clear view of the sky, or choose a place instead.'); } }
    if (xr.on) { try { await xrStart({ ended: () => { if (running) stop(); }, tap: (h) => { if (running && worker) pointTap(h, 'pinch'); } }); }
        catch (e) { throw new Error(e && e.name === 'SecurityError' ? 'Ready. Press Enter VR once more.' : 'The headset view did not open: ' + ((e && e.message) || e)); }
      await new Promise((res) => { xrGo = res; worker.postMessage({ xrSession: xr.session }); setTimeout(res, 5000); }); if (!xr.session) return; }
  } catch (e) { $('msg').textContent = (e && e.message) || String(e); return; }
  for (const k of Object.keys(stats)) delete stats[k]; Object.assign(stats, { seconds: 0, pictures: 0, late: 0, worst: 0, drawMs: [] });
  Object.assign(handStats, { looks: 0, found: 0, ms: [], pinches: 0 }); handSeenAt = performance.now() - 2000; handLastLook = 0;
  try { padPresses = padRumbles = padCards = 0; padBtn = {}; guideLine = 'Guide: not shown'; guideAt = -1; feltBy = { controller: 0, phone: 0 }; rumbleWhy = {}; } catch (e) {} /* (0.9.6: this run's own, as the view's counts; a Start made while the page is still being read finds them not yet made, and fresh anyway) */
  dev.onHeat = (t) => { if (worker) worker.postMessage({ heat: t }); }; /* (0.9.6: a hot phone draws less) */ baroStart(); devStart(); /* (in the iPhone app only) */ swNow();
  $('panel').hidden = true; $('bar').hidden = false; $('out').hidden = true; running = true; startedAt = performance.now(); recenter(); groundStart();
  if (!worker) drawStart(); if (lastGeo) worker.postMessage({ geo: lastGeo }); if ($('site').value !== siteSent) { siteSent = $('site').value; worker.postMessage({ site: siteSent }); }
  worker.postMessage({ go: true, size: fit() }); if (!xr.on) passAtStart(worker, Q.get('pass')); worker.postMessage({ ctl: ctlOut() }); if (Q.get('heat')) worker.postMessage({ heat: Q.get('heat') }); /* (0.9.6: ?heat=serious tries the cuts for heat on any browser) */ if (GROUND_ANY) worker.postMessage({ groundAny: true });
  clearInterval(quakeIv); quakeIv = setInterval(quakesAsk, 10 * 60 * 1000); quakesAsk();
  if (viewName) { const n = viewName; viewName = null; scanName = n; readScan(n).then((glb) => scanW.postMessage({ model: { glb, name: n } }, [glb.buffer])).catch((e) => worker.postMessage({ scanErr: 'could not read ' + n + ': ' + e.message })); }
  if (CTL.voice) voiceStart(); if (CTL.pad || xr.on) padStart(); if (!useHands()) { if (guideWanted()) { guideLine = 'Guide: started'; worker.postMessage({ guide: 'start' }); } else { padCards++; worker.postMessage({ padCard: 'show' }); } } tickStart(); testsStart(); streamPut('run', { on: true, site: $('site').value, mono: MONO, arkit: arMode }); $('stick').hidden = !(MONO && CTL.touch);
  if (video) worker.postMessage({ cam: { w: video.videoWidth, h: video.videoHeight } }); /* (the hand is drawn where the camera sees it: its picture's shape) */
  // the hand thread talks to the view through a channel of its own
  if (handW) { const ch = new MessageChannel(); handW.postMessage({ port: ch.port1 }, [ch.port1]); worker.postMessage({ handPort: ch.port2 }, [ch.port2]); }
  // the head: the motion sensor, or for the checks a head that looks slowly round (?auto=1)
  if (arMode) { worker.postMessage({ arkit: { lidar: !!(ar.avail && ar.avail.lidar) } }); /* (the head, position and hand come from ARKit's events) */ }
  else if (xr.on) { /* (the headset gives the view its head itself: src/view/xr-eyes.js) */ }
  else if (AUTO) { const t0 = abs(); timer = setInterval(() => { const t = (abs() - t0) / 1000; const q = fixedLook ? lookQ(fixedLook[0], fixedLook[1], fixedLook[2] || 0) : lookQ(20 * Math.sin(t * 0.6), -22 + 10 * Math.sin(t * 0.4)); worker.postMessage({ head: q, t: abs() }); streamPut('head', { q }, true); }, 16); }
  else { addEventListener('deviceorientation', onTurn); setTimeout(() => { if (!sensor) mouseLook(); }, 800); }
  // each camera picture, as it comes, to the hand finder (one at a time)
  if (video && handW) { const canFrame = typeof VideoFrame !== 'undefined';
    const onFrame = () => { if (!running) return; try { if (!handBusy && handDue()) { const f = canFrame ? new VideoFrame(video) : null; if (f) { handBusy = true; handW.postMessage({ frame: f }, [f]); } } } catch (e) {}
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(onFrame); else setTimeout(onFrame, 33); };
    onFrame(); }
  else if (FAKE_HAND && handW && !arMode) { timer = timer || 0; const iv = setInterval(() => { if (!running) { clearInterval(iv); return; } if (!handBusy && handDue()) { handBusy = true; handW.postMessage({ frame: {} }); } }, 33); }
}
document.addEventListener('visibilitychange', () => { if (worker && running && document.hidden) worker.postMessage({ hidden: true }); });
// (after the review) losing focus without being hidden: the notice shade, Control Centre, a call coming in
addEventListener('blur', () => { if (worker && running) worker.postMessage({ away: 'the page lost focus (the notice shade, Control Centre or a call)' }); });
// the page's own tick, five times a second: when the view has a long gap, a gap in these says the page stopped too
let tickIv = 0, lastTick = 0;
function tickStart() { clearInterval(tickIv); lastTick = Date.now(); tickIv = setInterval(() => { const t = Date.now(); if (worker && running) worker.postMessage({ tick: t, tickGap: t - lastTick }); lastTick = t; }, 200); } /* (a long gap while out of sight is put down to that in the report) */
// ---------- phone tests (GEO-VR 2.0 step 1, src/tour.js): the test tour and the heat test, from Settings > Phone tests ----------
// The tour shows a card for each untried tool in the Tools wheel and moves on when it has been used (or after a minute);
// the heat test holds one change for a 5-minute run, so runs can be set side by side. Both are kept on this phone only.
const tour = makeTour(); let heatTest = '', heatRan = '', heatIv = 0, heatShown = false, photosKept = null;
const tourWanted = () => { if (Q.get('tour') === '1') return true; if (Q.get('tour') === '0') return false; try { return localStorage.getItem('geoTour') === 'on'; } catch (e) { return false; } };
const heatWanted = () => { try { return heatRung(Q.get('heattest') || localStorage.getItem('geoHeatTest') || ''); } catch (e) { return heatRung(Q.get('heattest') || ''); } };
heatTest = heatWanted();
try { $('tourOn').checked = tourWanted(); $('tourOn').onchange = () => { try { localStorage.setItem('geoTour', $('tourOn').checked ? 'on' : 'off'); } catch (e) {} };
  $('heatTest').value = heatTest; $('heatTest').onchange = () => { heatTest = heatRung($('heatTest').value); try { localStorage.setItem('geoHeatTest', heatTest); } catch (e) {} }; } catch (e) {}
function testsStart() {
  heatRan = heatTest = heatWanted(); heatShown = false; const t0 = performance.now();
  if (heatTest === 'nophotos' && LAYERS.imagery) { photosKept = true; LAYERS.imagery = false; worker.postMessage({ layers: { ...LAYERS } }); }
  if (heatTest === 'eyes85') worker.postMessage({ eyesHold: 0.85 });
  if (tourWanted()) tour.begin(t0, tools.used);
  clearInterval(heatIv); heatIv = setInterval(() => { if (!running || !worker) return; const t = performance.now();
    if (tour.active) { const c = tour.tick(t, tools.used); if (c) worker.postMessage({ tourCard: c }); }
    if (heatTest && !heatShown && t - t0 >= HEAT_MS) { heatShown = true; worker.postMessage({ tourCard: { kicker: 'Heat test \u00b7 ' + heatTest, title: '5 minutes done', line: 'Press Menu to stop, then Copy report. Let the phone cool for 10 minutes before the next one.', ms: 12000, tone: 'alert' } }); } }, 500); }
function testsStop() { clearInterval(heatIv); heatIv = 0; tour.stop(performance.now());
  if (photosKept) { photosKept = null; LAYERS.imagery = true; if (worker) worker.postMessage({ layers: { ...LAYERS } }); }
  if (heatRan === 'eyes85' && worker) worker.postMessage({ eyesHold: +Q.get('eyes') > 0 ? +Q.get('eyes') : 0 }); }
function onTurn(e) { if (e.alpha == null) return; sensor = true; if (worker && running) { const q = turnOf(e); worker.postMessage({ head: q, t: abs() }); streamPut('head', { q }, true); compassFrom(e); } }
// with no motion sensor (a desktop), the view is turned by dragging
let mouse = null;
const lookYP = { yaw: 0, pitch: -20 }; let dragLook = false;
function mouseLook() { dragLook = true; const v = $('view'); v.onpointerdown = (e) => { mouse = [e.clientX, e.clientY, false]; };
  v.onpointermove = (e) => { if (!mouse) return; const dx = e.clientX - mouse[0], dy = e.clientY - mouse[1]; if (Math.abs(dx) + Math.abs(dy) > 4) mouse[2] = true; mouse[0] = e.clientX; mouse[1] = e.clientY; lookYP.yaw += dx * 0.25; lookYP.pitch = Math.max(-85, Math.min(85, lookYP.pitch + dy * 0.25)); worker.postMessage({ head: lookQ(lookYP.yaw, lookYP.pitch), t: abs() }); };
  worker.postMessage({ head: lookQ(lookYP.yaw, lookYP.pitch), t: abs() }); }
// the viewer's button touches the screen: a pick, the same as a pinch (a drag on a desktop is a look, not a pick)
$('view').addEventListener('pointerup', (e) => { const dragged = mouse && mouse[2]; mouse = null; const multi = touches.size > 1 || (twoUsed && touches.size > 0); touchEnd(e); if (!touches.size && twoUsed) { twoUsed = false; return; } if (!dragged && !multi && running && worker) worker.postMessage({ tap: true }); });
// keys, on a computer: Space picks; arrows or W A S D walk (or slide the table); + and - zoom; Q and E turn the table
const keysDown = new Set();
function keyWalk() { if (!worker) return; const x = (keysDown.has('right') ? 1 : 0) - (keysDown.has('left') ? 1 : 0), y = (keysDown.has('up') ? 1 : 0) - (keysDown.has('down') ? 1 : 0); worker.postMessage({ walk: { x, y } }); }
const KEYDIR = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
addEventListener('keydown', (e) => { if (!running || !worker) return;
  if (e.code === 'Space') { e.preventDefault(); worker.postMessage({ tap: true, by: 'key' }); } /* (0.8.6: counted apart from a touch on the screen) */
  else if (KEYDIR[e.code]) { e.preventDefault(); if (!keysDown.has(KEYDIR[e.code])) { keysDown.add(KEYDIR[e.code]); keyWalk(); } }
  else if (e.key === 'l' || e.key === 'L') setLook(LOOKS[(LOOKS.indexOf(LOOK) + 1) % LOOKS.length]);
  else if (e.key === '+' || e.key === '=') worker.postMessage({ zoomBy: 1.25 });
  else if (e.key === '-' || e.key === '_') worker.postMessage({ zoomBy: 0.8 });
  else if (e.code === 'KeyQ') worker.postMessage({ turnBy: 15 * D }); else if (e.code === 'KeyE') worker.postMessage({ turnBy: -15 * D }); });
addEventListener('keyup', (e) => { if (KEYDIR[e.code] && keysDown.delete(KEYDIR[e.code])) keyWalk(); });

// the stick (plain screen, ?mono=1): push it to walk the way you face, or slide the table model
{ const st = $('stick'), kn = $('knob'); let id = null;
  const move = (e) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = e.clientX - r.left - R, y = e.clientY - r.top - R; const l = Math.hypot(x, y); if (l > R) { x *= R / l; y *= R / l; }
    kn.style.transform = 'translate(' + x + 'px,' + y + 'px)'; if (worker) worker.postMessage({ walk: { x: x / R, y: -y / R } }); };
  st.addEventListener('pointerdown', (e) => { id = e.pointerId; st.setPointerCapture(id); move(e); e.stopPropagation(); });
  st.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; kn.style.transform = ''; if (worker) worker.postMessage({ walk: { x: 0, y: 0 } }); e.stopPropagation(); };
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end); }

// two fingers on the picture (plain screen): spread to zoom the table in, pinch to zoom out, twist to turn it
const touches = new Map(); let two = null, twoUsed = false;
$('view').addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) { two = null; twoUsed = true; } });
$('view').addEventListener('pointermove', (e) => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size !== 2 || !CTL.touch || !worker) return; const [a, b] = [...touches.values()], d = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (two) { if (d > 0 && two.d > 0) worker.postMessage({ zoomBy: d / two.d }); let da = ang - two.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; worker.postMessage({ turnBy: -da }); }
  two = { d, ang }; });
const touchEnd = (e) => { touches.delete(e.pointerId); if (touches.size < 2) two = null; };
$('view').addEventListener('pointercancel', touchEnd);

// (0.6.0) a game controller (an Xbox one, paired with the phone over Bluetooth, shows up as a standard gamepad in
// Safari and in the app): read here each picture, while running. Left stick walks (or slides the table model); right
// stick turns the table model, or looks round where there is no motion sensor; A picks (the same as a pinch); B goes
// back to the table; X builds detail where the ring is; Y goes to Where I am; LB opens the Tools ring (field
// note, LiDAR scan, look; 0.9.8, Brian 8 Dec). src/padmap.js has the whole map. Nothing needs the right bumper (C6); the triggers zoom; the D-pad's up and
// down step through the places and its left and right turn the model; Menu stops and shows the start page.
// (0.8.4) The View button (the small one left of the Xbox button) shows or hides a card of what each button does; it
// shows by itself for 12 s at Start with the controller chosen. Picks are felt where the browser can rumble the
// controller (Chrome can; where it cannot, nothing happens): a short tap for a panel, a firmer one when it moves you, a
// faint one when nothing was under the ring.
// (the guided first 30 s) the first run with the controller teaches it by doing, in place of the button card; ?guide=1
// asks for it again, and so does "How it works" on the start page (it forgets geoGuide)
let guideLine = 'Guide: not shown', guideAt = -1;
const rumbleSplit = () => { const n = { pick: 'picks', B: 'B (back to the table)', guide: 'guide steps', focus: 'focus ticks' }, p = Object.keys(n).filter((k) => rumbleWhy[k]).map((k) => rumbleWhy[k] + ' ' + n[k]); return p.length ? ' (' + p.join(', ') + ')' : ''; };
const guideWanted = () => { if (Q.get('guide') === '1') return true; if (Q.get('guide') === '0' || Q.get('auto') === '1') return false; try { return localStorage.getItem('geoGuide') !== 'done'; } catch (e) { return false; } };
let padOn = false, padRaf = 0, padT = 0, padSeen = '', padWas = [], padWalk = [0, 0], padPresses = 0, padRumbles = 0, padCan = null, padCards = 0, padBtn = {};
// (0.8.6) each button's presses, for the report: the owner's 0.8.2 report had 24 presses but only 1 pick by A, and 9 by a touch
// (0.9.5) the buttons and what each does are in src/padmap.js, one place for this, the button card and the C6 check
const PB = (act) => padButtons(act), anyPress = (press, act) => PB(act).find((i) => press(i));
let padStamp = 0;
function padHit(i) { if (worker) worker.postMessage({ pressT: padStamp > 0 && padStamp <= performance.now() ? performance.timeOrigin + padStamp : abs() }); /* (0.11.12: when the controller was read, for how fast the app answers) */ padPresses++; const n = PAD_NAMES[i] || 'button ' + i; padBtn[n] = (padBtn[n] || 0) + 1; }
// (0.8.12) Safari on the iPhone has no rumble for a controller (navigator.getGamepads gives no vibrationActuator there;
// the owner's 0.8.7 report: "this browser cannot rumble the controller"). The iPhone app's native part (number 3 on)
// can, through Apple's GameController haptics: a pick made with the controller is felt in the controller, and when the
// controller cannot rumble, or the pick came from the viewer's button, it is felt as a tap of the phone. Where neither
// can be had, the ring's pulse in the view (drawn by the view itself) is the only sign, and it is there for every pick.
const RUMBLE = { panel: [0.0, 0.5, 45], move: [0.55, 0.35, 90], miss: [0.0, 0.18, 30], back: [0.0, 0.35, 35], tick: [0.0, 0.14, 16] }; /* (0.11.0: tick, the focus moving; only ever felt in the controller, never as a phone tap) */
// (0.9.6) each rumble's reason is counted for the report: Brian's 0.9.2 report had 34 rumbles for 25 picks felt in the phone
// (they were 15 picks with A, 9 presses of B and 10 guide steps, as meant, but the report could not say so)
let feltBy = { controller: 0, phone: 0 }, nativeFeel = appNative >= 3, rumbleWhy = {};
const rumbled = (why) => { padRumbles++; feltBy.controller++; rumbleWhy[why] = (rumbleWhy[why] || 0) + 1; };
function rumble(kind, by = 'pad', why = 'pick') { const f = RUMBLE[kind]; if (!f) return;
  if (by === 'pad' && xrRumble(Math.max(f[0], f[1]), f[2])) { padCan = true; rumbled(why); return; }
  const g = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean)[0] : null, v = g && g.vibrationActuator;
  if (kind === 'tick' && !(g && ((v && v.playEffect) || padCan === true))) return; /* (no controller that can rumble: no tick, and never a phone tap for it) */
  if (by === 'pad' && v && v.playEffect) { padCan = true;
    try { const r = v.playEffect('dual-rumble', { startDelay: 0, duration: f[2], strongMagnitude: f[0], weakMagnitude: f[1] }); rumbled(why); if (r && r.catch) r.catch(() => {}); } catch (e) {} return; }
  if (nativeFeel && window.Capacitor) { /* (the app: the controller if it was the controller's pick and it can, else the phone) */
    window.Capacitor.nativePromise('PadHaptics', 'play', { kind: kind === 'tick' ? 'miss' : kind, pad: by === 'pad' }).then((r) => { const w = r && r.by; if (w === 'controller') { padCan = true; rumbled(why); } else if (w === 'phone') { if (by === 'pad' && padCan == null) padCan = false; feltBy.phone++; } })
      .catch(() => { nativeFeel = false; }); return; }
  if (by === 'pad') padCan = false; }
// (0.11.13) the run report's Fly drone line: what the drone did this run (each flight is also kept with the drone itself)
function droneLine(s) {
  if (!s || !s.starts) return 'Fly drone: not used (Tools ring, Fly drone)';
  const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's'), wind = s.windBy === 'weather' ? s.wind + ' km/h from the weather service' : s.windBy === 'none' ? 'calm (no weather reading)' : 'test wind ' + s.windBy + ' (' + s.wind + ' km/h)';
  return 'Fly drone: ' + pl(s.starts, 'flight') + ' of ' + (s.name || 'a drone') + ' (' + (s.typical ? 'typical figures' : 'its own figures') + ', thrust ' + s.twr + ' times its weight); '
    + s.flown + ' m flown, top ' + s.top + ' m/s (' + Math.round(s.top * 3.6) + ' km/h), highest ' + s.high + ' m, ' + s.air + ' s in the air, battery down to ' + s.minBat + ' %; '
    + pl(s.takeoffs, 'takeoff') + ', ' + pl(s.landings, 'landing') + ', ' + pl(s.crashes, 'crash').replace('crashs', 'crashes') + '; wind: ' + wind + (s.tooHeavy ? '; too heavy to lift off' : '') + (s.err ? '; error: ' + s.err : '') + (s.on ? '; flying now' : '');
}
// (0.11.13) the wind a flying drone meets: the weather's latest reading (National Weather Service station, US only), or a
// test wind picked in My drones (localStorage 'geoDroneWind': live, calm, breeze, strong). m/s; from: radians from north.
function droneWindNow() {
  let pick = 'live'; try { pick = localStorage.getItem('geoDroneWind') || 'live'; } catch (e) {}
  const TEST = { calm: [0, 0], breeze: [20, 28], strong: [40, 55] }; /* (km/h, steady and gusts; from the west) */
  if (TEST[pick]) return { speed: TEST[pick][0] / 3.6, gust: TEST[pick][1] / 3.6, from: 270 * D, by: pick };
  const o = wx && !wx.failed && wx.obs;
  if (!o || o.windKmh == null) return { speed: 0, gust: 0, from: 0, by: 'none' };
  return { speed: o.windKmh / 3.6, gust: (o.gustKmh || 0) / 3.6, from: (o.windDir || 0) * D, by: 'weather', time: o.time || null };
}
let padThr = [0, 0], droneOn = false, padStick2 = [0, 0]; /* (0.11.13: while a drone flies, the right stick and the D-pad are its) */ const PAD_DEAD = 0.2, dz = (v) => (Math.abs(v) < PAD_DEAD ? 0 : (v - Math.sign(v) * PAD_DEAD) / (1 - PAD_DEAD));
// (0.9.8) the Tools ring: its state on the page, drawn by the view ({ tools })
// (0.11.19, Brian 8 Dec: "category pages") two levels: LB opens the wheel of groups (TOOL_GROUPS); A opens a group's own
// wheel of tools, A there uses one, B goes back to the groups (B on the groups closes). The D-pad or either stick points
// at a place on the wheel (up is the top one), as a console's wheel does; the left stick stops walking while it is open.
const tools = { open: false, level: 'groups', gsel: 0, sel: 0, lastG: 0, lastIn: {}, opened: 0, aim: -1, used: {}, groups: {} };
function toolsList() { return tools.level === 'groups' ? TOOL_GROUPS : groupTools(TOOL_GROUPS[tools.gsel].id); }
function toolsShow() { if (!worker) return; const g = TOOL_GROUPS[tools.gsel], inG = tools.level === 'tools', list = toolsList(), at = inG ? tools.sel : tools.gsel;
  worker.postMessage({ tools: { open: tools.open, level: tools.level, sel: at, title: inG ? g.name : 'Tools', count: inG ? (at + 1) + ' of ' + list.length : list.length + ' groups',
    use: inG ? 'Use' : 'Open', back: inG ? 'Back' : 'Close', items: inG ? list.map((t) => [t.name, t.sub]) : list.map((x) => [x.name, x.sub, groupTools(x.id).length]) } }); }
// the place on a wheel of n nearest to a direction (radians, 0 right, a quarter turn down; the wheel's first is at the top)
function toolsNearest(n, dir) { let best = 0, bd = 9; for (let q = 0; q < n; q++) { const an = -Math.PI / 2 + (q * 2 * Math.PI) / n, d = Math.abs(Math.atan2(Math.sin(dir - an), Math.cos(dir - an))); if (d < bd - 1e-6) { bd = d; best = q; } } return best; }
queueMicrotask(() => Object.assign(window.geoVR, { scope: () => scopeState(), scopeToggle: () => scopeToggle(worker), tools: () => ({ open: tools.open, level: tools.level, group: TOOL_GROUPS[tools.gsel].id, sel: tools.level === 'tools' ? tools.sel : tools.gsel, items: toolsList().map((t) => t.id) }) })); /* (for the checks: tests/quick/34-tools-wheel.cjs) */
function toolsAim(q) { const inG = tools.level === 'tools'; if (q === (inG ? tools.sel : tools.gsel)) return false; if (inG) tools.sel = q; else tools.gsel = q; toolsShow(); sfx('move'); rumble('tick', 'pad', 'focus'); return true; }
function toolsClose() { tools.open = false; toolsShow(); }
function toolsOpen() { sfx('open'); tools.open = true; tools.level = 'groups'; tools.gsel = tools.lastG; tools.opened++; tools.aim = -1; toolsShow(); } /* (opens on the groups, at the group last used) */
function toolsBack() { if (tools.level === 'tools') { tools.level = 'groups'; tools.aim = -1; toolsShow(); sfx('back'); } else { toolsClose(); sfx('close'); } }
function toolsUse(by = 'pad') {
  if (tools.level === 'groups') { const g = TOOL_GROUPS[tools.gsel]; tools.level = 'tools'; tools.sel = Math.min(tools.lastIn[g.id] || 0, groupTools(g.id).length - 1); tools.aim = -1; tools.groups[g.id] = (tools.groups[g.id] || 0) + 1; toolsShow(); sfx('open'); rumble('tick', 'pad', 'focus'); return; }
  sfx('pick'); const g = TOOL_GROUPS[tools.gsel], t = groupTools(g.id)[tools.sel]; tools.lastG = tools.gsel; tools.lastIn[g.id] = tools.sel; tools.used[t.id] = (tools.used[t.id] || 0) + 1; toolsClose();
  if (t.id === 'note') { noteButton(true, 0); if (by !== 'pad') noteButton(false, null); /* (a trigger or a pinch: a note at once; a voice memo is A held) */ } else if (t.id === 'atlas') atlasCycle(); else if (t.id === 'scope') scopeToggle(worker); else worker.postMessage({ cmd: t.cmd, by: 'pad' }); }
// (0.11.33) a trigger or a pinch on a headset: on the Tools wheel it uses what it points at (its middle goes back, off the
// wheel closes it); anywhere else the view picks where that hand points. The other hand's first pull at the wheel only
// takes over the pointing.
function pointTap(h, by) { if (tools.open) { if (h !== xr.hand) { xr.hand = h; xr.n.swaps++; return; }
    if (xr.wheel === 'mid') toolsBack(); else if (typeof xr.wheel === 'number') { toolsAim(xr.wheel); toolsUse(by); } else { toolsClose(); sfx('close'); } return; }
  if (!scopeActive()) worker.postMessage({ tap: true, by, hand: h }); }
// what is in your hands on a headset, looked at with every picture: the words, the card and the aim follow it
let xrWheelWas = null, xrHeld = '';
function xrInput(pad) { const s = xrScheme(pad), held = xrSources()[0]; if (held) xrHeld = controllerName(held.profiles);
  if (s !== xr.scheme) { xr.scheme = s; xr.n.switches++; setScheme(s); worker.postMessage({ scheme: s }); worker.postMessage({ ctl: ctlOut() }); if (s === 'hands') worker.postMessage({ guide: 'stop' }); padWas = Array(20).fill(true); padCards++; worker.postMessage({ padCard: 'show' }); } /* (padWas: the press that brought the other controls in does nothing else) */
  if (tools.open && xr.wheel !== xrWheelWas && typeof xr.wheel === 'number') toolsAim(xr.wheel); xrWheelWas = tools.open ? xr.wheel : null;
  if (s === 'touch') { const h = xrTrigger(scopeActive()); if (h) { padHit(h === 'left' ? 6 : 7); pointTap(h, 'trigger'); } } }
function padStart() { padOn = true; padWas = []; padT = 0; cancelAnimationFrame(padRaf); padRaf = xrFrame(padRead); }
function padStop() { padOn = false; cancelAnimationFrame(padRaf); }
function padRead(t) { if (!padOn || !running) return; padRaf = xrFrame(padRead);
  const dt = padT ? Math.min(0.1, Math.max(0, (t - padT) / 1000)) : 1 / 60; padT = t; /* (0.10.3: sticks and triggers go by the time since the last picture, not per picture: a 120 or 144 Hz screen read them twice as often and turned and zoomed twice as fast) */
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; if (xr.session && worker) xrInput(pads[0]); const g = xr.session && xr.scheme !== 'pad' ? xrPad(scopeActive()) : pads[0]; if (!g || !worker) return; padSeen = g.id || 'a controller'; { const ts = g.timestamp || 0, nw = performance.now(); padStamp = ts > nw - 100 && ts <= nw ? ts : 0; } /* (0.11.17: the iPhone's controller time is on another clock (a 2000 ms press in Brian's 0.11.12 run): used only when it is from the last 0.1 s on this page's clock, else the time of reading) */
  const ax = g.axes || [], bt = g.buttons || [], down = (i) => !!(bt[i] && (bt[i].pressed || bt[i].value > 0.5)), press = (i) => down(i) && !padWas[i];
  const lx = dz(ax[0] || 0), ly = -dz(ax[1] || 0), rx = dz(ax[2] || 0), ry = dz(ax[3] || 0);
  { const sc = scopeActive(), wlx = tools.open || sc ? 0 : lx, wly = tools.open || sc ? 0 : ly; if (Math.abs(wlx - padWalk[0]) > 0.02 || Math.abs(wly - padWalk[1]) > 0.02) { padWalk = [wlx, wly]; worker.postMessage({ walk: { x: wlx, y: wly } }); } } /* (0.11.19: the left stick aims the Tools wheel while it is open) */
  if (droneOn && !tools.open) { if (Math.abs(rx - padStick2[0]) > 0.02 || Math.abs(ry - padStick2[1]) > 0.02) { padStick2 = [rx, ry]; worker.postMessage({ stick2: padStick2 }); } }
  else if (g.turns) { const t = tools.open ? null : xrTurn(rx, ry, dt); if (t === 'snap') rumble('tick', 'pad', 'focus'); else if (t) worker.postMessage(t.turn ? { turnBy: t.turn * 60 * D } : { zoomBy: t.zoom }); } /* (0.11.33: a headset's right stick) */
  else if ((rx || ry) && !tools.open && !scopeActive()) { if (dragLook) { lookYP.yaw += rx * 120 * dt; lookYP.pitch = Math.max(-85, Math.min(85, lookYP.pitch + ry * 90 * dt)); worker.postMessage({ head: lookQ(lookYP.yaw, lookYP.pitch), t: abs() }); } else if (rx) worker.postMessage({ turnBy: -rx * 60 * D * dt }); } /* (full over: 60 degrees a second) */
  const lt = bt[6] ? bt[6].value : 0, rt = bt[7] ? bt[7].value : 0; if (Math.abs(lt - padThr[0]) > 0.02 || Math.abs(rt - padThr[1]) > 0.02 || (lt === 0) !== (padThr[0] === 0) || (rt === 0) !== (padThr[1] === 0)) { padThr = [lt, rt]; worker.postMessage({ thr: padThr }); } /* (0.10.11: held, for jet flight's speed) */ if ((rt > 0.1 || lt > 0.1) && !scopeActive()) worker.postMessage({ zoomBy: Math.pow(2, (rt - lt) * 1.2 * dt) }); /* (a full pull: a bit over twice as big each second; it was 4.4 times a second at 60 Hz) */
  let i;
  if (rbDown) noteButton(noteKey != null && down(noteKey), null); /* (a note being dropped: held A records a memo) */
  // (0.9.8) the Tools wheel (LB): while it is open the D-pad or a stick points, A opens the group or uses the tool, B goes
  // back a level (or closes), LB closes it
  if (tools.open) {
    const n = toolsList().length, sx = Math.abs(rx) + Math.abs(ry) > Math.abs(lx) + Math.abs(ly) ? rx : lx, sy = Math.abs(rx) + Math.abs(ry) > Math.abs(lx) + Math.abs(ly) ? ry : -ly; /* (either stick; ly was turned up-positive above, ry is down-positive) */
    const dp = press(12) ? 12 : press(15) ? 15 : press(13) ? 13 : press(14) ? 14 : null;
    if (dp != null) { padHit(dp); toolsAim(toolsNearest(n, { 12: -Math.PI / 2, 15: 0, 13: Math.PI / 2, 14: Math.PI }[dp])); }
    if (Math.hypot(sx, sy) > 0.6) { const q = toolsNearest(n, Math.atan2(sy, sx)); if (q !== tools.aim) { tools.aim = q; toolsAim(q); } } else tools.aim = -1;
    if (press(0)) { padHit(0); toolsUse(); }
    else if ((i = anyPress(press, 'back')) != null) { padHit(i); toolsBack(); }
    else if ((i = anyPress(press, 'tools')) != null) { padHit(i); toolsClose(); sfx('close'); }
    if ((i = anyPress(press, 'stop')) != null) { padHit(i); toolsClose(); padWas = []; stop(); return; }
    padWas = bt.map((b, k) => down(k)); return; }
  if ((i = anyPress(press, 'tools')) != null) { padHit(i); toolsOpen(); }
  // (0.11.25) the microscope, while open: the sticks, triggers, D-pad, A and X are its (src/microscope.js scopePad); B
  // closes it; LB (above), View and Menu do what they always do
  if (scopeActive()) { scopePad({ lx, ly, rx, ry, lt, rt, dt }, press, padHit);
    if ((i = anyPress(press, 'back')) != null) { padHit(i); scopeToggle(worker); sfx('back'); }
    if ((i = anyPress(press, 'card')) != null) { padHit(i); padCards++; worker.postMessage({ padCard: 'toggle' }); sfx('open'); }
    if ((i = anyPress(press, 'stop')) != null) { padHit(i); padWas = []; stop(); return; }
    padWas = bt.map((b, k) => down(k)); return; }
  if ((i = anyPress(press, 'pick')) != null) { padHit(i); worker.postMessage({ tap: true, by: 'pad' }); }
  if ((i = anyPress(press, 'back')) != null) { padHit(i); worker.postMessage({ cmd: 'table', by: 'pad' }); rumble('back', 'pad', 'B'); sfx('back'); }
  if ((i = anyPress(press, 'card')) != null) { padHit(i); padCards++; worker.postMessage({ padCard: 'toggle' }); sfx('open'); }
  if ((i = anyPress(press, 'detail')) != null) { padHit(i); worker.postMessage({ cmd: 'detail', by: 'pad' }); }
  if ((i = anyPress(press, 'here')) != null) { padHit(i); worker.postMessage({ cmd: 'here', by: 'pad' }); } /* (Y: Where I am, as before) */
  if (droneOn && (press(12) || press(13))) { padHit(press(12) ? 12 : 13); worker.postMessage({ cmd: 'droneCam', arg: press(12) ? 'fpv' : 'watch', by: 'pad' }); padWas = bt.map((b, k) => down(k)); return; } /* (0.11.13: D-pad up, its camera; down, watch it) */
  if (press(12) && lastStats && lastStats.flight && lastStats.flight.on) { padHit(12); worker.postMessage({ cmd: 'jetView', by: 'pad' }); padWas = bt.map((b, k) => down(k)); return; } /* (F-104, Brian 8 Dec: D-pad up while flying, behind the plane or in its seat) */
  if (press(14)) { padHit(14); worker.postMessage({ cmd: 'turnLeft', by: 'pad' }); } if (press(15)) { padHit(15); worker.postMessage({ cmd: 'turnRight', by: 'pad' }); }
  if (press(12) || press(13)) { padHit(press(13) ? 13 : 12); const ks = Object.keys(SITES), j = ks.indexOf(lastStats && lastStats.siteKey), k = ks[((j < 0 ? 0 : j) + (press(13) ? 1 : ks.length - 1)) % ks.length]; worker.postMessage({ cmd: 'site', arg: k, by: 'pad' }); }
  if ((i = anyPress(press, 'stop')) != null) { padHit(i); padWas = []; stop(); return; }
  padWas = bt.map((b, i) => down(i)); }

// the voice (Safari and Chrome have a speech recogniser built in; the phone asks once for the microphone). What it
// hears is turned into one of a few commands for the view; it keeps listening until Stop.
let rec = null, voiceOn = false, heard = '', voiceErr = '';
function voiceStart() { const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { voiceErr = 'this browser has no speech recogniser'; return; } voiceOn = true; wakes = 0; wakeUntil = 0;
  try { rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.continuous = true;
    rec.interimResults = true; /* (0.8.1: words as they come, so the listening sign shows as soon as the wake word is said) */
    rec.onresult = (ev) => { const r = ev.results[ev.results.length - 1]; voiceHeard(r[0].transcript, r.isFinal); };
    rec.onerror = (ev) => { voiceErr = ev.error || 'error'; if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') voiceOn = false; };
    rec.onend = () => { if (voiceOn && running) setTimeout(() => { try { rec.start(); } catch (e) {} }, 250); };
    rec.start(); } catch (e) { voiceErr = (e && e.message) || String(e); } }
function voiceStop() { voiceOn = false; if (rec) { try { rec.stop(); } catch (e) {} } rec = null; wakeUntil = 0; }
// (0.8.1) the wake word. Talk near you does nothing until the word is heard; then the command can follow in the same
// breath ("Geo, zoom in") or within 6 seconds after it ("Geo" ... "zoom in"), while a blue "Listening" sign shows in the
// viewer. The phone's recogniser does the hearing (no extra download); a blank wake word runs every command, as before.
const WAKE_MS = 6000; let wakeUntil = 0, wakes = 0;
const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// what the recogniser writes for "Geo" varies: the word itself, then the spellings it was seen to use for it
function wakeForms() { const w = plain(CTL.wake); if (!w) return []; return w === 'geo' ? ['geo', 'gio', 'jio', 'g o', 'gee oh', 'geo vr'] : [w]; }
// the wake word's last place in what was heard, and the words after it
function wakeIn(text) { const t = plain(text), forms = wakeForms(); if (!forms.length) return { always: true, after: t };
  let at = -1, len = 0; for (const w of forms) { const i = (' ' + t + ' ').lastIndexOf(' ' + w + ' '); if (i > at || (i === at && w.length > len)) { at = i; len = w.length; } }
  return at < 0 ? null : { after: t.slice(at + len).trim() }; }
function listen(on) { const now = performance.now(); if (on && now >= wakeUntil) wakes++; wakeUntil = on ? now + WAKE_MS : 0;
  if (worker) worker.postMessage({ listen: { on, ms: WAKE_MS } }); if (on) $('live').textContent = 'Listening for a command'; }
function voiceCommand(text) { const t = ' ' + text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ';
  { const m = t.match(/^ (?:take a |make a |drop a )?note (?:that |saying )?(.*)$/); if (m) return ['note', m[1].trim()]; } /* (field notes: "note ..." keeps the words) */
  for (const [k, s] of Object.entries(SITES)) { const name = s.name.split(',')[0].toLowerCase(); if (t.includes(' ' + name + ' ') || (name.length > 6 && t.includes(name.replace(/^(mount|mt) /, '')))) return ['site', k]; }
  const has = (...w) => w.some((x) => t.includes(' ' + x + ' '));
  // (after the review) two words each, so a single "left", "back" or "OK" in talk near you does nothing
  if (has('zoom in')) return ['zoomIn']; if (has('zoom out')) return ['zoomOut'];
  if (has('turn left')) return ['turnLeft']; if (has('turn right')) return ['turnRight'];
  if (has('reset view', 'reset map', 'reset table')) return ['reset']; if (has('more detail', 'build detail', 'add detail')) return ['detail']; if (has('rocks off', 'rock card off', 'hide the rock', 'what rock off')) return ['rock', 'off']; if (has('what rock', 'which rock', 'name the rock')) return ['rock', 'on']; if (has('take a sight', 'take sight', 'mark the star', 'mark it')) return ['sight']; if (has('sextant off', 'close the sextant')) return ['sextant', 'off']; if (has('sextant', 'star sight', 'star fix')) return ['sextant', 'on']; /* (0.11.10: the Sextant) */
  if (has('where am i', 'where i am')) return ['here'];
  if (has('see through off', 'camera off', 'pass through off')) return ['pass', 'off']; if (has('see through', 'pass through', 'camera on', 'show the room')) return ['pass']; /* (0.11.11) */
  if (has('take off', 'jet flight', 'start flying', 'fly mode')) return ['jet']; /* (0.11.7: "Geo, take off"; again to land) */
  if (has('underground', 'under the ground', 'look under', 'cut away')) return ['under'];
  if (has('back to today', 'deep time off')) return ['deeptime', 'off']; if (has('deep time', 'long ago', 'million years', 'go back in time')) return ['deeptime']; /* (0.11.2) */
  if (has('gravity map', 'show gravity', 'gravity on')) return ['atlas', 'gravity']; if (has('geoid map', 'show geoid', 'geoid on')) return ['atlas', 'geoid']; if (has('gravity off', 'geoid off', 'atlas off')) return ['atlas', 'off'];
  if (has('earth', 'the globe', 'show globe', 'whole world')) return ['earth']; if (has('next map', 'change map')) return ['layer'];
  if (has('show table', 'back to table', 'back to the table', 'the table')) return ['table'];
  if (has('go here', 'go there', 'pick this', 'pick that')) return ['go'];
  return null; }
function voiceHeard(text, final = true) { const w = wakeIn(text), live = performance.now() < wakeUntil;
  if (!final) { if (w && !w.always && !live) listen(true); return; } /* (words still coming: only the sign) */
  heard = text.trim(); const said = w ? w.after : live ? plain(heard) : null;
  if (said == null) { $('live').textContent = 'Heard talk, no "' + CTL.wake + '" first'; return; }
  const c = said ? voiceCommand(said) : null;
  if (c) { if (c[0] === 'atlas') atlasCycle(c[1]); else if (worker) worker.postMessage({ cmd: c[0], arg: c[1], by: 'voice' }); if (!w || !w.always) listen(false); }
  else if (w && !w.always) listen(true); /* (the wake word alone, or with words that are not a command: still listening) */
  $('live').textContent = c ? 'Heard "' + heard + '": ' + c[0] : w && !w.always ? 'Listening for a command' : 'Heard "' + heard + '" (not a command)'; }

// (0.7.2) weather alerts and the latest weather, from the US National Weather Service (src/weather.js): asked for when
// the viewer starts and every 10 minutes while it runs, for the GPS spot (or, with no fix, the middle of the place in
// view); shown as a banner in the viewer when it comes or changes, on the bar at the top, and as a line in the report.
// It hangs off the view's messages, so the rest of this page needs no change for it.
import { weatherFor, weatherBanner, weatherShort, weatherLine } from './weather.js';
let wx = null, wxBusy = false, wxTimer = 0, wxShown = 0, wxHooked = null;
function wxHook() { if (!worker || wxHooked === worker) return; wxHooked = worker;
  worker.addEventListener('message', (e) => { const m = e.data; if (m.wxShown) wxShown = m.wxShown;
    if (m.stats && running) { const w = weatherShort(wx); if (w) $('live').textContent += ' · ' + w;
      if (!wxTimer) { wxRefresh(); wxTimer = setInterval(() => { if (running) wxRefresh(); else { clearInterval(wxTimer); wxTimer = 0; } }, 10 * 60000); } } }); }
setInterval(() => { wxHook(); if (!running && wxTimer) { clearInterval(wxTimer); wxTimer = 0; } }, 500);
queueMicrotask(() => Object.assign(window.geoVR, { weather: () => wx, weatherShown: () => wxShown, weatherAgain: () => wxRefresh() }));
const wxSig = (w) => (w ? JSON.stringify([w.us, !!w.failed, w.by, (w.alerts || []).map((a) => a.event)]) : '');
async function wxRefresh() {
  if (wxBusy) return; const s = SITES[siteSent];
  const at = lastGeo ? { lat: lastGeo.lat, lon: lastGeo.lon, key: 'here', by: 'gps' } : s ? { lat: (s.south + s.north) / 2, lon: (s.west + s.east) / 2, key: siteSent, by: 'place' } : null;
  if (!at) return; wxBusy = true;
  try { const w = await weatherFor(at.lat, at.lon, at.key, at.by), was = wxSig(wx); wx = w; /* (shown again only when the alerts change) */
    if (worker && running && wxSig(w) !== was) worker.postMessage({ weather: { ...weatherBanner(w), short: weatherShort(w) } }); }
  finally { wxBusy = false; } }

// the barometer, read in the iPhone app only (src/barometer.js); on the site these do nothing
import { inApp, appLabel, appNative, baroStart, baroStop, baroLine, dev, devStart, devStop, devLines } from './barometer.js';
// (0.7.5) opened from the Home Screen (the manifest asks for the whole screen) or in Safari, whose bars take some of it
// (Brian's 0.6.5 report: 852x329, so each eye was 985 pixels tall, not 1186). In Safari on an iPhone, a tip says how.
const HOME = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
const barsTook = () => { const sw = Math.min(screen.width, screen.height), sh = Math.max(screen.width, screen.height); return Math.max(0, (innerWidth > innerHeight ? sw : sh) - innerHeight); };
if (!inApp && !HOME && /iPhone|iPad|iPod/.test(navigator.userAgent) && $('homeTip')) $('homeTip').hidden = false;
import { saveScan, scansHere, listScans, readScan, setNote, removeScan, shareScan, addMeasure } from './scans.js';
import { ar, arAvailable, arStart, arStop, arPinch, arScanStart, arScanRead, arScanStop, arLines, arDepth } from './arkit.js';
import { inApp as inAppUI } from './barometer.js'; /* (the start page's words differ in the app: its own Settings entry) */
import { declination } from './wmm.js';
import { LAYERS as layerDefs } from './layers.js';
import { supported as offlineOk, offlineLine } from './packs.js';
layerLines();
import { quakesFor, quakesLine } from './quakes.js';
import { peaksFor } from './peaks.js'; let peakInfo = null;
import { cityUI } from './city-ui.js';
// (0.8.3) offline map packs: the tile thread reads tiles saved in Settings > Offline itself and announces each tile from a saved
// pack or from the network, counted here for the report's Offline line. The service worker (sw.js) also keeps the page itself
// for opening with no signal: not in the iPhone app (it carries its own copy of the page), and not with ?nosw=1 (the checks).
const swCount = { pack: 0, net: 0 }; if (offlineOk()) new BroadcastChannel('geo-tile-count').onmessage = (e) => { if (e.data in swCount) swCount[e.data]++; };
const swNow = () => Promise.resolve(swCount);
if (offlineOk() && !inAppUI && Q.get('nosw') !== '1') { const reg = () => navigator.serviceWorker.register('sw.js?v=' + VERSION).catch(() => {}); if (document.readyState === 'complete') reg(); else addEventListener('load', reg); }
import { passWire, passAtStart, passStop, passLine } from './pass-cam.js'; /* (0.11.11: see-through, the camera in both eyes) */
import { scopeToggle, scopePad, scopeClose, scopeActive, scopeLine, scopeState } from './microscope.js'; /* (0.11.25: the Pi microscope) */
import { streamPut, streamLine, streamOnNote } from './stream.js'; /* (0.7.9: send to a computer, optional) */
streamOnNote((text) => { if (running) $('live').textContent = 'From the computer: ' + text; });
function stop() {
  running = false; xrStop(); if (timer) clearInterval(timer); timer = 0; removeEventListener('deviceorientation', onTurn); testsStop();
  if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video = null; passStop(); scopeClose('stop');
  clearInterval(groundTimer); groundTimer = 0;
  if (arMode) { clearInterval(scanTimer); scanTimer = 0; if (ar.scan.on) arScanStop(); arStop(); }
  if (worker) worker.postMessage({ stop: true }); baroStop(); devStop(); if (gpsWatch != null && navigator.geolocation) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; } /* (the GPS off between runs: battery and heat) */ padStop(); clearInterval(tickIv); clearInterval(quakeIv); voiceStop(); $('stick').hidden = true; keysDown.clear();
  $('panel').hidden = false; $('bar').hidden = true; $('out').hidden = false; $('txt').value = report(); streamPut('run', { on: false, report: $('txt').value }); showScans(); swNow().then(() => { $('txt').value = report(); });
}
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
// (after the review) nothing that looks like a latitude and longitude may leave the page in the report or the bar
const noPos = (t) => String(t).replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '(position left out)');
// (0.8.18) what the view holds, worked out from sizes (a guess, not read from the phone), and the page's own JavaScript
// memory where the browser tells it (desktop Chrome does; Safari does not)
function memLine(m) { if (!m) return 'Memory: not known';
  const js = performance.memory ? '; page scripts ' + Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : '';
  return 'Memory (worked out from sizes): map pictures ' + m.map + ' MB (' + m.patches + (m.patches === 1 ? ' detail patch' : ' detail patches') + '), shapes ' + m.shapes + ' MB, LiDAR scan ' + m.scan + ' MB, eye pictures ' + m.eyes + ' MB; ' + m.pictures + ' pictures and ' + m.geometries + ' shapes held; the most at once ' + Math.round(stats.memTop || 0) + ' MB' + js; }
function report() { return noPos(reportText()); }
// (0.8.7) the graphics chip's share: draws and triangles a picture, its time where measured (?gputime=1); each eye's size only when it was eased (the Lens line has it otherwise)
function chipLine() { const c = stats.chip || [], m = (k) => med(c.map((x) => x[k]).filter((v) => v != null)), L = stats.lens, timed = c.some((x) => x.gpuMs != null), eased = stats.eyes && (stats.eyes.steps || stats.eyes.eased || stats.eyes.scale < 1);
  return 'Graphics chip: ' + (c.length ? m('draws') + ' draws and ' + Math.round(m('tris') / 1000) + ' thousand triangles a picture' + (m('draws') === 0 ? ' (' + (m('n') ? 'counted over ' + m('n') + ' pictures a second' : 'no picture was counted') + ')' : '') : 'no figures') + (timed ? '; ' + m('gpuMs').toFixed(2) + ' ms of chip time a picture (middle value)' : Q.get('gputime') === '1' ? '; chip time not offered by this browser' : '') + (stats.lod && stats.lod.full ? '; ground at the end ' + Math.round(stats.lod.tris / 1000) + ' of ' + Math.round(stats.lod.full / 1000) + ' thousand triangles' + (stats.lod.on ? '' : ' (?lod=0: every point drawn)') : '') + (L && L.ew && eased ? '; each eye ' + L.ew + 'x' + L.eh + ', eased to ' + Math.round(stats.eyes.low * 100) + '% across ' + (stats.eyes.eased ? 'for ' + stats.eyes.eased + ' s of this run ' : 'just now ') + (stats.eyes.from < 1 ? '(kept from the run before, when pictures came late then)' : 'when pictures came late') + (stats.eyes.scale < 1 ? ' (still eased at the end)' : '') : '') + heatCut(); }
// (0.9.6) what was left undrawn while the phone was hot (src/draw-worker.js, heatSet)
function heatCut() { const h = stats.heat && stats.heat.s; if (!h || !(h[1] + h[2] + h[3])) return '';
  return '; less drawn while the phone was hot: ' + [h[1] && 'fair ' + h[1] + ' s (edges not smoothed)', h[2] && 'serious ' + h[2] + ' s (and eyes at 85% across, the table\'s ground at a quarter of its triangles)', h[3] && 'critical ' + h[3] + ' s (and eyes at 70% across)'].filter(Boolean).join(', '); }
// (0.8.11) the report in parts: a short summary first, then the lines grouped under headings, then one line for the log.
// A line for something that was off and did nothing is left out (the layers' are gathered into one "Off:" line).
const missLine = (w) => { const p = w ? [w.sky && w.sky + ' at the sky', w.edge && w.edge + ' past the edge of the map', w.face && w.face + ' with no face to measure'].filter(Boolean) : []; return p.length ? ' (' + p.join(', ') + ')' : ''; };
const layMs = (t) => (t && t.ms ? '; the slowest load took ' + (t.ms / 1000).toFixed(1) + ' s' : '');
const TROUBLE = /\b(serious|critical) \d+ s|Low Power Mode on|last failure|last fallback|last trouble|did not (come|run|answer|load)|failed|no readings \(|not available/;
// (0.10.0) the Earth globe: how often it was opened and picked on; never where (the spots stay on the phone)
function globeLine(g) { if (!g || !g.opened) return null;
  return 'Earth globe: opened ' + g.opened + (g.opened === 1 ? ' time' : ' times') + '; ' + g.picks + ' spots picked (' + g.places + ' opened a GEO-VR place, ' + g.spots + ' built a new one); maps changed ' + g.layers + ' times, ended on ' + (g.layer || '?') + (g.grids ? '' : '; the height, gravity and geoid numbers did not load'); }
// (0.11.10) the Sextant's report line: sights and how far the star fix was from the GPS. Never a position.
function sextantLine(x) { if (!x || !x.opened) return 'not opened (Tools ring: LB, then Sextant; or say "Geo, sextant")';
  const f = x.fix; return 'opened ' + x.opened + ' time' + (x.opened > 1 ? 's' : '') + '; ' + x.sights + ' bod' + (x.sights === 1 ? 'y' : 'ies') + ' sighted (' + x.taken + ' sights' + (x.shaky ? ', ' + x.shaky + ' shaky' : '') + (x.none ? ', ' + x.none + ' with no star near the ring' : '') + ')' + (x.cam ? ', through the camera' : ', drawn stars (practice)') +
    (f ? '; fix ' + (f.twin ? 'not settled (two spots fit)' : f.km == null ? 'made, no GPS to compare' : f.km + ' km (' + Math.round(f.km / 1.852) + ' nm) ' + f.dir + ' of GPS') + ', heights miss by ' + f.rmsMin + "'" : '; no fix'); }
function reportText() {
  const secs = Math.max(1, stats.seconds), L = stats.lens, fps = stats.pictures / secs, late = Math.round((100 * stats.late) / Math.max(1, stats.pictures)), gap = Math.round(stats.worst);
  const hands = useHands();
  const speed = [
    'Device: ' + (xr.on && DEVICE.kind !== 'quest' ? 'a headset' : DEVICE.name),
    'Drawn with: ' + (stats.backend || '?') + (WEBGL ? ' (WebGL asked for)' : ''),
    'Pictures a second: ' + fps.toFixed(1) + '; late (more than 25 ms after the one before): ' + late + '%; worst gap after the first 2 s: ' + gap + ' ms' + (stats.worstWhy ? ' (while ' + stats.worstWhy + ')' : '') + '; a picture takes ' + med(stats.drawMs).toFixed(1) + ' ms to draw (middle value; ' + (stats.drawMs.length ? Math.max(...stats.drawMs) : 0).toFixed(1) + ' in the slowest second)' + (stats.firstMs != null ? '; the first picture came ' + (stats.firstMs / 1000).toFixed(1) + ' s after Start' : ''),
    lastStats && lastStats.xr ? 'Headset (WebXR): each eye ' + lastStats.xr.w + 'x' + lastStats.xr.h + (lastStats.xr.lost ? '; the head was lost for ' + lastStats.xr.lost + ' pictures' : '') + '; controls: ' + SCHEMES[xr.scheme] + (xrHeld ? ' (' + xrHeld + ')' : '') + ', ' + xr.n.picks + ' picks by pointing or A, ' + xr.n.grabs + ' grabs, ' + xr.n.snaps + ' step turns, changed ' + xr.n.switches + ' times; Comfort ' + (xr.comfort ? 'on' : 'off') : null,
    lagLine(lastStats && lastStats.lag), /* (0.11.12) */
    chipLine(),
    memLine(stats.mem),
    'Worst gaps: ' + (stats.gaps && stats.gaps.length ? stats.gaps.map((g) => g.ms + ' ms at ' + g.at + ' s, while ' + g.why + (g.page == null ? '' : g.page ? ', the page stopped too (the phone)' : ', the page kept going (the view)') + (g.own != null ? ', of which the view\'s own work ' + g.own + ' ms' + (g.top ? ', most in ' + g.top : '') + (g.own < g.ms / 2 ? ', the rest waiting on the graphics chip or iOS' : '') : '')).join('; ') : 'none over 100 ms'),
  ];
  const view = [
    'Lens: ' + (L && L.fov ? 'fitted to the 2015 Cardboard, picture size ' + L.size + '%; each eye ' + L.ew + 'x' + L.eh + ' pixels' + (Math.round(L.fov.outer + L.fov.inner) === 90 && Math.round(L.fov.up + L.fov.down) === 90 ? '' : ', seeing ' + Math.round(L.fov.outer + L.fov.inner) + ' degrees across and ' + Math.round(L.fov.up + L.fov.down) + ' up and down') : 'not fitted (switched off)'),
    'Head: ' + (arMode ? 'ARKit (the camera and the motion sensors), with position' : AUTO ? 'the checks\' made-up head' : sensor ? 'the motion sensor' : 'dragged on the screen') + '; ' + (!stats.predict ? 'not guessed ahead' : !stats.predict.on ? 'not guessed ahead (switched off)' : !stats.predict.loaded ? 'not guessed ahead (the Rust part did not load)' : 'guessed ' + stats.predict.lead + ' ms ahead by the Rust part in ' + Math.round(100 * stats.predict.share) + '% of pictures' + (stats.turnMax ? ', turning at up to ' + stats.turnMax + ' degrees a second' : '') + (stats.predict.jumps ? '; ' + stats.predict.jumps + ' jumps in its direction (faster than a head turns) not guessed across' : '')),
    'Look: ' + LOOK + (LOOK === 'plain' ? ', no smoothing of edges' : ', edges smoothed'),
    'Screen: ' + innerWidth + 'x' + innerHeight + ' at ' + (devicePixelRatio || 1) + 'x' + (rot ? ', turned ' + rot + ' degrees' : '') + (inApp ? '' : HOME ? '; opened from the Home Screen' : barsTook() > 8 ? '; Safari\'s bars took ' + barsTook() + ' points of the screen\'s height' : ''),
  ];
  const layers = [
    'Place: ' + (stats.site || '?') + '; terrain built in ' + Math.round(stats.buildMs || 0) + ' ms; ended ' + (stats.mode || '?'),
    notesLine(notesRun),
    globeLine(stats.globe),
    stats.moonGlobe && stats.moonGlobe.opened ? 'Moon globe: opened ' + stats.moonGlobe.opened + (stats.moonGlobe.opened === 1 ? ' time' : ' times') + '; maps changed ' + stats.moonGlobe.layers + ' times' : null,
    'Picks: ' + (stats.picks || 0) + ', of which ' + (stats.moves || 0) + ' moved you and ' + (stats.missed || 0) + ' found nothing under the ring' + missLine(stats.missWhy),
    weatherLine(wx),
    'Loading: ' + (stats.loading ? stats.loading.glides + ' new pieces of ground glided in, ' + stats.loading.warmed + ' tiles fetched ahead' + (stats.loading.refills ? ', ' + stats.loading.refills + ' pictures redone to fill in tiles that came late' : '') : 'not counted'),
    'Detail on demand: ' + (stats.detail && stats.detail.built ? stats.detail.built + ' patches built' + (stats.detail.autoBuilt ? ', ' + stats.detail.autoBuilt + ' of them by themselves on arrival' : '') + ' (' + stats.detail.src['3DEP'] + ' from USGS lidar map, ' + stats.detail.src.tiles + ' from standard tiles), the last in ' + (stats.detail.ms / 1000).toFixed(1) + ' s' + (stats.detail.lidarMs ? '; USGS lidar map sharpened one in ' + (stats.detail.lidarMs / 1000).toFixed(1) + ' s' : '') + (stats.detail.why ? '; last fallback: ' + stats.detail.why : '') : 'none built') + (stats.detail && stats.detail.err ? '; last failure: ' + stats.detail.err : ''),
    quakesLine(LAYERS.quakes, quakeLast, stats.quakes && stats.quakes.picked),
    'Geology: ' + (stats.geology && stats.geology.on ? 'on, ' + stats.geology.tiles.got + ' of ' + stats.geology.tiles.asked + ' map tiles drawn; ' + stats.geology.picks + ' rocks named' + layMs(stats.geology.tiles) + (stats.geology.lastErr ? '; last failure: ' + stats.geology.lastErr : '') : 'off'),
    atlasLine(),
    'Photos: ' + (stats.imagery && stats.imagery.on ? 'on, ' + stats.imagery.tiles.got + ' of ' + stats.imagery.tiles.asked + ' photo tiles drawn' + (stats.imagery.tiles.failed ? ' (' + stats.imagery.tiles.failed + ' did not come' + (stats.imagery.tiles.none ? ', ' + stats.imagery.tiles.none + ' of them not offered there: the photo service covers the US' : '') + ')' : '') + layMs(stats.imagery.tiles) : 'off'),
    'Standing view: ' + (stats.standing ? 'compass band and distance rings; ' + (stats.standing.named ? stats.standing.named + ' peak names' : stats.standing.peaks ? stats.standing.peaks + ' high points labelled by height' : 'no peaks labelled (no named peak on the map here, and no hill rising ' + (stats.standing.rise || 120) + ' m above the ground round it)') + (peakInfo ? ' (' + { bundled: 'bundled with the app', osm: 'from OpenStreetMap', saved: 'a saved copy', none: 'no names' }[peakInfo.from] + (peakInfo.err ? ': ' + peakInfo.err : '') + ')' : '') + ', ' + stats.standing.shown + ' in sight at the end' : 'not drawn yet'),
    'Sextant: ' + sextantLine(stats.sextant),
    'What rock: ' + (stats.rockLens && stats.rockLens.shown ? 'opened ' + stats.rockLens.shown + ' time' + (stats.rockLens.shown > 1 ? 's' : '') + (stats.rockLens.on ? ' (on at the end)' : '') + '; ' + stats.rockLens.asked + ' spots asked, ' + stats.rockLens.named + ' rocks named' + (stats.rockLens.fromMemory ? ' (' + stats.rockLens.fromMemory + ' from memory)' : '') + (stats.rockLens.none ? ', ' + stats.rockLens.none + ' with no rock mapped' : '') + (stats.rockLens.failed ? ', ' + stats.rockLens.failed + ' failed (last: ' + stats.rockLens.err + ')' : '') : 'not opened (Tools ring: LB, then What rock; or say "Geo, what rock")'),
    'Under the ground: ' + (stats.under && stats.under.opens ? 'opened ' + stats.under.opens + ' time' + (stats.under.opens > 1 ? 's' : '') + (stats.under.on ? '; open now, ' + (stats.under.sizeM / 1000).toFixed(1) + ' km across, ' + (stats.under.depthM / 1000).toFixed(1) + ' km below sea level, ' + (stats.under.layers ? stats.under.layers + ' rock layers from Macrostrat' + (stats.under.topFromMap ? ' (the top one from its map)' : '') : 'no rock column' + (stats.under.err ? ' (' + stats.under.err + ')' : '')) + ', ' + stats.under.quakesIn + ' quakes inside' + (stats.under.leaned ? ', layers leaned by your measured dip' : '') : '; closed at the end') : 'not opened (Tools ring: LB, then Under the ground; or say "Geo, underground")'),
    'Deep time: ' + (stats.deep && stats.deep.steps ? stats.deep.steps + ' step' + (stats.deep.steps > 1 ? 's' : '') + ' back, furthest ' + stats.deep.furthest + ' million years; the rock record said sea ' + stats.deep.sea + ', land ' + stats.deep.land + ', no rock of that age ' + stats.deep.gap + ', no column ' + stats.deep.none + '; placed on the old globe ' + stats.deep.placed + ' times, coastlines ' + stats.deep.coasts + (stats.deep.errs.length ? '; failed: ' + stats.deep.errs.join(', ') : '') + (stats.deep.on ? '; open at the end (' + stats.deep.ma + ' million years' + (stats.deep.seaDrawn ? ', sea drawn' : '') + ')' : '') : 'not used (Tools ring: LB, then Deep time; or say "Geo, deep time")'), /* (0.11.2: counts only, never the spot) */
    'Jet flight: ' + (stats.flight && stats.flight.starts ? stats.flight.starts + ' flight' + (stats.flight.starts > 1 ? 's' : '') + ', top speed ' + stats.flight.top + ' m/s (' + Math.round(stats.flight.top * 3.6) + ' km/h), ' + stats.flight.km + ' km flown, lifted over the ground ' + stats.flight.lifted + ' m, turned back at the map\'s edge ' + stats.flight.edgeTurns + ' times' + '; ' + (stats.flight.stalls || 0) + ' stalls, ' + (stats.flight.bled || 0) + ' m/s bled in turns; warnings ' + (Object.entries(stats.flight.warned || {}).map(([k, n]) => k + ' ' + n).join(', ') || 'none') + (stats.flight.blocked ? '; ' + stats.flight.blocked + ' other presses ignored while flying' : '') + (stats.flight.on ? '; flying now' : '') : 'not used (Tools ring, Jet flight)'), /* (0.10.11) */
    droneLine(stats.drone), /* (0.11.13) */
    passLine(),
    scopeLine(), /* (0.11.25) */
    'Buildings and city 3D: ' + city.line(stats),
    offlineLine(offlineOk() ? swCount : null),
  ];
  const off = layers.filter((l) => /^[^:]+: off$/.test(l)).map((l) => l.split(':')[0].toLowerCase().replace('3d', '3D'));
  const pad = padSeen ? padSeen.replace(/\(.*?\)/g, '').replace(/\s*Extended Gamepad.*$/i, '').trim().slice(0, 40) : '';
  const controls = [
    'Control with: ' + (hands ? 'hands (the hand finder on)' : 'the controller (the hand finder and hand moves off); ' + (padSeen ? '' : 'no controller seen, ') + 'button card shown ' + padCards + ' times, ' + (padCan == null ? 'no rumble asked for' : padCan ? padRumbles + ' rumbles' + rumbleSplit() : 'this browser cannot rumble the controller') + (feltBy.phone ? ', ' + feltBy.phone + ' picks felt in the phone' : '') + (stats.pulses ? ', ' + stats.pulses + ' picks shown by the ring' : '') + (tools.opened ? '; Tools opened ' + tools.opened + ' times' + (Object.keys(tools.used).length ? ' (' + Object.entries(tools.used).map(([k, n]) => (TOOLS.find((t) => t.id === k) || { name: k }).name + ' ' + n).join(', ') + ')' : '') + (Object.keys(tools.groups).length ? ', groups opened: ' + Object.entries(tools.groups).map(([k, n]) => (TOOL_GROUPS.find((g) => g.id === k) || { name: k }).name + ' ' + n).join(', ') : '') : '') + '; sounds ' + (soundOn() ? sounds.played + ' cues' + (lastStats && lastStats.focusMoves ? ', the focus moved ' + lastStats.focusMoves + ' times' : '') : 'off')),
    ringLine(lastStats && lastStats.rings), /* (0.11.12: Ring run and flight warnings, timed) */
    guideLine,
    tour.line(), /* (GEO-VR 2.0: the phone test tour) */
    heatLine(heatRan, stats.seconds), /* (and the heat test's rung) */
    'Controls: ' + ['rest' + (CTL.rest ? (CTL.restGround ? ' (panels and ground)' : ' (panels)') : ' off'), 'tilt ' + (CTL.tilt ? 'on' : 'off'), 'voice ' + (CTL.voice ? (voiceErr ? 'failed (' + voiceErr + ')' : 'on') + (CTL.wake ? ' (wake word "' + CTL.wake + '", heard ' + wakes + ' times)' : ' (no wake word)') : 'off'), 'controller ' + (CTL.pad ? (padSeen ? 'on (' + pad + ', ' + padPresses + ' presses' + (padPresses ? ': ' + Object.entries(padBtn).map(([k, n]) => k + ' ' + n).join(', ') : '') + ')' : 'on, none seen') : 'off'), MONO ? 'touch ' + (CTL.touch ? 'on' : 'off') : null].filter(Boolean).join(', ') + '; picks by ' + (Object.entries(stats.pickedBy || {}).filter(([, n]) => n).map(([k, n]) => ({ tap: 'touch (the viewer\'s button)', key: 'Space key', pad: 'controller A' }[k] || k) + ' ' + n).join(', ') || 'none yet') + (stats.voiceCmds ? '; ' + stats.voiceCmds + ' spoken commands' + (heard ? ', last heard "' + heard + '"' : '') : '') + (stats.tableView && (stats.tableView.zoom !== 1 || stats.tableView.yaw) ? '; table zoomed ' + stats.tableView.zoom.toFixed(1) + 'x, turned ' + stats.tableView.yaw + ' degrees' : ''),
    hands ? 'Hand moves: ' + (CTL.hand ? 'on; ' + (stats.handMoves ? stats.handMoves.taps + ' pinches picked, ' + stats.handMoves.drags + ' drags (turned ' + stats.handMoves.turned + ' degrees, zoomed ' + stats.handMoves.zoomed.toFixed(1) + 'x), ' + stats.handMoves.palms + ' open-hand backs, ' + stats.handMoves.saves + ' pinches kept through a lost hand' : 'none yet') : 'off (a pinch picks as the fingers close)') : null,
    arMode || (!hands && !handStats.looks) ? null : 'Hand: ' + handStats.delegate + '; ' + (handStats.looks ? 'found in ' + Math.round((100 * handStats.found) / handStats.looks) + '% of ' + handStats.looks + ' looks, ' + med(handStats.ms).toFixed(1) + ' ms a look, ' + (handStats.looks / secs).toFixed(1) + ' looks a second' + (HAND_FULL ? ' (every picture asked for)' : '') + ', ' + handStats.pinches + ' pinches' : 'no looks') + (handStats.rust ? '; steadied by the Rust part' : ''),
  ];
  const sensors = [
    'Compass: ' + (stats.compass && stats.compass.from === 'ARKit' ? 'north from ARKit, set from the compass as tracking began; how far off is not known (indoors it can be well off)' : stats.compass ? 'north lined up (' + compass.n + ' readings, ' + Math.round(stats.compass.acc) + ' degrees off at worst, as the phone says; ' + (magDecl == null ? 'not corrected for magnetic north: no GPS position' : 'magnetic north corrected by ' + Math.round(magDecl) + ' degrees') + ')' : 'not used (' + (compass.n ? 'no readings in the view' : 'the phone gave no compass heading') + ')'),
    'GPS: ' + (stats.gps ? gpsFixes + ' fixes, ' + Math.round(stats.gps.acc) + ' m across' + (stats.gps.alt != null ? '; height ' + Math.round(stats.gps.alt) + ' m, to ' + Math.round(stats.gps.altAcc || 0) + ' m' + (stats.gps.above != null ? ', ' + Math.round(stats.gps.above) + ' m above the ground the map shows' : '') : '; no height') + (stats.gps.where ? (stats.gps.following ? '; following you' : '; at Where you are, not following') : '') : 'no position' + (gpsErr ? ' (' + gpsErr + ')' : '')),
    baroLine(),
    ...devLines(),
    ...arLines(),
    ...(stats.ground ? [groundLine(stats.ground)] : []),
    ...(stats.scanVs && stats.scanVs.mapped ? ['Scan against the map (app): measured; ' + stats.scanVs.rocks + ' rock? and ' + stats.scanVs.plants + ' plant? marked (guesses from shape and colour); colours ended ' + (stats.scanVs.colours === 'map' ? 'against the map' : 'from the camera')] : []),
    ...(stats.cmp && stats.cmp.summary ? ['Scan and compare (app): ' + compareWords(stats.cmp.summary) + (stats.cmp.shown ? '; the card shown ' + stats.cmp.shown + ' times' : '') + '; colours ended ' + ({ cam: 'from the camera', map: 'against the map', change: 'as what changed' }[(stats.scanVs || {}).colours] || 'from the camera')] : []), /* (0.10.6: counts only, never where, C3) */
    streamLine(),
  ];
  const parts = [['SPEED', speed], ['VIEW', view], ['PLACE AND MAP LAYERS', layers.filter((l) => !/^[^:]+: off$/.test(l)).concat(off.length ? ['Off: ' + off.join(', ')] : [])], ['CONTROLS', controls], ['SENSORS', sensors]]
    .map(([h, ls]) => [h, ls.filter((l) => l != null && l !== '')]).filter(([, ls]) => ls.length);
  const all = parts.flatMap(([, ls]) => ls);
  // what to look at: any line with a failure or a fallback in it, by its label and the part that says so
  const look = all.filter((l) => TROUBLE.test(l)).map((l) => { const i = l.indexOf(': '), part = l.slice(i + 2).split('; ').find((c) => TROUBLE.test(c)) || ''; return l.slice(0, i).toLowerCase() + ': ' + part.replace(/^last fallback: /, 'fell back, ').replace(/^last failure: /, 'failed, ').replace(/^last trouble: /, ''); });
  const smooth = late <= 2 && gap < 100 ? 'smooth' : late <= 5 && gap < 250 ? 'mostly smooth' : 'not smooth';
  const bad = (name) => look.some((x) => x.startsWith(name));
  const worked = [
    padSeen && padPresses && !hands && 'controller', hands && handStats.found && 'hands', stats.voiceCmds && 'voice', arMode && ar.poses && 'ARKit',
    stats.compass && 'compass', stats.gps && 'GPS', wx && !wx.failed && !bad('weather') && 'weather',
    stats.detail && stats.detail.built && !bad('detail') && 'detail', LAYERS.quakes && quakeLast && !quakeLast.failed && 'quakes',
    stats.geology && stats.geology.on && stats.geology.tiles.got && !bad('geology') && 'geology', stats.imagery && stats.imagery.on && stats.imagery.tiles.got && !bad('photos') && 'photos',
  ].filter(Boolean);
  const short = 'In short: ' + smooth + ' (' + fps.toFixed(1) + ' pictures a second, ' + late + '% late, worst gap ' + gap + ' ms)' + (worked.length ? '. Worked: ' + worked.join(', ') : '') + (ringShort(lastStats && lastStats.rings) ? '. ' + ringShort(lastStats.rings) : '') + '. ' + (look.length ? 'To look at: ' + look.join('; ') + '.' : 'Nothing failed.');
  // one line a script can read (scripts/report-row.cjs turns it into a REPORTS.md row); no position, as in every line
  const log = { v: VERSION, ran: inApp ? 'app' : HOME ? 'home screen' : 'safari', s: secs, gpu: stats.backend || '?', fps: +fps.toFixed(1), late, gap, drawMs: +med(stats.drawMs).toFixed(1),
    firstMs: stats.firstMs != null ? Math.round(stats.firstMs) : null, place: stats.site || '?', ended: stats.mode || '?', picks: stats.picks || 0, moved: stats.moves || 0, lens: !!(L && L.fov), look: LOOK, with: hands ? 'hands' : 'controller',
    hand: handStats.looks ? { found: Math.round((100 * handStats.found) / handStats.looks), pinches: handStats.pinches } : null, detail: (stats.detail && stats.detail.built) || 0, worked, trouble: look.length,
    pressMs: lastStats && lastStats.lag && lastStats.lag.press.n ? lastStats.lag.press.mid : null, headMs: lastStats && lastStats.lag && lastStats.lag.head.n ? lastStats.lag.head.mid : null, ringMs: lastStats && lastStats.rings && lastStats.rings.now && lastStats.rings.now.timed ? lastStats.rings.now.mid : null };
  return ['GEO-VR ' + VERSION + appLabel + ', ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ', ' + secs + ' s', short]
    .concat(...parts.map(([h, ls]) => ['', h, ...ls]), '', 'For the log: ' + JSON.stringify(log)).join('\n');
}
addEventListener('resize', () => worker && running && worker.postMessage({ size: fit() })); /* (once, at load: not one more each Start) */
$('go').onclick = () => start();
$('stop').onclick = stop;
// (0.8.11) Share: the phone's share sheet (Messages, Mail, the Claude app), where the browser has one
if (navigator.share && $('share')) { $('share').hidden = false; $('share').onclick = () => navigator.share({ title: 'GEO-VR run report', text: $('txt').value }).catch(() => {}); }
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('txt').value); $('copy').textContent = 'Copied'; } catch (e) { $('txt').select(); document.execCommand('copy'); $('copy').textContent = 'Copied'; } setTimeout(() => { $('copy').textContent = 'Copy report'; }, 1500); };
if (AUTO) { const iv = setInterval(() => { if (Object.keys(SITES).length) { clearInterval(iv); start(); } }, 50); }
// for the checks: the page's state
window.geoVR = { version: VERSION, guide: () => guideLine, guideAt: () => guideAt, hand: (m) => handW && handW.postMessage(m), handSent: () => handSent, handSeenAgo: () => performance.now() - handSeenAt, setLook, ar, stats, handStats, report, stop, tap: () => worker && worker.postMessage({ tap: true }), last: () => lastStats, look: (y, p, r) => { fixedLook = y == null ? null : [y, p, r || 0]; }, send: (m) => worker && worker.postMessage(m), voiceCommand, voiceHeard, wakeIn, CTL, noPos, LAYERS, quakes: () => quakeLast, fix: () => lastGeo, offline: () => swNow().then(() => swCount),
  findMe: () => new Promise((ok) => { if (lastGeo) return ok(lastGeo); if (!navigator.geolocation) return ok(null); navigator.geolocation.getCurrentPosition((p) => { gotGeo(p); ok(lastGeo); }, () => ok(null), { enableHighAccuracy: true, timeout: 20000 }); }) };

