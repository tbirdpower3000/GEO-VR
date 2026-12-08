// ARKit, in the iPhone app only (app/ in this repository). Apple's ARKit follows the phone with its camera and motion
// sensors together: the head's turn, and its position in metres as you walk, lean or crouch, which the motion sensor
// alone cannot give. It also runs Apple's hand finder on its own camera pictures (ARKit holds the camera, so the
// page's own camera and MediaPipe hand finder are not used while it runs), and on phones with LiDAR it can scan
// what is round you into a coloured mesh. The native part is app/ios/App/App/CapacitorView.swift (ARTrackingPlugin).
// On the web site, and in the app if ARKit cannot start, this file does nothing and the page works as before.
import { inApp } from './barometer.js';
const cap = typeof window !== 'undefined' ? window.Capacitor : null;
const call = (m, o) => cap.nativePromise('ARTracking', m, o || {});

export const ar = { avail: null, on: false, why: '', poses: 0, secs: 0, states: {}, path: 0, jumps: 0, prev: null, t0: 0, lag: [],
  hand: { looks: 0, found: 0, ms: [], pinches: 0, lidar: 0, d: [], pinch: false },
  scan: { on: false, pieces: 0, points: 0, tris: 0, coloured: 0, ms: 0, t0: 0, err: '', dips: [], route: '', routeWhy: '', again: 0, blobs: 0, blobBytes: 0, blobMs: [], textBytes: 0 } };

// what this phone can do: null on the site, else { supported, lidar, depth }
export async function arAvailable() {
  if (!inApp) return null;
  try { ar.avail = await call('available'); } catch (e) { ar.avail = null; }
  return ar.avail;
}

let subs = [];
// Starts ARKit. onPose gets { q, p, t, s } about 60 times a second, onHand { j, c, d, lidar, ms } up to 30.
export async function arStart(onPose, onHand, onTrouble, hands = true) { /* (0.8.4: hands false with the controller: the app's own switch, already in its Swift part) */
  arStop(true);
  Object.assign(ar, { on: false, why: '', poses: 0, secs: 0, states: {}, path: 0, jumps: 0, prev: null, t0: performance.now(), lag: [] });
  Object.assign(ar.hand, { looks: 0, found: 0, ms: [], pinches: 0, lidar: 0, d: [], pinch: false });
  Object.assign(ar.scan, { on: false, pieces: 0, points: 0, tris: 0, coloured: 0, ms: 0, t0: 0, err: '', dips: [], route: '', routeWhy: '', again: 0, blobs: 0, blobBytes: 0, blobMs: [], textBytes: 0 });
  subs = [
    cap.addListener('ARTracking', 'pose', (d) => { if (!d || !d.q) return; ar.poses++; if (d.w && ar.poses % 6 === 0) ar.lag.push(Date.now() - d.w); /* (how long the bridge took, 10 a second) */ ar.states[d.s] = (ar.states[d.s] || 0) + 1;
      if (ar.prev) { const step = Math.hypot(d.p[0] - ar.prev[0], d.p[1] - ar.prev[1], d.p[2] - ar.prev[2]); if (step > 0.3) ar.jumps++; else ar.path += step; } ar.prev = d.p; onPose(d); }),
    cap.addListener('ARTracking', 'hand', (d) => { if (!d) return; ar.hand.looks++; if (d.ms != null) ar.hand.ms.push(d.ms);
      if (d.j) { ar.hand.found++; if (d.lidar) { ar.hand.lidar++; ar.hand.d.push(d.d); } } onHand(d); }),
    cap.addListener('ARTracking', 'trouble', (d) => { ar.why = (d && d.error) || 'trouble'; if (onTrouble) onTrouble(ar.why); }),
  ];
  try { const r = await call('start', { hands: !!hands }); ar.on = true; ar.video = (r && r.video) || ''; return r; } /* (app 5: the camera picture's size) */
  catch (e) { ar.why = (e && e.message) || String(e); arStop(true); throw e; }
}

export function arStop(quiet) {
  for (const s of subs) { try { s.remove(); } catch (e) {} } subs = [];
  if (ar.on || quiet !== true) { ar.secs = (performance.now() - ar.t0) / 1000; if (inApp) call('stop').catch(() => {}); }
  ar.on = false;
}

// A pinch from the hand's 21 points: the thumb's tip and the index finger's tip closer than 30% of the hand's size
// (wrist to the middle knuckle), let go past 45%. A share of the hand's size, so it holds at any distance.
const dist = (j, a, b) => Math.hypot(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);
export function arPinch(j) {
  if (!j) { ar.hand.pinch = false; return false; }
  const r = dist(j, 4, 8) / Math.max(1e-4, dist(j, 0, 9)), was = ar.hand.pinch;
  ar.hand.pinch = was ? r < 0.45 : r < 0.3; if (ar.hand.pinch && !was) ar.hand.pinches++;
  return ar.hand.pinch;
}

