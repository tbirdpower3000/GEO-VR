// (0.11.10) The Sextant: take sights of stars (and the Sun) with the phone's sense of down, work out where you are from
// them as a navigator does (almanac, sight reduction, lines of position: src/sky.js), and see how far that star fix is
// from the GPS. Brian, 8 Dec 2026: "can we add a sextant to this too so we can compare star sightings to gps".
// Tools ring (LB), Sextant: on; again or B: off. Voice: "sextant" (on or off), "take a sight".
// - The stars are drawn where they should be (for your GPS spot, else the middle of the place, and the compass), only to
//   find and name them. The sight is where the ring is when you press A, not where the drawn star is: the ring is held
//   still for 2 s and its height above the level is averaged (the bubble sextants used in aircraft did the same, for
//   longer). The body nearest the ring (within 6 degrees) is the one sighted.
// - Through the camera (Tools, See-through) the ring goes on the real star. Without it, what you sight is the drawn star:
//   a practice run that checks the phone's sensors, not a position from the sky. The card says which.
// - (0.11.10, Brian 8 Dec: "can we pull data from the sky viewer we made to improve this") From VR Portal's Sky viewer
//   (apps/sky): the Moon and planets to sight (its Astronomy Engine), and its star file and constellation lines, drawn
//   faint round the bodies so you can tell which star is which (assets/sky/, read once when the Sextant first opens).
//   The card says the twilight from the Sun's height: nautical twilight is the navigator's time for star sights.
// - Honest about the error: a phone's sense of down is good to about half a degree to a degree, and each degree of height
//   is 111 km (60 nautical miles) on the ground, so a phone fix is tens to hundreds of km off. A real sextant: 1 to 5 km.
// - Rule C8: the card names its sources (the star catalogue, the Sun's formula, the GPS) and says where to correct them.
// - No place is kept or reported: the run report gets the distance from GPS, never a position.
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { BODIES, skyAt, starFix, distKm, bearing, point8, expectKm, NM_KM, readStars, placeAt, twilight } from '../sky.js';
import { fwd } from './panels.js';
import { padMesh } from './hud.js';
import { C as KC, HEX, cardMesh, fadeStep } from '../hud-kit.js';
import { V } from './state.js';

const R = 60, HOLD_MS = 2000, NEAR = 6; /* (stars drawn 60 m off; a sight takes 2 s; the body within 6 degrees of the ring) */
const st = { on: false, opened: 0, sights: [], fix: null, err: '', clockOff: 0, from: '', target: '' };
const cnt = { taken: 0, none: 0, shaky: 0, field: 0, lines: 0, fieldErr: '' };
let field = null, lines = null, fieldStars = null, conSegs = null, lastField = 0, tw = null;
let sky = null, dots = new Map(), reticle = null, card = null, tag = null, tagName = '', cardKey = '', taking = null, lastSky = 0;
const cur = { yaw: 0, pitch: 0, set: false };
export const sxNow = () => Date.now() + st.clockOff;
// (for the checks) the sky's clock set to a given moment (ms since 1970, UTC); null: the phone's own clock again
export function sxClock(ms) { st.clockOff = ms == null ? 0 : ms - Date.now(); lastSky = 0; }

// where the stars are drawn from: the GPS spot, else the middle of the place. Never kept, never reported.
function drawSpot() {
  if (V.geo && V.geo.lat != null) { st.from = 'gps'; return { lat: V.geo.lat, lon: V.geo.lon }; }
  if (V.frame && V.frameLatLon) { const ll = V.frameLatLon(0, 0); if (ll && isFinite(ll.lat)) { st.from = 'place'; return ll; } }
  st.from = ''; return null;
}
// a direction in the view for a bearing and a height (degrees): north is where the compass puts it (V.northYaw)
function dirOf(z, h, out) { const a = V.northYaw - z * V.D, c = Math.cos(h * V.D); return out.set(-Math.sin(a) * c, Math.sin(h * V.D), -Math.cos(a) * c); }
// where the ring is now: height above level and compass bearing (degrees)
function aimNow() { fwd.set(0, 0, -1).applyQuaternion(V.head); const h = Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D, a = Math.atan2(-fwd.x, -fwd.z);
  return { h, z: ((((V.northYaw - a) / V.D) % 360) + 360) % 360 }; }
