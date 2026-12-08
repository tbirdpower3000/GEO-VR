// (0.11.11) See-through, the page's side: the phone's back camera, handed to the view a picture at a time
// (src/view/pass-through.js draws it in both eyes). Tools, See-through steps Room, Walk, Off; the view says which, and this
// opens or closes the camera. The step is kept on the phone (geoPass), so the next Start opens with it; ?pass=room, walk
// or off sets it for one run (for the checks).
// - The camera already open for the hand finder is shared; otherwise this opens one of its own (the back camera).
// - At most 30 pictures a second, each made 960 across (the view draws it at the camera's own size, about 68 degrees
//   across: more pixels would only cost the graphics chip), one at a time: a picture still being made is not doubled up.
// - In the iPhone app with ARKit on, ARKit has the camera, and the page cannot open it as well (Brian's 0.11.12 run: "not
//   opened: ARKit has the camera"). Since 0.11.18 See-through takes ARKit's own picture instead: one at a time from the
//   app (app 8's ARTracking.photo, 640 across, at most 15 a second: each is made on ARKit's own thread, so more could
//   hold up the head's readings), or, where the app sends them itself (app 9's ARTracking.camera, made off ARKit's
//   thread), 960 across, up to 30 a second. If neither
//   works, a card says so plainly and how to get the camera (untick Use ARKit).
import { ar, arPhoto, arDepth, arCamera } from './arkit.js';
let own = null, lens = '', gen = 0, state = 'off', last = null, sent = 0, refused = '';
const LONG = 960, GAP_MS = 1000 / 30 - 4;
// the worker's word on the step, and its counts for the report
export function passWire(w, ctx) {
  w.addEventListener('message', (e) => { const m = e.data; if (!m) return; if (m.passOn) passWant(m.passOn, w, ctx); if (m.stats && m.stats.pass) last = m.stats.pass; }); }
// at Start: the step kept from the last run, or the one in the address
export function passAtStart(w, q) { const want = ['room', 'walk', 'off'].includes(q) ? q : (() => { try { return localStorage.getItem('geoPass'); } catch (e) { return null; } })();
  refused = ''; sent = 0; if (want === 'room' || want === 'walk') w.postMessage({ cmd: 'pass', arg: want, by: 'start' }); }
async function passWant(next, w, ctx) { state = next; try { localStorage.setItem('geoPass', next); } catch (e) {}
  const my = ++gen; if (next === 'off') { closeOwn(); return; }
  if (ctx.arMode()) { arFeed(w, my); return; }
  let v = ctx.video();
  if (!v) { try { if (!own) own = await openOwn(); } catch (e) { if (my !== gen) return; refused = (e && e.name) || 'no camera';
      w.postMessage({ passRefused: e && e.name === 'NotAllowedError' ? 'The camera was not allowed. In Safari: aA, Website Settings, Camera, Allow. Then See-through again.' : 'The camera could not be opened (' + ((e && e.message) || e) + ').' }); return; }
    if (my !== gen) return; v = own.video; lens = own.how; }
  else lens = 'the hand finder\'s camera';
  w.postMessage({ passAcross: own && v === own.video ? own.across : null }); feed(v, w, my); }
