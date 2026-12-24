// GEO-VR in a standalone headset (Meta Quest and others with WebXR), the page's side (Brian, 24 Dec 2026: "can we make a
// version I could try in a meta quest"). On a headset's browser the Start button opens a WebXR session: the headset gives
// the head's place and turn and each eye's own picture shape, so the Cardboard lenses and the motion sensor are not used.
// - WebXR sessions belong to the page's own thread, so there the view (src/draw-worker.js) runs on the page, not in a
//   worker: viewOnPage() gives it the same two-way messages a worker has. Everywhere else nothing changes.
// - it is drawn with WebGL 2: three.js r178 cannot draw a headset session with WebGPU
// - the two Touch controllers are read as one standard controller (xrPad), so src/padmap.js stays the one button map
// Used by itself on Meta's browser; ?xr=1 asks for it on any other browser with WebXR, ?xr=0 switches it off.
export const xr = { on: false, session: null };

export async function xrFind(q) {
  if (q === '0' || !navigator.xr) return false;
  if (q !== '1' && !/OculusBrowser|Quest/i.test(navigator.userAgent)) return false; /* (an Android phone's Chrome says yes to immersive-vr too, for its own Cardboard mode: the phone view stays there) */
  try { xr.on = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { xr.on = false; }
  return xr.on; }

// the view on the page's own thread, with a worker's messages. The view and its parts answer with self.postMessage, which
// on a page is the window's: it is pointed at the page's side here. Nothing else on this page uses the window's own.
export function viewOnPage() {
  const w = new EventTarget(), wait = []; let toView = null; w.onmessage = w.onerror = null;
  window.postMessage = (data) => queueMicrotask(() => { const e = new MessageEvent('message', { data }); if (w.onmessage) w.onmessage(e); w.dispatchEvent(e); });
  w.postMessage = (data) => { if (toView) queueMicrotask(() => toView({ data })); else wait.push(data); };
  import('./draw-worker.js').then(() => { toView = window.onmessage; window.onmessage = null; for (const data of wait.splice(0)) toView({ data }); })
    .catch((e) => { if (w.onerror) w.onerror(e); });
  return w; }

// the headset session, asked for inside the press of Start (browsers allow it only then)
export async function xrStart({ ended, tap }) {
  const s = await navigator.xr.requestSession('immersive-vr'); xr.session = s; stickD = -1;
  s.addEventListener('end', () => { if (xr.session === s) { xr.session = null; ended(); } });
  // hands instead of controllers: the headset's own pinch picks what the ring is on
  s.addEventListener('select', (e) => { if (!touch(e.inputSource)) tap(); });
  return s; }
export function xrStop() { const s = xr.session; xr.session = null; if (s) s.end().catch(() => {}); }

// a frame's callback: while a headset session shows, the window's own frames may stop, so the session's are used
export const xrFrame = (f) => (xr.session ? xr.session.requestAnimationFrame((t) => f(t)) : requestAnimationFrame(f));

// The two controllers as one standard gamepad (the numbers of src/padmap.js). WebXR's own order for each hand (its
// "xr-standard" mapping): 0 trigger, 1 grip, 3 stick press, 4 the lower button (A or X), 5 the upper (B or Y); axes 2, 3
// the stick. Left grip: Tools. Left stick press: the button card. Right stick press: D-pad up. Right grip held: the
// right stick is the D-pad. The Meta button leaves, so nothing here is Menu.
const touch = (src) => src && src.gamepad && src.gamepad.mapping === 'xr-standard' && src.gamepad.axes.length >= 4 && src.gamepad.buttons.length >= 6;
let stickD = -1;
export function xrPad() { if (!xr.session) return null; const by = {};
  for (const src of xr.session.inputSources) if (touch(src)) by[src.handedness] = src.gamepad;
  return by.left || by.right ? touchPad(by.left, by.right) : null; }
export function touchPad(L, R) {
  const off = { pressed: false, value: 0 }, b = (g, i) => (g && g.buttons[i]) || off, a = (g, i) => (g && g.axes[i]) || 0, on = { pressed: true, value: 1 };
  const buttons = Array(17).fill(off); let rx = a(R, 2), ry = a(R, 3);
  buttons[0] = b(R, 4); buttons[1] = b(R, 5); buttons[2] = b(L, 4); buttons[3] = b(L, 5); buttons[4] = b(L, 1);
  buttons[6] = b(L, 0); buttons[7] = b(R, 0); buttons[8] = b(L, 3); buttons[12] = b(R, 3);
  if (b(R, 1).pressed) { const big = Math.max(Math.abs(rx), Math.abs(ry));
    if (big < 0.4) stickD = -1; else if (big > 0.7 && stickD < 0) stickD = Math.abs(rx) > Math.abs(ry) ? (rx < 0 ? 14 : 15) : ry < 0 ? 12 : 13; /* (one push, one press: it lets go near the middle) */
    if (stickD > 0) buttons[stickD] = on; rx = ry = 0; }
  else if (stickD > 0) { if (Math.hypot(rx, ry) < 0.4) stickD = -1; else rx = ry = 0; } /* (the grip let go first: the stick turns nothing until it is back in the middle) */
  return { id: 'Touch controllers', mapping: 'standard', timestamp: 0, axes: [a(L, 2), a(L, 3), rx, ry], buttons }; }

// felt in the right controller (or the left, alone): strength and milliseconds
export function xrRumble(k, ms) { if (!xr.session) return false; let g = null;
  for (const src of xr.session.inputSources) if (touch(src) && (!g || src.handedness === 'right')) g = src.gamepad;
  const h = g && g.hapticActuators && g.hapticActuators[0]; if (!h || !h.pulse) return false;
  try { const r = h.pulse(Math.min(1, k), ms); if (r && r.catch) r.catch(() => {}); } catch (e) { return false; } return true; }

// the start page's words, for a headset instead of a phone in a viewer
export function xrWords() { const $ = (id) => document.getElementById(id), go = $('go');
  go.dataset.label = 'Enter VR'; go.disabled = true; go.querySelector('span').textContent = 'Getting the view ready';
  $('lensChip').textContent = 'Headset view'; $('homeTip').hidden = true; try { localStorage.setItem('geoIntro', '1'); } catch (e) {}
  if (!$('intro').hidden) $('introSkip').click(); /* (the introduction is about a phone and its viewer) */ }
export function xrReady() { const go = document.getElementById('go'); go.disabled = false; go.querySelector('span').textContent = go.dataset.label; }