const angle = (h1, z1, h2, z2) => { const d = V.D, c = Math.sin(h1 * d) * Math.sin(h2 * d) + Math.cos(h1 * d) * Math.cos(h2 * d) * Math.cos((z1 - z2) * d); return Math.acos(Math.max(-1, Math.min(1, c))) / d; };
const camOn = () => !!V.passOn; /* (See-through's camera picture on: the real sky is in view. A V name the See-through part gives) */

// ---------- the drawn sky ----------
function skyBuild() {
  sky = new THREE.Group(); /* (no renderOrder on the group: it would draw the whole sky after the cards) */
  const mat = (col, op) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
  for (const b of BODIES) { const r = b.sun ? 0.55 : Math.min(0.6, Math.max(0.16, 0.42 - b.mag * 0.1)); /* (degrees across, brighter bigger) */
    const g = new THREE.Group(), core = new THREE.Mesh(new THREE.CircleGeometry(R * r * V.D, 20), mat(b.sun ? HEX.accentHi : HEX.t1, 0.95)), halo = new THREE.Mesh(new THREE.RingGeometry(R * r * V.D * 1.5, R * r * V.D * 2.1, 24), mat(b.sun ? HEX.accent : HEX.ink0, b.sun ? 0.7 : 0.55));
    core.renderOrder = halo.renderOrder = 21; g.add(halo, core); g.visible = false; sky.add(g); dots.set(b.name, g); }
  // the level (where the height is 0), a faint line all round
  { const pts = []; for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(Math.sin(a) * R, 0, Math.cos(a) * R)); }
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: HEX.accent, transparent: true, opacity: 0.5, depthTest: false, fog: false })); ln.renderOrder = 21; sky.add(ln); }
  // the sextant's ring: a circle with a cross, always where you look
  reticle = new THREE.Group(); const rr = 3 * V.D * R * 0.5; /* (3 degrees across: a star sits well inside it) */
  const ring = new THREE.Mesh(new THREE.RingGeometry(rr * 0.82, rr, 40), mat(HEX.accentHi, 0.95)); reticle.add(ring);
  for (const [w, h] of [[rr * 2.4, rr * 0.06], [rr * 0.06, rr * 2.4]]) reticle.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(HEX.accentHi, 0.8)));
  reticle.traverse((o) => { o.renderOrder = 23; }); sky.add(reticle); fieldLoad();
}
// ---------- the Sky viewer's stars and constellation lines (VR Portal apps/sky, data/stars.bin and constellations.json) ----------
const ONE = new THREE.Object3D(), bvCol = (bv) => new THREE.Color().setRGB(bv < 0.4 ? 0.78 + bv * 0.3 : 1, bv < 0.4 ? 0.86 : Math.max(0.62, 0.95 - (bv - 0.4) * 0.22), bv < 0.4 ? 1 : Math.max(0.45, 0.92 - (bv - 0.4) * 0.45));
async function fieldLoad() {
  try { const [b, c] = await Promise.all([fetch(new URL('../../assets/sky/stars.bin', import.meta.url)).then((r) => r.arrayBuffer()), fetch(new URL('../../assets/sky/constellations.json', import.meta.url)).then((r) => r.json())]);
    fieldStars = readStars(b, 4.8); conSegs = []; for (const k in c) for (const pl of c[k].s) for (let i = 0; i + 3 < pl.length; i += 2) conSegs.push(pl[i], pl[i + 1], pl[i + 2], pl[i + 3]);
    field = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide }), fieldStars.length);
    fieldStars.forEach((x, i) => field.setColorAt(i, bvCol(x.bv))); field.renderOrder = 20; field.frustumCulled = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(conSegs.length / 2 * 3), 3));
    lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: HEX.accentHi, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false, fog: false })); lines.renderOrder = 20; lines.frustumCulled = false;
    sky.add(lines, field); cnt.field = fieldStars.length; cnt.lines = conSegs.length / 4; lastField = 0; }
  catch (e) { cnt.fieldErr = ((e && e.message) || 'could not read').slice(0, 60); }
}
// the field's places (every 2 s: it turns a sixtieth of a degree in that time). Below the level: hidden.
function fieldPlace(at, ms) {
  const v = new THREE.Vector3(), h0 = -1;
  fieldStars.forEach((x, i) => { const p = placeAt(x.ra, x.dec, ms, at.lat, at.lon); if (p.h < h0) { ONE.scale.setScalar(0); }
    else { dirOf(p.z, p.h, v).multiplyScalar(R * 1.01); ONE.position.copy(v); ONE.lookAt(0, 0, 0); ONE.scale.setScalar(R * V.D * Math.max(0.05, 0.16 - x.v * 0.022)); }
    ONE.updateMatrix(); field.setMatrixAt(i, ONE.matrix); });
  field.instanceMatrix.needsUpdate = true;
  const pos = lines.geometry.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let k = 0, j = 0; k < conSegs.length; k += 4, j += 2) { const p = placeAt(conSegs[k], conSegs[k + 1], ms, at.lat, at.lon), q = placeAt(conSegs[k + 2], conSegs[k + 3], ms, at.lat, at.lon);
    if (p.h < h0 || q.h < h0) { pos.setXYZ(j, 0, 0, 0); pos.setXYZ(j + 1, 0, 0, 0); continue; }
    dirOf(p.z, p.h, a).multiplyScalar(R * 1.02); dirOf(q.z, q.h, b).multiplyScalar(R * 1.02); pos.setXYZ(j, a.x, a.y, a.z); pos.setXYZ(j + 1, b.x, b.y, b.z); }
  pos.needsUpdate = true;
}
// each body's place in the drawn sky (redrawn twice a second: the sky turns a quarter of a degree a minute)
function skyPlace(now) {
  if (now - lastSky < 500) return; const fresh = !lastSky; lastSky = now; const at = drawSpot(), ms = sxNow(), v = new THREE.Vector3();
  tw = at ? twilight(ms, at.lat, at.lon) : null;
  if (field && at && (fresh || now - lastField > 2000)) { lastField = now; fieldPlace(at, ms); } if (field) field.visible = lines.visible = !!at;
  for (const b of BODIES) { const g = dots.get(b.name); const p = at && skyAt(b.name, ms, at.lat, at.lon);
    g.visible = !!p && p.h > -1; if (!g.visible) continue; g.userData.h = p.h; g.userData.z = p.z; dirOf(p.z, p.h, v).multiplyScalar(R); g.position.copy(v); g.lookAt(0, 0, 0);
    const done = st.sights.some((s) => s.name === b.name); g.children[1].material.color.setHex(done ? HEX.good : b.sun ? HEX.accentHi : HEX.t1); }
}
// the body nearest the ring, within 6 degrees
function nearest(aim) { let best = null, bd = NEAR; for (const b of BODIES) { const g = dots.get(b.name); if (!g || !g.visible) continue; const d = angle(aim.h, aim.z, g.userData.h, g.userData.z); if (d < bd) { bd = d; best = b.name; } } return best; }

