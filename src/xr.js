// GEO-VR in a standalone headset (Meta Quest and others with WebXR), the page's side (Brian, 24 Dec 2026: "can we make a
// version I could try in a meta quest"). On a headset's browser the Start button opens a WebXR session: the headset gives
// the head's place and turn and each eye's own picture shape, so the Cardboard lenses and the motion sensor are not used.
// - WebXR sessions belong to the page's own thread, so there the view (src/draw-worker.js) runs on the page, not in a
//   worker: viewOnPage() gives it the same two-way messages a worker has. Everywhere else nothing changes.
// - it is drawn with WebGL 2: three.js r178 cannot draw a headset session with WebGPU
// - the two Touch controllers are read as one standard controller (xrPad), and src/padmap.js names their buttons
// Used by itself on Meta's browser; ?xr=1 asks for it on any other browser with WebXR, ?xr=0 switches it off.
// (0.11.33, Brian 24 Dec: "look up the meta quest controls and actually make it good for the meta quest") Meta's own
// layout: point with the controller or hand, the trigger picks, the grip grabs, the left stick moves, the right stick
// turns, B goes back, the menu button opens the app's menu. An Xbox controller keeps its own map and the ring you aim
// with your head. What is shared between the page and the view (on a headset they are one thread, so one object):
//   hand: which hand points; scheme: 'touch', 'hands' or 'pad' (src/device.js); mode, fly: what the view is doing now;
//   turn: a turn of your body still to be made; wheel: what is pointed at on the Tools wheel; pinch: a hand's pinch, held
export const xr = { on: false, session: null, hand: 'right', scheme: 'touch', mode: 'table', fly: '', turn: 0, wheel: null, pinch: {}, comfort: true, slow: false, held: '', n: { grabs: 0, snaps: 0, picks: 0, swaps: 0, switches: 0 } };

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
  const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['hand-tracking'] }); xr.session = s; stickD = -1; trig = {}; snapReady = true;
  Object.assign(xr, { hand: 'right', fly: '', turn: 0, wheel: null, pinch: {}, held: '', n: { grabs: 0, snaps: 0, picks: 0, swaps: 0, switches: 0 } });
  s.addEventListener('end', () => { if (xr.session === s) { xr.session = null; ended(); } });
  // hands (and any simple controller): the headset's own pinch. It picks as the fingers open, unless the hand moved: that
  // was a grab (src/view/xr-hands.js marks it)
  s.addEventListener('selectstart', (e) => { const f = e.inputSource; if (!touch(f)) xr.pinch[f.handedness] = { moved: false }; });
  s.addEventListener('select', (e) => { const f = e.inputSource, p = xr.pinch[f.handedness]; if (touch(f) || (p && p.moved)) return; usedAt = performance.now(); if (xr.scheme === 'hands') tap(f.handedness); });
  s.addEventListener('selectend', (e) => { delete xr.pinch[e.inputSource.handedness]; });
  // 72 pictures a second: Meta's own pace for most of its headsets, asked for so a Quest 2 (90) has the same time for each
  try { if (s.supportedFrameRates && [...s.supportedFrameRates].includes(72) && s.frameRate !== 72) s.updateTargetFrameRate(72).catch(() => {}); } catch (e) {}
  return s; }
export function xrStop() { const s = xr.session; xr.session = null; if (s) s.end().catch(() => {}); }

// a frame's callback: while a headset session shows, the window's own frames may stop, so the session's are used
export const xrFrame = (f) => (xr.session ? xr.session.requestAnimationFrame((t) => f(t)) : requestAnimationFrame(f));

// What is in your hands now. Touch controllers seen: 'touch'. Only hands seen: 'hands'. An Xbox controller (or any game
// controller) that is pressed takes over until a Touch button is pressed, or a pinch is made after 5 s without it (the
// headset may see the hands that hold it).
let usedAt = 0, padAt = -1e9;
export const xrSources = () => (xr.session ? [...xr.session.inputSources].filter((f) => f.handedness !== 'none') : []);
export function xrScheme(pad) { const now = performance.now(), T = xrSources(), t = T.filter(touch);
  if (pad && (pad.buttons.some((b) => b.pressed) || pad.axes.some((v) => Math.abs(v) > 0.6))) { padAt = now; return 'pad'; }
  if (xr.scheme === 'pad' && !t.some((f) => f.gamepad.buttons.some((b) => b.pressed)) && !(usedAt > padAt + 5000)) return 'pad';
  return t.length ? 'touch' : T.length ? 'hands' : xr.scheme; }

// The two Touch controllers as one standard gamepad (the numbers of src/padmap.js). WebXR's own order for each hand (its
// "xr-standard" mapping, and Meta's list of its controllers): 0 trigger, 1 grip, 3 stick press, 4 the lower button (A or
// X), 5 the upper (B or Y), 7 the left one's menu button; axes 2, 3 the stick.
//   A pick, B back, X or menu Tools, Y Where I am, left stick press the button card, right stick press build detail
//   the triggers pick where that hand points (xrTrigger), the grips grab the table (src/view/xr-hands.js)
//   flying: the triggers are the throttle, the right stick press changes the view (balloon: skips the climb), and with a
//   drone the right grip watches it
//   the microscope: as an Xbox controller: X its light, triggers zoom, the right grip held makes the right stick the D-pad
const touch = (src) => src && src.gamepad && src.gamepad.mapping === 'xr-standard' && src.gamepad.axes.length >= 4 && src.gamepad.buttons.length >= 6;
let stickD = -1, trig = {}, snapReady = true;
export function xrPad(scope = false) { if (!xr.session) return null; const by = {};
  for (const src of xr.session.inputSources) if (touch(src)) by[src.handedness] = src.gamepad;
  return by.left || by.right ? touchPad(by.left, by.right, { fly: xr.fly, scope }) : null; }
