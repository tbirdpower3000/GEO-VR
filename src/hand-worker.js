// Hand finding, in a background thread of its own (step 2). Google's MediaPipe hand finder looks at the camera's
// pictures (handed over as video frames) on the graphics chip; the Rust part steadies the hand's 21 points and reads the
// pinch; the result goes straight to the drawing thread through a channel of its own, not through the page. One picture
// at a time: while a look is being worked out, the page sends no more (it is told when this one is done).
// A classic worker: MediaPipe loads its own parts with importScripts, which module workers do not have.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
let finder = null, core = null, toDraw = null, delegate = '', fake = false, started = 0, lend = 0; /* (lend: while a game plays, it is lent this finder: two hands, every answer sent back to the page whole) */
const stats = { looks: 0, found: 0, ms: 0, pinches: 0, worst: 0 }; let lastPinch = false, lastSent = 0;
const abs = () => performance.timeOrigin + performance.now();

// MediaPipe's own file is labelled application/node by the CDN, which importScripts refuses: its text is fetched and handed over as JavaScript
function loadMediaPipe() { const x = new XMLHttpRequest(); x.open('GET', MP + '/vision_bundle.cjs', false); x.send(); self.exports = {}; self.module = { exports: self.exports }; importScripts(URL.createObjectURL(new Blob([x.responseText], { type: 'text/javascript' }))); return self.module.exports; }

async function start(o) {
  fake = !!o.fake;
  try { const r = await fetch(new URL('../wasm/portal_core.wasm', self.location.href)); const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {}); core = instance.exports; } catch (e) { core = null; }
  if (fake) { delegate = 'a made-up hand (the hand finder not used)'; self.postMessage({ ready: true, delegate }); return; }
  try { const V = loadMediaPipe(), fs = await V.FilesetResolver.forVisionTasks(MP + '/wasm');
    for (const d of ['GPU', 'CPU']) { try { finder = await V.HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: d }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5 }); delegate = d === 'GPU' ? 'the hand finder on the graphics chip' : 'the hand finder on the processor'; break; } catch (e) { if (d === 'CPU') throw e; } }
    // the first look, on a blank picture, while nothing is being drawn: it builds the finder's graphics-chip programs (about three seconds)
    const c = new OffscreenCanvas(256, 256), g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
    const t0 = performance.now(); try { finder.detectForVideo(c, performance.now()); } catch (e) {} const warmMs = performance.now() - t0;
    self.postMessage({ ready: true, delegate, warmMs });
  } catch (e) { self.postMessage({ error: 'The hand finder could not start: ' + ((e && e.message) || e) }); }
}

// a made-up hand for checking without one: it circles slowly and pinches every two seconds
function madeUp(t) { const p = new Float64Array(63), cx = 0.5 + 0.12 * Math.cos(t / 900), cy = 0.6 + 0.08 * Math.sin(t / 900), pinch = Math.floor(t / 1000) % 2 === 1;
  for (let i = 0; i < 21; i++) { const f = Math.floor((i - 1) / 4), j = (i - 1) % 4; p[i * 3] = cx + (i ? (f - 2) * 0.03 : 0); p[i * 3 + 1] = cy - (i ? 0.04 + j * 0.03 : -0.08); }
  p[0] = cx; p[1] = cy + 0.08; p[27] = cx; p[28] = cy; // (wrist below, middle knuckle at the hand's middle: 0.08 apart)
  p[12] = cx - 0.04; p[13] = cy - 0.05; p[24] = cx - 0.04 + (pinch ? 0.01 : 0.06); p[25] = cy - 0.06; return p; }

function look(frame) {
  const t = abs(), t0 = performance.now(); let pts = null;
  let raw = null;
  try { if (fake) { pts = madeUp(t); if (lend) { const h = []; for (let i = 0; i < 21; i++) h.push({ x: pts[i * 3], y: pts[i * 3 + 1], z: pts[i * 3 + 2] || 0 }); raw = { landmarks: [h], worldLandmarks: [h.map((q) => ({ x: (q.x - 0.5) * 0.2, y: (q.y - 0.5) * 0.2, z: 0 }))], handednesses: [[{ score: 1, index: 1, categoryName: 'Right', displayName: 'Right' }]] }; } }
    else if (finder) { const r = finder.detectForVideo(frame, performance.now()); if (lend) raw = { landmarks: r.landmarks || [], worldLandmarks: r.worldLandmarks || [], handednesses: r.handednesses || r.handedness || [] };
      if (r.landmarks && r.landmarks.length) { const h = r.landmarks[0]; pts = new Float64Array(63); for (let i = 0; i < 21; i++) { pts[i * 3] = h[i].x; pts[i * 3 + 1] = h[i].y; pts[i * 3 + 2] = h[i].z; } } } } catch (e) {}
  if (frame && frame.close) frame.close();
  if (lend) { self.postMessage({ raw: raw || { landmarks: [], worldLandmarks: [], handednesses: [] }, done: true }); return; } /* (lent: the game has the answer; the drawing thread is paused) */
  const took = performance.now() - t0; stats.looks++; stats.ms += took; if (took > stats.worst) stats.worst = took;
  let msg;
  if (pts) { stats.found++; let pinch = false, ratio = 1, out = pts;
    if (core) { const inp = new Float64Array(core.memory.buffer, core.hand_in_ptr(), 63); inp.set(pts); pinch = !!core.hand_update(t); ratio = core.hand_ratio(); out = new Float64Array(core.memory.buffer, core.hand_out_ptr(), 63).slice(); }
    if (pinch && !lastPinch) stats.pinches++; lastPinch = pinch; msg = { hand: Float32Array.from(out), pinch, ratio, t }; }
  else { if (core) core.hand_lost(); lastPinch = false; msg = { hand: null, t }; }
  if (toDraw) toDraw.postMessage(msg);
  self.postMessage({ done: true });
  if (t - lastSent >= 1000) { lastSent = t; self.postMessage({ stats: { looks: stats.looks, found: stats.found, ms: stats.looks ? stats.ms / stats.looks : 0, pinches: stats.pinches, worst: stats.worst, at: t, delegate, rust: !!core } }); stats.looks = stats.found = 0; stats.ms = 0; stats.pinches = 0; stats.worst = 0; }
}

self.onmessage = (e) => { const m = e.data;
  if (m.port) toDraw = m.port;
  if (m.start) start(m.start);
  if (m.fakeOn) fake = true; /* (for the checks: the made-up hand back, for a game lent the finder) */
  if (m.fakeOff) fake = false; /* (for the checks: the made-up hand goes; no hand is seen after it) */
  if (m.lend != null) { lend = m.lend; if (finder && finder.setOptions) finder.setOptions({ numHands: lend ? 2 : 1 }).catch(() => {}); if (!lend && core) core.hand_lost(); }
  if (m.frame) look(m.frame); };