// ---------- taking a sight ----------
// A (or "take a sight"): hold the ring still on the body for 2 s
export function sxSight() {
  if (!st.on) return false; if (taking) return true;
  const aim = aimNow(), name = nearest(aim);
  if (!name) { cnt.none++; V.pulse('back'); st.err = 'No star near the ring: put it on a star (within ' + NEAR + ' degrees) and press A'; cardKey = ''; return true; }
  st.err = ''; taking = { name, t0: performance.now(), ms0: sxNow(), hs: [], zs: [] }; V.pulse('panel'); cardKey = ''; return true;
}
function sightStep(now) {
  if (!taking) return; const a = aimNow(); taking.hs.push(a.h); taking.zs.push(a.z);
  if (now - taking.t0 < HOLD_MS) return;
  const n = taking.hs.length, mean = taking.hs.reduce((s, x) => s + x, 0) / n, sd = Math.sqrt(taking.hs.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1));
  let zx = 0, zy = 0; for (const z of taking.zs) { zx += Math.cos(z * V.D); zy += Math.sin(z * V.D); }
  const az = V.northKnown ? (((Math.atan2(zy, zx) / V.D) % 360) + 360) % 360 : null; /* (the compass only helps when it is known) */
  const s = { name: taking.name, ms: taking.ms0 + (sxNow() - taking.ms0) / 2, seen: mean, az, sd, cam: camOn() };
  st.sights = st.sights.filter((o) => o.name !== s.name).concat(s); /* (a body sighted again: the newer sight stands) */
  cnt.taken++; if (sd > 0.5) cnt.shaky++; taking = null; lastSky = 0; V.pulse('panel'); work(); cardKey = '';
}
// the fix from the sights so far, and how far it is from the GPS
function work() {
  st.fix = null; if (!st.sights.length) return;
  const f = starFix(st.sights); if (!f) return;
  const gps = V.geo && V.geo.lat != null ? { lat: V.geo.lat, lon: V.geo.lon } : null;
  st.fix = { n: f.n, rmsMin: f.rmsMin, twin: !!f.twin, km: gps ? distKm(gps, f) : null, dir: gps ? point8(bearing(gps, f)) : '', gpsAcc: V.geo && V.geo.acc, twinKm: gps && f.twin ? distKm(gps, f.twin) : null, sd: Math.max(...st.sights.map((s) => s.sd || 0)) };
}