// (0.11.12, Brian 8 Dec: "the see through mode suck") the main back camera sees only about 68 degrees across, a small
// window in a Cardboard eye of 90 or more. The ultra-wide back camera (about 104 degrees across at 16:9, a figure not
// measured) fills it at true size: it is used where the phone lists one, else the camera is zoomed out as far as it goes
// (where Safari offers zoom below 1). ?passcam=wide keeps the main camera, to compare.
const WIDE = 68, ULTRA = 104;
const gum = (v) => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...v }, audio: false });
async function openOwn() { if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('this browser has no camera access');
  let s = await gum({ facingMode: 'environment' }), across = WIDE, how = 'main camera';
  if (new URLSearchParams(location.search).get('passcam') !== 'wide') try {
    const t = s.getVideoTracks()[0], devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const uw = devs.find((d) => /ultra/i.test(d.label) && !/front/i.test(d.label)); /* (the labels come only once the camera is allowed, as it now is) */
    if (uw) { if ((t.getSettings() || {}).deviceId !== uw.deviceId) { const s2 = await gum({ deviceId: { exact: uw.deviceId } }).catch(() => null); if (s2) { s.getTracks().forEach((x) => x.stop()); s = s2; } }
      if ((s.getVideoTracks()[0].getSettings() || {}).deviceId === uw.deviceId) { across = ULTRA; how = 'ultra-wide camera'; } }
    if (how === 'main camera') { const c = t.getCapabilities ? t.getCapabilities() : null; if (c && c.zoom && c.zoom.min < 1) { await t.applyConstraints({ advanced: [{ zoom: c.zoom.min }] });
      across = Math.round((2 * Math.atan(Math.tan((WIDE * Math.PI) / 360) / c.zoom.min) * 180) / Math.PI); how = 'zoomed out to ' + c.zoom.min + 'x'; } }
  } catch (e) {}
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = s; await v.play(); return { video: v, stream: s, across, how }; }
// (0.11.18) ARKit's camera: its pictures sent by the app (app 9), else asked for one at a time (app 8)
const AR_LONG = 640, AR_GAP_MS = 1000 / 15, ARKIT_NO = 'See-through could not get ARKit\'s camera picture from this app build. To see through now, untick Use ARKit on the start page and Start again.';
async function arFeed(w, my) { lens = 'ARKit\'s camera'; let across = WIDE;
  try { const d = await arDepth(), W = parseInt(ar.video, 10); if (d && d.fx && W) across = Math.round((2 * Math.atan(W / 2 / d.fx) * 180) / Math.PI); } catch (e) {} /* (its lens figures come with the LiDAR's distances; else the main camera's 68) */
  if (my !== gen) return;
  const give = (jpeg) => fetch('data:image/jpeg;base64,' + jpeg).then((r) => r.blob()).then((b) => createImageBitmap(b))
    .then((b) => { if (my !== gen) { b.close(); return; } sent++; w.postMessage({ passFrame: b }, [b]); });
  try { let busy = false, lensSet = false;
    await arCamera(true, { width: 960, fps: 30 }, (d) => { if (my !== gen) return;
      if (!lensSet && d.fx && d.w0) { lensSet = true; w.postMessage({ passAcross: Math.round((2 * Math.atan(d.w0 / 2 / d.fx) * 180) / Math.PI) }); } /* (the lens of this very picture) */
      if (busy) return; busy = true; give(d.jpeg).catch(() => {}).finally(() => { busy = false; }); });
    if (my !== gen) { arCamera(false); return; } lens = 'ARKit\'s camera, sent by the app'; if (!lensSet) w.postMessage({ passAcross: across }); return; } catch (e) {}
  w.postMessage({ passAcross: across }); lens = 'ARKit\'s camera, a picture at a time';
  let at = 0, fails = 0;
  while (my === gen) { const wait = AR_GAP_MS - (performance.now() - at); if (wait > 1) await new Promise((r) => setTimeout(r, wait)); if (my !== gen) return; at = performance.now();
    try { const p = await arPhoto(AR_LONG); if (my !== gen) return; await give(p.jpeg); fails = 0; }
    catch (e) { if (my !== gen) return; if (++fails >= (sent ? 30 : 3)) { refused = 'ARKit\'s camera picture did not come (' + ((e && e.message) || e) + ')'; w.postMessage({ passRefused: ARKIT_NO }); return; } } } }
function closeOwn() { arCamera(false); if (own) { own.stream.getTracks().forEach((t) => t.stop()); own = null; } }
// each new camera picture, made smaller and handed over (not copied) to the view
function feed(v, w, my) { let busy = false, at = 0;
  const next = () => { if (my !== gen) return; if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(onPic); else setTimeout(onPic, 33); };
  const onPic = () => { if (my !== gen) return; const now = performance.now();
    if (!busy && now - at >= GAP_MS && v.videoWidth) { busy = true; at = now; const k = LONG / Math.max(v.videoWidth, v.videoHeight);
      createImageBitmap(v, { resizeWidth: Math.round(v.videoWidth * k), resizeHeight: Math.round(v.videoHeight * k), resizeQuality: 'low' })
        .then((b) => { if (my !== gen) { b.close(); return; } sent++; w.postMessage({ passFrame: b }, [b]); }).catch(() => {}).finally(() => { busy = false; }); }
    next(); };
  next(); }
// Stop: the camera closed (the step is kept for the next Start)
export function passStop() { gen++; closeOwn(); }
// the report's line
export function passLine() { const p = last; if (!p || (!p.steps && p.on === 'off')) return 'See-through (camera): not used' + (refused ? ' (' + refused + ')' : '');
  return 'See-through (camera): ended ' + p.on + '; ' + sent + ' camera pictures sent, ' + p.shown + ' drawn' + (p.w ? ' at ' + p.w + ' x ' + p.h : '') + ', ' + p.across + ' degrees across (' + (lens || 'no camera') + '); stepped ' + p.steps + ' times' + (refused ? '; not opened: ' + refused : ''); }
export const passState = () => state;