// ---------- the LiDAR scan ----------
// (the pieces are unpacked in a thread of their own, src/scan-worker.js, which also counts them. They come as text, or
// with app 4 as bytes: the read then names a block the scan's thread fetches from geoscan://, see ScanBlobs in the
// Swift part. ar.avail.bytes is the address that checks that road; the scan's thread tries it at each scan's start.)
export async function arScanStart() { Object.assign(ar.scan, { on: true, t0: performance.now(), err: '', route: '', routeWhy: '' }); await call('scanStart'); }
export async function arScanRead(binary, again) { return call('scanRead', { budget: 60000, binary: !!binary, again: again || [] }); }
// (step 3) the LiDAR's distances now: { w, h, d (base64 Float32), imageW, imageH, fx, fy, cx, cy, transform (16, by columns) }
export async function arDepth() { return call('depth'); }
// (0.11.13, See-through with ARKit on) the camera's picture now, upright, as a JPEG (base64): { jpeg, w, h }. In app 8.
export async function arPhoto(width) { return call('photo', { width }); }
// (app 9) ARKit sends its camera pictures itself: 'camera' { on, width, fps } turns it on or off; while on, a "camera"
// event for each picture { jpeg (base64, upright), w, h, fx, w0 (the lens, in the full camera picture's pixels, w0
// across, as the sensor lies) ... }. The app says it can (available's camera: true); before app 9 See-through asks
// for one picture at a time with arPhoto.
let camSub = null;
export async function arCamera(on, o, onPic) { const had = !!camSub; if (camSub) { camSub.remove(); camSub = null; }
  if (!on) { if (had) await call('camera', { on: false }).catch(() => {}); return null; }
  if (!ar.avail || !ar.avail.camera) throw new Error('this app build does not send the camera');
  camSub = cap.addListener('ARTracking', 'camera', (d) => { if (d && d.jpeg) onPic(d); });
  try { return await call('camera', { on: true, width: o.width, fps: o.fps }); } catch (e) { if (camSub) { camSub.remove(); camSub = null; } throw e; } }
export async function arScanStop() { ar.scan.on = false; ar.scan.ms = performance.now() - ar.scan.t0; await call('scanStop').catch(() => {}); }

// ---------- the report ----------
// how the scan's pieces reached the page: as bytes (app 4) or as text, and how much
const mb = (b) => (b / 1048576).toFixed(b < 1048576 ? 2 : 1) + ' MB';
function scanRoute(s) {
  if (s.blobs) return '; sent as bytes: ' + s.blobs + (s.blobs === 1 ? ' block, ' : ' blocks, ') + mb(s.blobBytes) + ', each fetched in ' + Math.round(med(s.blobMs)) + ' ms (middle value)' + (s.textBytes ? '; as text ' + mb(s.textBytes) : '') + (s.again ? '; ' + s.again + ' pieces asked for again after a failed fetch' + (s.routeWhy ? ' (' + s.routeWhy + ')' : '') : '');
  return s.textBytes ? '; sent as text, ' + mb(s.textBytes) + (s.routeWhy ? ' (bytes not used: ' + s.routeWhy + ')' : '') : '';
}
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
export function arLines() {
  if (!inApp || !ar.avail) return [];
  if (!ar.t0) return ['Tracking (app): ARKit ' + (ar.avail.supported ? 'not used' : 'not supported on this phone')];
  if (!ar.poses) return ['Tracking (app): ARKit did not run' + (ar.why ? ' (' + ar.why + ')' : '') + '; the motion sensor and the web camera were used'];
  const secs = Math.max(1, ar.secs || (performance.now() - ar.t0) / 1000), n = Object.values(ar.states).reduce((a, b) => a + b, 0) || 1;
  const states = Object.entries(ar.states).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + Math.round((100 * v) / n) + '%').join(', ');
  const h = ar.hand, out = [
    'Tracking (app): ARKit, ' + (ar.poses / secs).toFixed(1) + ' poses a second' + (ar.video ? ', camera picture ' + ar.video : '') + '; ' + states + '; moved ' + ar.path.toFixed(1) + ' m in all' + (ar.lag.length ? '; each reached the page ' + Math.round(med(ar.lag)) + ' ms after ARKit sent it (middle value; worst ' + Math.round(Math.max(...ar.lag)) + ' ms)' : '') + (ar.jumps ? '; ' + ar.jumps + ' jumps over 30 cm (left out of the distance; the view takes each in without a jump)' : '') + (ar.why ? '; last trouble: ' + ar.why : ''),
    'Hand (app): Apple\'s hand finder on ARKit\'s camera; ' + (h.looks ? 'found in ' + Math.round((100 * h.found) / h.looks) + '% of ' + h.looks + ' looks, ' + med(h.ms).toFixed(1) + ' ms a look, ' + h.pinches + ' pinches' + (h.found ? '; distance from the LiDAR in ' + Math.round((100 * h.lidar) / h.found) + '%' + (h.d.length ? ' (middle ' + Math.round(med(h.d) * 100) + ' cm)' : '') : '') : 'no looks'),
  ];
  const s = ar.scan; if (s.pieces || s.err) out.push('Scan (app): ' + (s.pieces ? s.pieces + (s.pieces === 1 ? ' mesh piece, ' : ' mesh pieces, ') + s.points + ' points, ' + s.tris + ' triangles, ' + Math.round((100 * s.coloured) / Math.max(1, s.points)) + '% coloured from the camera, over ' + (s.ms / 1000).toFixed(1) + ' s' : 'none') + (s.err ? '; last failure: ' + s.err : '') + scanRoute(s));
  if (s.dips.length) out.push('Strike and dip (app): ' + s.dips.length + ' measured; ' + s.dips.slice(-3).map((d) => d.words + ', ' + d.points + ' points, ' + d.offFlatMm + ' mm off flat' + (d.rough ? ', rough' : '')).join('; '));
  return out;
}
