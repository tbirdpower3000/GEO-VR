// THE FAKE PHONE: lets GEO-VR run on a desktop browser as if it were inside the iPhone app, with no phone.
// (It is a test aid. It shows only the page's side: nothing here was tried on a phone.)
//
// Load it with Playwright: page.addInitScript({ path: 'tests/sim/fake-phone.js' }), after an earlier init script that
// sets window.__simOpts = { ... } (optional; every setting has a default). scripts/sim.cjs does all of this for you:
//   node scripts/sim.cjs                       a window you drive with the keyboard
//   node scripts/sim.cjs --headless --script=walk --heat=ramp --seconds=60
//
// WHAT IT FAKES
//   1. The iPhone app: ARKit head poses about 30 a second (so the page uses ARKit, not the web camera), the LiDAR
//      scan, the phone's heat and battery, the scan files, the barometer (off), and a made-up GPS position at
//      Mount St. Helens (a bundled public demo site; never anywhere else).
//   2. An Xbox controller, driven by the keyboard.
//
// KEYS (click the page first so it has the keyboard)
//   Head (what ARKit would send)   Arrow keys: left/right turn, up/down look up/down
//                                  W A S D: step forward, left, back, right (the way you face)
//   Right stick                    I (up)  J (left)  K (down)  L (right)
//   Left stick (walk)              T (up)  F (left)  G (down)  H (right)
//   Buttons                        Space = A (pick)      B = B (back)      X = X (build detail)    Y = Y (where I am)
//                                  Q = LB (Tools ring)   Enter = Start (the Menu button)         V = View (the card)
//                                  Z = LT (zoom out)     C = RT (zoom in)
//                                  1 2 3 4 = D-pad up, down, left, right
//   There is no key for RB: the owner's RB is broken, and nothing in the page needs it.
//   These keys are kept from the page's own keyboard shortcuts while the fake phone runs, so Space is the
//   controller's A and not a screen tap, and Q is LB and not "turn the table".
//
// SETTINGS (window.__simOpts), all optional
//   script: 'walk' | 'none'   'walk': a slow walk in a circle with the head looking about, no keys needed; it also
//           presses A until you stand at full size and then starts a LiDAR scan, once
//   heat:   'nominal' | 'fair' | 'serious' | 'ramp'   (default 'nominal'); 'ramp' goes nominal, then fair after
//           rampFair seconds (default 3), then serious after rampSerious seconds (default 7)
//   site:   the demo site to open (default 'st-helens'; 'none' leaves the saved choice alone)
//   eye:    the head's height above the ground in metres (default 1.6)
//   scanPiecesPerRead: how many mesh pieces each read sends (default 2); scanTiles: tiles across (default 4)
//   swallowKeys: false lets the page's own keyboard shortcuts through as well
//   pad:    'fake' (default: the keys above are the controller) | 'real': a real controller plugged into the computer is
//           the controller (press a button on it once the page is open, so the browser shows it); the keys still move the head
//
// RECORDING (scripts/sim.cjs --record=name does this for you): __sim.record() starts, __sim.recorded() gives what was done
// since as a tour (tests/sim/tour.cjs): the head's turns and steps, the presses and holds, the sticks, and the waits between.
//
// WHAT IT TELLS YOU (window.__sim)
//   __sim.poses, __sim.pieces (scan mesh pieces sent), __sim.scans (scans started), __sim.heat (now),
//   __sim.pad.presses ({ A: n, ... }), __sim.pose ({ yaw, pitch, x, y, z }), __sim.files (the scan files, also
//   window.__simFiles), __sim.rumbles, __sim.depths, __sim.gum (times the page asked for the web camera: should be 0)
//   __sim.set('A', true) presses a pad button and __sim.set('A', false) lets go (names: A B X Y LB LT RT View Menu
//   Start Up Down Left Right, or a button number; sticks: 'lx' 'ly' 'rx' 'ry' with a number from -1 to 1).
//   __sim.tap('A') presses and lets go after 120 ms. __sim.glide({ yaw, pitch, x, z }, seconds) moves the head there smoothly.
//   Tours (a list of moves played back, with checks): node scripts/sim.cjs --tour=stand-and-walk (see tests/tours/).
(() => {
  if (window.__sim) return;
  const O = Object.assign({ script: 'none', heat: 'nominal', rampFair: 3, rampSerious: 7, site: 'st-helens', eye: 1.6, scanPiecesPerRead: 2, scanTiles: 4, swallowKeys: true, pad: 'fake' }, window.__simOpts || {});
  const RAD = Math.PI / 180;
  const sim = window.__sim = { opts: O, poses: 0, pieces: 0, scans: 0, depths: 0, gum: 0, battery: 0.84, rumbles: [], files: {}, pose: { yaw: 0, pitch: -30, x: 0, y: 0, z: 0 },
    pad: { presses: {}, down: {} }, started: false };
  window.__simFiles = sim.files;
  Object.defineProperty(sim, 'heat', { get: () => heatNow(), enumerable: true }); /* (what the fake phone says its heat is now) */

  // ---- the page thinks it is in the app (native part number 4) ----
  try { if (!/GEO-VR-app\/\d/.test(navigator.userAgent)) Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/4' }); } catch (e) {}
  try { if (O.site && O.site !== 'none') localStorage.setItem('geoSite', O.site); } catch (e) {}
  const md = navigator.mediaDevices;
  if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = (...a) => { sim.gum++; return g(...a); }; }
  // a made-up GPS fix at Mount St. Helens' crater, a public demo site (the real browser's location is never asked)
  const fix = () => ({ coords: { latitude: 46.2, longitude: -122.18, accuracy: 8, altitude: 1900, altitudeAccuracy: 8, heading: null, speed: null }, timestamp: Date.now() });
  try { navigator.geolocation.watchPosition = (ok) => { setTimeout(() => ok(fix()), 50); return 1; }; navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(fix()), 50); navigator.geolocation.clearWatch = () => {}; } catch (e) {}

  // ---- the controller ----
  const NAMES = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, View: 8, Menu: 9, Start: 9, L3: 10, R3: 11, Up: 12, Down: 13, Left: 14, Right: 15, Xbox: 16 };
  const AX = { lx: 0, ly: 1, rx: 2, ry: 3 };
  const pad = { id: 'Xbox Wireless Controller (simulated)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
    vibrationActuator: { playEffect: (t, o) => { sim.rumbles.push([t, o && o.strongMagnitude, o && o.weakMagnitude]); return Promise.resolve('complete'); } } };
  const realPads = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
  if (O.pad !== 'real') navigator.getGamepads = () => { pad.timestamp = performance.now(); return [pad, null, null, null]; };
  sim.padNow = () => { const g = [...navigator.getGamepads()].filter(Boolean)[0]; return g ? { id: g.id, axes: [...g.axes], down: g.buttons.map((b) => !!(b.pressed || b.value > 0.5)) } : null; };
  sim.realPads = () => [...realPads()].filter(Boolean).map((g) => g.id);
  sim.set = (key, value) => {
    if (key in AX) { pad.axes[AX[key]] = +value || 0; return; }
    const i = typeof key === 'number' ? key : NAMES[key]; if (i == null || i === 5) return; /* (RB is never driven) */
    const on = typeof value === 'number' ? value > 0.5 : !!value, nm = Object.keys(NAMES).find((k) => NAMES[k] === i) || String(i), was = !!pad.buttons[i].pressed;
    pad.buttons[i] = { pressed: on, value: on ? 1 : 0, touched: on }; sim.pad.down[nm] = on;
    if (on && !was) sim.pad.presses[nm] = (sim.pad.presses[nm] || 0) + 1;
  };
  sim.tap = (key, ms) => { sim.set(key, true); return new Promise((r) => setTimeout(() => { sim.set(key, false); r(); }, ms || 120)); };

  // ---- the keyboard ----
  const held = new Set();
  const BTN = { Space: 'A', KeyB: 'B', KeyX: 'X', KeyY: 'Y', KeyQ: 'LB', Enter: 'Start', KeyV: 'View', KeyZ: 'LT', KeyC: 'RT', Digit1: 'Up', Digit2: 'Down', Digit3: 'Left', Digit4: 'Right' };
  const STICK = { KeyI: ['ry', -1], KeyK: ['ry', 1], KeyJ: ['rx', -1], KeyL: ['rx', 1], KeyT: ['ly', -1], KeyG: ['ly', 1], KeyF: ['lx', -1], KeyH: ['lx', 1] };
  const HEAD = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
  const mine = (c) => c in BTN || c in STICK || HEAD.has(c);
  const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  const stickNow = () => { for (const a of ['lx', 'ly', 'rx', 'ry']) { let v = 0; for (const c of held) if (STICK[c] && STICK[c][0] === a) v += STICK[c][1]; sim.set(a, Math.max(-1, Math.min(1, v))); } };
  addEventListener('keydown', (e) => { if (typing(e) || !mine(e.code)) return; if (O.swallowKeys) { e.preventDefault(); e.stopImmediatePropagation(); }
    if (e.repeat) return; held.add(e.code); if (e.code in BTN) sim.set(BTN[e.code], true); else if (e.code in STICK) stickNow(); }, true);
  addEventListener('keyup', (e) => { if (!mine(e.code)) return; if (O.swallowKeys) { e.preventDefault(); e.stopImmediatePropagation(); }
    held.delete(e.code); if (e.code in BTN) sim.set(BTN[e.code], false); else if (e.code in STICK) stickNow(); }, true);
  addEventListener('blur', () => { held.clear(); for (const k of Object.keys(BTN).map((c) => BTN[c])) sim.set(k, false); stickNow(); });

  // ---- the head: keys, or the scripted walk ----
  const P = sim.pose; let last = performance.now(), t0 = 0, G = null;
  // __sim.glide({ yaw, pitch, x, y, z }, seconds): move the head there smoothly (any left out stay as they are); the
  // promise ends when it is there. Used by the tours (tests/sim/tour.cjs); the turn takes the short way round.
  sim.glides = 0;
  sim.glide = (to, s) => { const from = { ...P }, t = { ...P, ...to }; t.yaw = from.yaw + ((((t.yaw - from.yaw) % 360) + 540) % 360 - 180);
    t.pitch = Math.max(-80, Math.min(80, t.pitch)); G = { from, to: t, t0: performance.now(), ms: Math.max(1, (s || 0) * 1000) };
    const g = G;
    return new Promise((r) => { const w = () => { if (G === g && performance.now() > g.t0 + g.ms + 2000) { Object.assign(P, g.to); G = null; } /* (no ARKit running to move it: put it there) */
      if (G === g) setTimeout(w, 30); else r({ ...P }); }; w(); }); };
  function moveHead(dt, t) {
    if (O.script === 'walk') { /* a slow walk round a circle about 2 m across, glancing about and down at the ground and up */
      const w = t * 0.35; P.yaw = (w / RAD) % 360; P.pitch = -25 + 18 * Math.sin(t * 0.5); P.x = 1.0 * Math.sin(w); P.z = -1.0 + 1.0 * Math.cos(w); P.y = 0.03 * Math.sin(t * 2.2); return; }
    if (G) { /* (a tour's glide: the head eases from where it was to where the tour sends it, as a calm person turns and walks) */
      const u = Math.min(1, (performance.now() - G.t0) / G.ms), e = u * u * (3 - 2 * u);
      for (const k of ['yaw', 'pitch', 'x', 'y', 'z']) P[k] = G.from[k] + (G.to[k] - G.from[k]) * e;
      if (u >= 1) { G = null; sim.glides++; } return; }
    const k = (c) => (held.has(c) ? 1 : 0);
    P.yaw += (k('ArrowLeft') - k('ArrowRight')) * 60 * dt; P.pitch = Math.max(-80, Math.min(80, P.pitch + (k('ArrowUp') - k('ArrowDown')) * 40 * dt));
    const f = k('KeyW') - k('KeyS'), r = k('KeyD') - k('KeyA'), y = P.yaw * RAD, v = 1.2 * dt;
    P.x += (-Math.sin(y) * f + Math.cos(y) * r) * v; P.z += (-Math.cos(y) * f - Math.sin(y) * r) * v; P.y = 0.01 * Math.sin(t * 2);
  }
  // turn (yaw about up, then pitch about the side) into a quaternion [x, y, z, w], the way part 06 does it
  const quat = (yaw, pitch) => { const a = yaw * RAD / 2, b = pitch * RAD / 2, qy = [0, Math.sin(a), 0, Math.cos(a)], qx = [Math.sin(b), 0, 0, Math.cos(b)];
    return [qy[3] * qx[0] + qy[0] * qx[3] + qy[1] * qx[2] - qy[2] * qx[1], qy[3] * qx[1] - qy[0] * qx[2] + qy[1] * qx[3] + qy[2] * qx[0], qy[3] * qx[2] + qy[0] * qx[1] - qy[1] * qx[0] + qy[2] * qx[3], qy[3] * qx[3] - qy[0] * qx[0] - qy[1] * qx[1] - qy[2] * qx[2]]; };

  // ---- heat and battery ----
  const heatNow = () => { const s = (performance.now() - (t0 || performance.now())) / 1000;
    if (O.heat === 'ramp') return s >= O.rampSerious ? 'serious' : s >= O.rampFair ? 'fair' : 'nominal'; return O.heat; };

  // ---- the LiDAR mesh: a ground patch (6 m across) with a boulder on it, cut into tiles sent a few at a time ----
  const SPAN = 6, N = 16, CX = 0.4, CZ = -2.6, BR = 0.8; /* (the boulder: a rounded hump, 0.8 m wide at its foot, centred 2.6 m ahead) */
  const hump = (x, z) => { const d = Math.hypot(x - CX, z - CZ) / BR; return d < 1 ? 0.7 * Math.sqrt(1 - d * d) * (1 + 0.12 * Math.sin(5 * x) * Math.sin(4 * z)) : 0; };
  function tiles() { const T = O.scanTiles, out = [];
    for (let ti = 0; ti < T; ti++) for (let tj = 0; tj < T; tj++) { const n = (N + 1) * (N + 1), v = new Float32Array(n * 3), c = new Uint8Array(n * 4), idx = []; let k = 0;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++, k++) { const x = -SPAN / 2 + SPAN * (ti + i / N) / T, z = -SPAN + SPAN * (tj + j / N) / T * 1, h = hump(x, z);
        v[k * 3] = x; v[k * 3 + 1] = -O.eye + h; v[k * 3 + 2] = z; const g = h > 0.02 ? 150 : 95; c[k * 4] = g + 40 * (h > 0.02); c[k * 4 + 1] = g; c[k * 4 + 2] = g - 25; c[k * 4 + 3] = 255; }
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, d = a + N + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
      out.push({ id: 'sim' + ti + '_' + tj, n, v, c, i: new Uint32Array(idx) }); }
    return out; }
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  let queue = [], scanning = false;
  function scanRead(o) { const take = queue.splice(0, O.scanPiecesPerRead), pending = queue.length; sim.pieces += take.length;
    if (!take.length) return { pieces: [], removed: [], pending: 0 };
    if (o && o.binary) { let total = 0; for (const t of take) total += t.v.byteLength + t.c.byteLength + t.i.byteLength; const all = new Uint8Array(total), ps = []; let at = 0;
      for (const t of take) { ps.push({ id: t.id, n: t.n, t: t.i.length / 3, at }); all.set(new Uint8Array(t.v.buffer), at); at += t.v.byteLength; all.set(t.c, at); at += t.c.byteLength; all.set(new Uint8Array(t.i.buffer), at); at += t.i.byteLength; }
      return { pieces: ps, blob: 'data:application/octet-stream;base64,' + b64(all), removed: [], pending }; }
    return { pieces: take.map((t) => ({ id: t.id, n: t.n, v: b64(new Uint8Array(t.v.buffer)), c: b64(t.c), i: b64(new Uint8Array(t.i.buffer)) })), removed: [], pending }; }
  // flat ground under the head, seen by the LiDAR's depth picture (the same made-up picture part 06 uses)
  function depth() { sim.depths++; const w = 256, h = 192, fx = 1400, cy = 720, H = O.eye + P.y, pr = P.pitch * RAD, sP = Math.sin(pr), cP = Math.cos(pr), yw = P.yaw * RAD, sY = Math.sin(yw), cY = Math.cos(yw), d = new Float32Array(w * h);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const yn = -((v + 0.5) * 7.5 - cy) / fx, k = cP * yn + sP; d[v * w + u] = k < -0.05 ? H / -k : 0; }
    return { w, h, d: b64(new Uint8Array(d.buffer)), imageW: 1920, imageH: 1440, fx, fy: fx, cx: 960, cy, transform: [cY, 0, -sY, 0, sP * sY, cP, sP * cY, 0, cP * sY, -sP, cP * cY, 0, P.x, P.y, P.z, 1] }; }

  // ---- the app's native part, as the page calls it ----
  const L = {}; let iv = 0;
  window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() { delete L[ev]; } }; },
    nativePromise: async (pl, m, o) => {
      o = o || {};
      if (pl === 'Altimeter') return m === 'start' ? { available: false } : {};
      if (pl === 'DeviceState') { if (m === 'lastClose') return { closed: false };
        sim.battery = Math.max(0.05, 0.84 - ((performance.now() - (t0 || performance.now())) / 1000) * 0.0005);
        return { thermal: heatNow(), battery: sim.battery, charging: 'unplugged', lowPower: false }; }
      if (pl === 'ScanFiles') { const f = sim.files;
        if (m === 'save') { f[o.name] = o.data; return { name: o.name }; }
        if (m === 'list') return { files: Object.keys(f).map((name, i) => ({ name, bytes: f[name].length, time: Date.now() - 1000 * (Object.keys(f).length - i) })) };
        if (m === 'read') { if (!(o.name in f)) throw new Error('no file'); return { data: f[o.name] }; }
        if (m === 'remove') { delete f[o.name]; return {}; } return {}; }
      if (m === 'available') return { supported: true, lidar: true, depth: true, bytes: 'data:,GEOSCAN1' };
      if (m === 'start') { t0 = t0 || performance.now(); last = performance.now(); sim.started = true; clearInterval(iv);
        iv = setInterval(() => { const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000), t = (now - t0) / 1000; last = now; moveHead(dt, t);
          const d = { q: quat(P.yaw, P.pitch), p: [P.x, P.y, P.z], t, s: t < 0.5 ? 'starting' : 'normal', w: Date.now() };
          if (L.pose) { sim.poses++; L.pose(d); } }, 33);
        return { started: true, lidar: true, depth: true }; }
      if (m === 'stop') { clearInterval(iv); return {}; }
      if (m === 'scanStart') { sim.scans++; scanning = true; queue = tiles(); return { scanning: true }; }
      if (m === 'scanRead') return scanRead(o);
      if (m === 'scanStop') { scanning = false; queue = []; return {}; }
      if (m === 'depth') return depth();
      throw new Error('no such method: ' + m); } };
  // ---- the scripted walk's helper: press A until you stand at full size, then start a LiDAR scan once ----
  if (O.script === 'walk') { let tries = 0, scanned = false;
    setInterval(() => { const g = window.geoVR, l = g && g.last && g.last(); if (!l || !sim.started || scanned) return;
      if (l.mode === 'standing at full size') { scanned = true; g.send({ scanStart: true }); }
      else if (l.mode === 'on the table' && tries < 12) { tries++; sim.tap('A'); } }, 1500); }
  // ---- recording: what the wearer does, as a tour (moves: tests/sim/tour.cjs) ----
  // Read 10 times a second from what the page itself sees (the fake or the real controller, and the head): a button down
  // under 0.4 s is a press, longer a hold; a stick is kept to a tenth, and inside the page's own dead zone (0.2) it is let
  // go; the head, once it rests, is written as a walk (metres ahead and to the right) and a look (turn and tilt). A tour
  // plays one move at a time, so things done at the same moment (a stick held while the head turns) play one after another.
  const BN = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 12: 'Up', 13: 'Down', 14: 'Left', 15: 'Right' }; /* (no RB, 5: never recorded) */
  let R = null;
  const r1 = (v) => Math.round(v * 10) / 10, sec = (ms) => Math.round(ms / 100) / 10;
  sim.record = () => { const now = performance.now(), p = sim.padNow(); if (R) clearInterval(R.iv);
    R = { ev: [], t0: now, head: { ...P }, prev: { ...P }, moving: false, moveT: 0, lastMove: 0, down: {}, stick: { lx: 0, ly: 0, rx: 0, ry: 0 }, stickT: {}, pad: p ? p.id : 'none' };
    const add = (at, dur, line) => R.ev.push({ at, dur, line });
    R.iv = setInterval(() => { const t = performance.now(), g = sim.padNow();
      if (g) { for (const k of Object.keys(BN)) { const on = !!g.down[k], was = R.down[k];
          if (on && was == null) R.down[k] = t;
          else if (!on && was != null) { const held = t - was; delete R.down[k]; add(was, held < 400 ? 200 : held, held < 400 ? 'press ' + BN[k] : 'hold ' + BN[k] + ' ' + sec(held)); } }
        ['lx', 'ly', 'rx', 'ry'].forEach((a, i) => { let v = g.axes[i] || 0; v = Math.abs(v) < 0.2 ? 0 : r1(v); const old = R.stick[a];
          if (v !== old) { if (old !== 0) add(R.stickT[a], t - R.stickT[a], 'stick ' + a + ' ' + old + ' for ' + sec(t - R.stickT[a])); R.stick[a] = v; R.stickT[a] = t; } }); }
      const q = R.prev, still = P.yaw === q.yaw && P.pitch === q.pitch && P.x === q.x && P.z === q.z; R.prev = { ...P };
      if (!still) { if (!R.moving) { R.moving = true; R.moveT = t; } R.lastMove = t; }
      else if (R.moving && t - R.lastMove > 300) { R.moving = false; const h = R.head, over = Math.max(100, R.lastMove - R.moveT);
        const dyaw = ((P.yaw - h.yaw) % 360 + 540) % 360 - 180, dm = Math.hypot(P.x - h.x, P.z - h.z);
        if (dm > 0.2) { const y = h.yaw * RAD, dx = P.x - h.x, dz = P.z - h.z; add(R.moveT, over, 'walk ' + r1(-Math.sin(y) * dx - Math.cos(y) * dz) + ' ' + r1(Math.cos(y) * dx - Math.sin(y) * dz) + ' over ' + sec(over)); }
        if (Math.abs(dyaw) > 2 || Math.abs(P.pitch - h.pitch) > 2) add(R.moveT, over, 'look ' + Math.round(((P.yaw % 360) + 540) % 360 - 180) + ' ' + Math.round(P.pitch) + ' over ' + sec(over));
        R.head = { ...P }; } }, 100);
    return true; };
  sim.recorded = () => { if (!R) return ''; const t = performance.now(), ev = R.ev.slice();
    for (const k of Object.keys(R.down)) ev.push({ at: R.down[k], dur: t - R.down[k], line: 'hold ' + BN[k] + ' ' + sec(t - R.down[k]) + '   # (still held when the recording stopped)' });
    ev.sort((a, b) => a.at - b.at); let end = R.t0; const out = [];
    for (const e of ev) { if (e.at - end > 250) out.push('wait ' + sec(e.at - end)); out.push(e.line); end = Math.max(end, e.at + e.dur); }
    return '# Recorded in the simulator ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC (controller: ' + R.pad + ').\n' +
      '# Add expect lines where something should have happened, then keep it in tests/tours/ to play it again.\nwait picture\n' + out.join('\n') + '\n'; };
})();