// ---------- on and off ----------
// Tools, Sextant: on; again: off ('on' / 'off' from the voice)
export function sxTool(arg) {
  const on = arg === 'off' ? false : arg === 'on' ? true : !st.on; if (on === st.on) return;
  st.on = on; V.pulse(on ? 'panel' : 'back');
  if (on) { st.opened++; if (!sky) skyBuild(); lastSky = 0; cardKey = ''; cur.set = false; V.hintUntil = 0; V.note('sextant on'); }
  else { taking = null; V.note('sextant off'); }
}
// B closes it first; true when it did
export function sxClose() { if (!st.on) return false; sxTool('off'); return true; }
export const sxOn = () => st.on;

// each picture: the sky round the head, the ring, a sight being taken, the card under the ring
export function sxStep(now, dt) {
  const want = st.on && !V.menuOn && !V.fadeAct && !!V.scene;
  if (sky) { if (sky.parent !== V.scene && V.scene) V.scene.add(sky); sky.visible = want; }
  if (card && card.parent !== V.scene && V.scene) V.scene.add(card);
  if (want) { const o = V.cam.getWorldPosition(new THREE.Vector3()); sky.position.copy(o); skyPlace(now); sightStep(now);
    fwd.set(0, 0, -1).applyQuaternion(V.head); reticle.position.copy(fwd).multiplyScalar(R * 0.98); reticle.lookAt(0, 0, 0);
    const aim = aimNow(), near = taking ? taking.name : nearest(aim); st.target = near || ''; nameTag(near); draw(aim); }
  if (!card) return; const covered = !!(padMesh && padMesh.visible && padMesh.userData.a > 0.05); /* (the controller card sits where this one does: it gives way while that is up) */
  const u = card.userData; card.material.opacity = fadeStep(u, want && !covered, dt); card.visible = u.a > 0; if (tag) tag.visible = want && !!tagName;
  if (!card.visible) { cur.set = false; return; }
  // under the ring, 1.4 m off, following the head smoothly (16 degrees below where you look)
  fwd.set(0, 0, -1).applyQuaternion(V.head); const ty = Math.atan2(-fwd.x, -fwd.z), tp = Math.max(-70, Math.min(60, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 16)) * V.D;
  if (!cur.set) { cur.yaw = ty; cur.pitch = tp; cur.set = true; }
  const k = 1 - Math.exp(-dt * 8); let dy = ty - cur.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); cur.yaw += dy * k; cur.pitch += (tp - cur.pitch) * k;
  const o = V.cam.getWorldPosition(new THREE.Vector3()), Rc = 1.4;
  card.position.set(o.x - Math.sin(cur.yaw) * Math.cos(cur.pitch) * Rc, o.y + Math.sin(cur.pitch) * Rc, o.z - Math.cos(cur.yaw) * Math.cos(cur.pitch) * Rc); card.lookAt(o);
}
export const sxCounts = () => ({ on: st.on, opened: st.opened, sights: st.sights.length, taken: cnt.taken, none: cnt.none, shaky: cnt.shaky, taking: !!taking, target: st.target, from: st.from,
  cam: st.sights.some((s) => s.cam), card: !!(card && card.visible && card.userData.a > 0.5),
  fix: st.fix ? { n: st.fix.n, km: st.fix.km == null ? null : Math.round(st.fix.km * 10) / 10, dir: st.fix.dir, rmsMin: Math.round(st.fix.rmsMin * 10) / 10, twin: st.fix.twin } : null,
  field: cnt.field, lines: cnt.lines, fieldErr: cnt.fieldErr, twilight: tw ? tw.part : '', heights: st.sights.map((s) => [s.name, Math.round(s.seen * 100) / 100, Math.round((s.sd || 0) * 100) / 100]) });