export function touchPad(L, R, { fly = '', scope = false } = {}) {
  const off = { pressed: false, value: 0 }, b = (g, i) => (g && g.buttons[i]) || off, a = (g, i) => (g && g.axes[i]) || 0, on = { pressed: true, value: 1 };
  const buttons = Array(17).fill(off); let rx = a(R, 2), ry = a(R, 3);
  buttons[0] = b(R, 4); buttons[1] = b(R, 5); buttons[3] = b(L, 5); buttons[4] = b(L, 7).pressed ? b(L, 7) : b(L, scope ? 1 : 4); buttons[8] = b(L, 3);
  if (fly || scope) { buttons[6] = b(L, 0); buttons[7] = b(R, 0); }
  if (scope) { buttons[2] = b(L, 4); buttons[11] = b(R, 3); } else buttons[fly && fly !== 'hab' ? 12 : 2] = b(R, 3);
  if (fly === 'drone') buttons[13] = b(R, 1);
  if (scope && b(R, 1).pressed) { const big = Math.max(Math.abs(rx), Math.abs(ry));
    if (big < 0.4) stickD = -1; else if (big > 0.7 && stickD < 0) stickD = Math.abs(rx) > Math.abs(ry) ? (rx < 0 ? 14 : 15) : ry < 0 ? 12 : 13; /* (one push, one press: it lets go near the middle) */
    if (stickD > 0) buttons[stickD] = on; rx = ry = 0; }
  else if (stickD > 0) { if (Math.hypot(rx, ry) < 0.4) stickD = -1; else rx = ry = 0; } /* (the grip let go first: the stick turns nothing until it is back in the middle) */
  return { id: 'Touch controllers', mapping: 'standard', timestamp: 0, axes: [a(L, 2), a(L, 3), rx, ry], buttons, turns: !fly && !scope }; }

// a trigger pulled now (past 60%; it must come back under 30% before the next): which hand. Not while the triggers are a
// throttle or a zoom, and one still held from a flight does nothing until it is let go.
export function xrTrigger(scope) { let hit = null;
  for (const f of xrSources()) { if (!touch(f)) continue; const h = f.handedness, v = f.gamepad.buttons[0].value;
    if (!trig[h] && v > 0.6) { trig[h] = true; if (!xr.fly && !scope) hit = h; } else if (trig[h] && v < 0.3) trig[h] = false; }
  return hit; }

// the right stick, standing: Meta's comfortable turn, 45 degrees at a push. With Comfort off it turns smoothly. Returns
// what it means on the table or the globe: a turn and a zoom (one at a time, whichever way it is pushed further).
export function xrTurn(rx, ry, dt) { const big = Math.abs(rx) >= Math.abs(ry);
  if (xr.mode === 'stand') { if (!xr.comfort) { if (rx && big) xr.turn -= rx * 1.6 * dt; return null; }
    if (Math.abs(rx) < 0.3) snapReady = true; else if (snapReady && big && Math.abs(rx) > 0.6) { snapReady = false; xr.turn -= Math.sign(rx) * Math.PI / 4; xr.n.snaps++; return 'snap'; } return null; }
  return big ? (rx ? { turn: -rx * dt } : null) : { zoom: Math.pow(2, -ry * 1.2 * dt) }; }

// felt in the controller that points (or the other, alone): strength and milliseconds
export function xrRumble(k, ms) { if (!xr.session || xr.scheme === 'pad') return false; let g = null;
  for (const src of xr.session.inputSources) if (touch(src) && (!g || src.handedness === xr.hand)) g = src.gamepad;
  const h = g && g.hapticActuators && g.hapticActuators[0]; if (!h || !h.pulse) return false;
  try { const r = h.pulse(Math.min(1, k), ms); if (r && r.catch) r.catch(() => {}); } catch (e) { return false; } return true; }

// the start page's words, for a headset instead of a phone in a viewer
export function xrWords(device) { const $ = (id) => document.getElementById(id), go = $('go');
  for (const e of document.querySelectorAll('#ctlBox .tiles, #ctlBox .tiles + .note')) e.hidden = true; $('xrBox').hidden = false; $('xrFound').textContent = device; /* (Settings: a headset's own controls, in place of the phone's choice) */
  go.dataset.label = 'Enter VR'; go.disabled = true; go.querySelector('span').textContent = 'Getting the view ready';
  $('lensChip').textContent = 'Headset view'; $('homeTip').hidden = true; try { localStorage.setItem('geoIntro', '1'); } catch (e) {}
  if (!$('intro').hidden) $('introSkip').click(); /* (the introduction is about a phone and its viewer) */ }
export function xrReady() { const go = document.getElementById('go'); go.disabled = false; go.querySelector('span').textContent = go.dataset.label; }
