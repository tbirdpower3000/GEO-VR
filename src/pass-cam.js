// (0.11.11) See-through, the page's side: the phone's back camera, handed to the view a picture at a time
// (src/view/pass-through.js draws it in both eyes). Tools, See-through steps Room, Walk, Off; the view says which, and this
// opens or closes the camera. The step is kept on the phone (geoPass), so the next Start opens with it; ?pass=room, walk
// or off sets it for one run (for the checks).
// - The camera already open for the hand finder is shared; otherwise this opens one of its own (the back camera).
// - At most 30 pictures a second, each made 960 across (the view draws it at the camera's own size, about 68 degrees
//   across: more pixels would only cost the graphics chip), one at a time: a picture still being made is not doubled up.
// - In the iPhone app with ARKit on, ARKit has the camera, and the page cannot open it as well: See-through says so and
//   stays off. (Passing ARKit's own pictures over needs the app's native part changed: a later app build.)
let own = null, gen = 0, state = 'off', last = null, sent = 0, refused = '';
const LONG = 960, GAP_MS = 1000 / 30 - 4;
// the worker's word on the step, and its counts for the report
export function passWire(w, ctx) {
  w.addEventListener('message', (e) => { const m = e.data; if (!m) return; if (m.passOn) passWant(m.passOn, w, ctx); if (m.stats && m.stats.pass) last = m.stats.pass; }); }
// at Start: the step kept from the last run, or the one in the address
export function passAtStart(w, q) { const want = ['room', 'walk', 'off'].includes(q) ? q : (() => { try { return localStorage.getItem('geoPass'); } catch (e) { return null; } })();
  refused = ''; sent = 0; if (want === 'room' || want === 'walk') w.postMessage({ cmd: 'pass', arg: want, by: 'start' }); }
async function passWant(next, w, ctx) { state = next; try { localStorage.setItem('geoPass', next); } catch (e) {}
  const my = ++gen; if (next === 'off') { closeOwn(); return; }
  if (ctx.arMode()) { refused = 'ARKit has the camera'; w.postMessage({ passRefused: 'In the iPhone app, ARKit has the camera. To see through, untick Use ARKit on the start page and Start again.' }); return; }
  let v = ctx.video();
  if (!v) { try { if (!own) own = await openOwn(); } catch (e) { if (my !== gen) return; refused = (e && e.name) || 'no camera';
      w.postMessage({ passRefused: e && e.name === 'NotAllowedError' ? 'The camera was not allowed. In Safari: aA, Website Settings, Camera, Allow. Then See-through again.' : 'The camera could not be opened (' + ((e && e.message) || e) + ').' }); return; }
    if (my !== gen) return; v = own.video; }
  feed(v, w, my); }
async function openOwn() { if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('this browser has no camera access');
  const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = s; await v.play(); return { video: v, stream: s }; }
function closeOwn() { if (own) { own.stream.getTracks().forEach((t) => t.stop()); own = null; } }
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
  return 'See-through (camera): ended ' + p.on + '; ' + sent + ' camera pictures sent, ' + p.shown + ' drawn' + (p.w ? ' at ' + p.w + ' x ' + p.h : '') + ', ' + p.across + ' degrees across; stepped ' + p.steps + ' times' + (refused ? '; not opened: ' + refused : ''); }
export const passState = () => state;