// ---------- the name by the body under the ring ----------
function nameTag(name) {
  if (name === tagName && tag) { if (name) { const g = dots.get(name); tag.position.copy(g.position).multiplyScalar(0.98); tag.position.y -= R * 1.6 * V.D; tag.lookAt(0, 0, 0); } return; }
  tagName = name || ''; if (tag) { sky.remove(tag); tag.material.map.dispose(); tag.material.dispose(); tag.geometry.dispose(); tag = null; } if (!name) return;
  const W = 512, H = 96; tag = cardMesh(THREE, R * 9 * V.D, W, H, (k) => { /* (the type sized as on a card 0.3 m across, so the name reads at 60 m) */ k.panel(6, 6, W - 12, H - 12, { tone: 'clear', halo: false }); k.text('title', name, W / 2, H / 2, KC.white, { align: 'center', max: W - 40 }); }, W / 0.3);
  tag.renderOrder = 24; sky.add(tag); nameTag(name);
}

// ---------- the card, in the console look (src/hud-kit.js) ----------
// the twilight, in words (from the Sun's height where the stars are drawn from)
const TW = { day: 'Daylight: sight the Sun, or the Moon or Venus if up.', civil: 'Civil twilight: only the brightest stars and planets show.',
  nautical: 'Nautical twilight: the navigator’s time for star sights.', astro: 'Dark: the stars are clear.', night: 'Night: the stars are clear.' };
const kmNm = (km) => Math.round(km) + ' km (' + Math.round(km / NM_KM) + ' nm)';
function draw(aim) {
  const f = st.fix, n = st.sights.length, hold = taking ? Math.max(0, (HOLD_MS - (performance.now() - taking.t0)) / 1000) : 0;
  const key = [tw && tw.part, n, f && f.km, f && f.twin, st.err, st.target, taking ? 'h' + Math.ceil(hold * 2) : '', Math.round(aim.h * 2), st.from, camOn()].join('|'); if (key === cardKey) return; cardKey = key;
  let title, line;
  if (taking) { title = 'Hold still on ' + taking.name + '… ' + hold.toFixed(1) + ' s'; line = 'The ring’s height is being averaged.'; }
  else if (st.err) { title = 'No star under the ring'; line = st.err; }
  else if (f && f.km != null && !f.twin) { title = 'Star fix: ' + kmNm(f.km) + ' from GPS'; line = 'From ' + f.n + ' sight' + (f.n > 1 ? 's' : '') + ', ' + f.dir + ' of the GPS spot. Heights miss the fix by ' + f.rmsMin.toFixed(0) + '′ on average (1′ is 1 nm).'; }
  else if (f && f.twin) { title = 'Two spots fit: sight a third star'; line = 'Two heights cross in two places; a third body, well round from the others, settles it.'; }
  else if (f) { title = 'Star fix made (no GPS to compare)'; line = 'From ' + f.n + ' sights. Turn on location to compare it with the GPS.'; }
  else if (n === 1) { title = 'One sight: take another star'; line = 'Pick one well round from the first (60 to 120 degrees) for a good crossing.'; }
  else { title = st.target ? 'Aim at ' + st.target + ', then A' : 'Put the ring on a star, planet, the Moon or the Sun'; line = st.from ? (tw ? TW[tw.part] + ' ' : '') + 'Ring at ' + aim.h.toFixed(1) + '° up; A takes a 2 s sight.' : 'No spot to draw the stars from: turn on location or choose a place.'; }
  const honest = 'A phone is no sextant: expect about ' + expectKm(Math.max(3, n)) + ' km or more off (each degree of tilt is 111 km). A real sextant: 1 to 5 km.';
  const look = camOn() ? 'Through the camera: put the ring on the real star.' : 'No camera picture: you are sighting the drawn stars, a practice run that checks the sensors (Tools, See-through for the real sky).';
  const W = 1024, M = 20, wide = 0.86, H = 470;
  const paint = (k) => { const x = M + k.sp(5), inner = W - 2 * M - k.sp(10); k.panel(M, M, W - 2 * M, H - 2 * M, {});
    let y = k.header(x, M + k.sp(3), inner, { kicker: 'Sextant · ' + n + ' sight' + (n === 1 ? '' : 's'), right: ' ' });
    k.prompts([['A', 'Sight'], ['B', 'Close']], x + inner, M + k.sp(3) + k.lineH('kicker') / 2, 'right', k.sp(3.5));
    k.text('title', title, x, y + k.lineH('title') / 2, taking ? KC.accentHi : KC.white, { max: inner }); y += k.lineH('title') + k.sp(1);
    for (const r of k.wrap('body', line, inner, 2)) { k.text('body', r, x, y + k.lineH('body') / 2, KC.t1, { max: inner }); y += k.lineH('body'); } y += k.sp(1);
    for (const r of k.wrap('caption', honest, inner, 2)) { k.text('caption', r, x, y + k.lineH('caption') / 2, KC.accentHi, { max: inner }); y += k.lineH('caption'); }
    for (const r of k.wrap('caption', look, inner, 2)) { k.text('caption', r, x, y + k.lineH('caption') / 2, KC.t2, { max: inner }); y += k.lineH('caption'); }
    k.rule(x, H - M - 96, inner);
    k.source('Stars: Bright Star Catalogue (CDS V/50); Moon, planets: Astronomy Engine (MIT); Sun: Meeus; all within about 1′.', x, H - M - 66, inner);
    k.source('GPS: the phone’s, usually 5 to 10 m. To correct a source: Tools, Sources.', x, H - M - 34, inner); };
  if (card) { card.userData.repaint(paint); return; }
  card = cardMesh(THREE, wide, W, H, paint, W / wide); card.renderOrder = 25; card.userData.a = 0; card.material.opacity = 0; card.visible = false; V.scene.add(card);
}
