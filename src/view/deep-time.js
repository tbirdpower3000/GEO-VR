// (0.11.2) Deep time in the view: a card that says what the spot under the ring was like millions of years ago (sea or
// land, the rock laid down then, where on Earth it was, with that time's coastlines), and, where it was under the
// sea, the sea drawn over today's ground. Tools ring (LB), Deep time: each use one step further back (src/deeptime.js
// AGES), after the oldest back to today; B closes it. Standing, it is the spot you stand on; on the table, the spot the
// ring is on (else the middle of the place).
// The sea is a sketch of the idea, said so on the card: today's ground is drawn under it, not the ground of then, and
// its depth is a round figure for "shore", "shallow" or "deep" from the rock's setting, not a measure.
// (A part of the view: src/draw-worker.js imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { AGES, pointUrl, coastUrl, unitsUrl, parsePoint, coastRings, latWords, deepAt, SEA_UP } from '../deeptime.js';
import { hint } from './hud.js';
import { C as KC, cardMesh } from '../hud-kit.js'; /* (0.11.0: the one look for every card) */
import { fwd } from './panels.js';
import { toolsGlyph } from '../padmap.js';
import { V } from './state.js';

const unitsCache = new Map(), pointCache = new Map(), coastCache = new Map();
let veil = null, under = 0, step = -1, at = null, ll = null, site = '', card = null, sea = null, until = 0, ask = 0;
let now = null; /* ({ age, deep, then, coast, errs }) what the card shows */
const counts = { steps: 0, furthest: 0, sea: 0, land: 0, gap: 0, none: 0, placed: 0, coasts: 0, errs: [] };

async function getJson(url, ms = 12000) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('answered ' + r.status); return await r.json(); }
  catch (e) { throw new Error(e && e.name === 'AbortError' ? 'no answer in ' + ms / 1000 + ' s' : ((e && e.message) || 'failed').slice(0, 40)); }
  finally { clearTimeout(tm); } }
const once = (cache, key, url) => { if (!cache.has(key)) { const p = getJson(url); cache.set(key, p); p.catch(() => cache.delete(key)); } return cache.get(key); };

function seaClear() { if (veil) { V.scene && V.scene.remove(veil); veil.geometry.dispose(); veil.material.dispose(); veil = null; } if (!sea) return; sea.parent && sea.parent.remove(sea); sea.geometry.dispose(); sea.material.dispose(); sea = null; }
function cardClear() { if (!card) return; V.scene && V.scene.remove(card); card.material.map.dispose(); card.material.dispose(); card.geometry.dispose(); card = null; }

// the sea over today's ground: a clear blue box the size of the place, from below its lowest point up to the water line
function seaShow(d) {
  seaClear(); if (!d || (d.state !== 'sea' && d.state !== 'mixed') || !V.heights || !V.world) return;
  let lo = Infinity, hi = -Infinity, sum = 0; for (const h of V.heights) { if (h < lo) lo = h; if (h > hi) hi = h; sum += h; }
  const top = d.depth === 'shore' || SEA_UP[d.depth] == null ? sum / V.heights.length : hi + SEA_UP[d.depth], bot = lo - 50, S = V.size;
  sea = new THREE.Mesh(new THREE.BoxGeometry(S, Math.max(1, top - bot), S), new THREE.MeshBasicMaterial({ color: d.depth === 'deep' ? 0x1d4f6b : 0x2f7f95, transparent: true, opacity: d.depth === 'deep' ? 0.5 : 0.36, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  sea.position.set(0, (top + bot) / 2, 0); sea.renderOrder = 5; sea.userData.top = top; V.world.add(sea);
  // standing under the water line, a blue veil round your head, so the whole view reads as under the sea (cards stay clear)
  { const geo = new THREE.SphereGeometry(3, 24, 16), pos = geo.attributes.position, col = new Float32Array(pos.count * 3), hiC = new THREE.Color(d.depth === 'deep' ? 0x1d5f72 : 0x4fb3b8), loC = new THREE.Color(d.depth === 'deep' ? 0x020d14 : 0x06303a), c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) { const t = Math.max(0, Math.min(1, pos.getY(k) / 3 * 0.5 + 0.5)); c.copy(loC).lerp(hiC, t * t); col.set([c.r, c.g, c.b], k * 3); } /* (light from above, dark below: under water, not haze) */
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    veil = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: d.depth === 'deep' ? 0.85 : 0.72, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false })); }
  veil.renderOrder = 19; veil.visible = false; /* (after the sky and the ground, before the labels and cards) */ V.scene.add(veil); }

// the world of then, small: the coastlines (land sandstone-brown on a dark sea) and the spot, then (dot) and now (ring)
function drawMap(g, x, y, w, h) {
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 18); g.clip(); g.fillStyle = '#213038'; g.fillRect(x, y, w, h);
  const X = (lon) => x + ((lon + 180) / 360) * w, Y = (lat) => y + ((90 - lat) / 180) * h;
  if (now.coast && now.coast.length) { g.fillStyle = '#8a7258'; g.strokeStyle = 'rgba(240,235,228,0.35)'; g.lineWidth = 1;
    for (const r of now.coast) { g.beginPath(); r.forEach(([lo, la], i) => { const px = X(lo), py = Y(la); if (i && Math.abs(lo - r[i - 1][0]) > 180) g.moveTo(px, py); else if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); g.fill(); g.stroke(); } }
  else { g.fillStyle = KC.t2; g.font = '500 22px system-ui, -apple-system, sans-serif'; g.textAlign = 'center'; g.fillText(now.errs.coast ? 'Coastlines: ' + now.errs.coast : 'Asking for that time\'s coastlines...', x + w / 2, y + h / 2, w - 20); g.textAlign = 'left'; }
  g.strokeStyle = 'rgba(240,235,228,0.25)'; g.beginPath(); g.moveTo(x, Y(0)); g.lineTo(x + w, Y(0)); g.stroke();
  if (ll) { g.strokeStyle = 'rgba(240,235,228,0.8)'; g.lineWidth = 2; g.beginPath(); g.arc(X(ll.lon), Y(ll.lat), 7, 0, Math.PI * 2); g.stroke(); }
  if (now.then) { g.fillStyle = KC.accent; g.beginPath(); g.arc(X(now.then.lon), Y(now.then.lat), 9, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = '#14110e'; g.stroke(); }
  g.restore(); g.lineWidth = 2; g.strokeStyle = 'rgba(240,235,228,0.3)'; g.beginPath(); g.roundRect(x, y, w, h, 18); g.stroke(); }

function cardDraw() {
  if (!V.scene || !now) return; cardClear();
  // (0.11.0's kit, src/hud-kit.js: the one console look) the big line across, the words left, the map of then right
  const W = 1024, M = 20, H = 640, d = now.deep, a = now.age, then = now.then;
  card = cardMesh(THREE, 1.0, W, H, (k) => { const g = k.g, x = M + k.sp(5), inner = W - 2 * M - k.sp(10), L = 500;
    k.panel(M, M, W - 2 * M, H - 2 * M, {});
    let y = k.header(x, M + k.sp(3.5), inner, { kicker: 'Deep time \u00b7 ' + a.when, title: a.title });
    k.text('display', d ? 'This spot: ' + d.say.charAt(0).toLowerCase() + d.say.slice(1) : now.errs.units ? 'Rock record: ' + now.errs.units : 'Asking the rock record...', x, y + k.lineH('display') / 2, d ? KC.accentHi : KC.t2, { max: inner });
    y += k.lineH('display') + k.sp(2); const top = y;
    const para = (role, t, col) => { if (!t) return; for (const r of k.wrap(role, t, L - k.sp(2), 4)) { k.text(role, r, x, y + k.lineH(role) / 2, col); y += k.lineH(role); } y += k.sp(1); };
    if (d && d.rock) para('label', 'Rock from then: ' + d.rock, KC.white);
    if (d && d.why) para('body', d.why, KC.t2);
    para('body', then ? 'Where it was: ' + latWords(then.lat) + (then.from === 'column' ? ' (the rock column\'s middle, Macrostrat)' : '') + '. Today: ' + latWords(ll.lat).split(',')[0] + '.' : now.errs.point ? 'Where it was: ' + now.errs.point : 'Where it was: asking...', KC.t1);
    if (d && (d.state === 'sea' || d.state === 'mixed')) para('caption', 'The sea is drawn over today\'s ground: a sketch, not the ground of then.', KC.t2);
    const mx = x + L, mw = inner - L, mh = mw / 2; drawMap(g, mx, top, mw, mh);
    k.text('caption', 'Dot: the spot then. Ring: today.', mx, top + mh + k.sp(2), KC.t2, { max: mw });
    const by = H - M - k.sp(13); k.rule(x, by, inner);
    k.source('Rock record: Macrostrat (CC BY 4.0). Plates and coasts: GPlates, PALEOMAP (Scotese).', x, by + k.sp(3), inner);
    k.prompts([[toolsGlyph(), step < AGES.length - 1 ? 'Further back' : 'Today'], ['B', 'Close']], x + inner, by + k.sp(8), 'right', k.sp(4)); }, 1024);
  card.renderOrder = 23; card.userData.a = now.shownA || 0; card.material.opacity = 0;
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z), pitch = Math.max(-30, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 6)) * V.D, o = V.cam ? V.cam.position : new THREE.Vector3();
  if (now.pos) card.position.copy(now.pos); else { card.position.set(o.x - Math.sin(yaw) * Math.cos(pitch) * 1.3, o.y + Math.sin(pitch) * 1.3, o.z - Math.cos(yaw) * Math.cos(pitch) * 1.3); now.pos = card.position.clone(); }
  card.lookAt(o); V.scene.add(card); }

// one use of the tool: the next step back, or back to today after the oldest
function deepTool() {
  if (V.mode !== 'stand' && V.mode !== 'table') { hint('Deep time', 'Open a place first: deep time works on the table or standing.'); return; }
  if (!V.frame) { hint('Deep time', 'This place has no map frame to ask about.'); return; }
  if (step >= AGES.length - 1) { deepClose(); V.pulse('back'); hint('Back to today', 'Deep time closed.'); return; }
  if (step < 0) { const p = V.mode === 'stand' ? V.spot : V.aimed || { x: 0, z: 0 }; at = { x: p.x, z: p.z }; ll = V.frameLatLon(at.x, at.z); site = V.siteKey; }
  step++; const age = AGES[step], my = ++ask; counts.steps++; counts.furthest = Math.max(counts.furthest, age.ma); V.pulse('panel');
  now = { age, deep: null, then: null, coast: null, errs: {}, pos: null }; until = performance.now() + 60000; seaClear(); cardDraw(); V.note('deep time ' + age.ma);
  const key = ll.lat.toFixed(3) + ',' + ll.lon.toFixed(3);
  once(unitsCache, key, unitsUrl(ll.lat, ll.lon)).then((j) => { if (my !== ask) return; const data = j && j.success && Array.isArray(j.success.data) ? j.success.data : [];
    now.deep = deepAt(data, age.ma); counts[now.deep.state === 'mixed' ? 'sea' : now.deep.state === 'unknown' ? 'none' : now.deep.state]++;
    if (!now.then && now.deep.pal && now.errs.point) { now.then = { ...now.deep.pal, from: 'column' }; }
    seaShow(now.deep); cardDraw(); })
    .catch((e) => { if (my !== ask) return; now.errs.units = e.message; counts.errs.push('rock record ' + e.message); cardDraw(); });
  once(pointCache, key.split(',').map((v) => (+v).toFixed(1)).join(',') + '@' + age.ma, pointUrl(ll.lat, ll.lon, age.ma)).then((j) => { if (my !== ask) return; const p = parsePoint(j);
    if (p) { now.then = { ...p, from: 'gplates' }; counts.placed++; } else { now.errs.point = 'this spot\'s plate is not in the model at that time'; if (now.deep && now.deep.pal) now.then = { ...now.deep.pal, from: 'column' }; } cardDraw(); })
    .catch((e) => { if (my !== ask) return; now.errs.point = e.message; counts.errs.push('plates ' + e.message); if (now.deep && now.deep.pal) now.then = { ...now.deep.pal, from: 'column' }; cardDraw(); });
  once(coastCache, String(age.ma), coastUrl(age.ma)).then((j) => { if (my !== ask) return; now.coast = coastRings(j); counts.coasts++; cardDraw(); })
    .catch((e) => { if (my !== ask) return; now.errs.coast = e.message; counts.errs.push('coasts ' + e.message); cardDraw(); });
}

// B, a new place, or leaving the table and standing views: back to today. True when it was open.
function deepClose() { if (step < 0) return false; step = -1; ask++; now = null; until = 0; seaClear(); cardClear(); return true; }

function deepStep(t, dt) {
  if (step >= 0 && ((V.mode !== 'stand' && V.mode !== 'table') || V.siteKey !== site)) { deepClose(); return; }
  if (veil && V.cam) { V.world.updateMatrixWorld(); const wp = sea.getWorldPosition(new THREE.Vector3()), topW = wp.y + (sea.userData.top - sea.position.y) * V.world.scale.y; /* (the water line where the eyes are) */
    const cw = V.cam.getWorldPosition(new THREE.Vector3()); veil.visible = V.mode === 'stand' && cw.y < topW; if (veil.visible) { veil.position.copy(cw); under++; } }
  if (!card) return; const u = card.userData, want = t < until && !V.menuOn && !V.fadeAct;
  u.a = want ? Math.min(1, u.a + dt / 0.22) : Math.max(0, u.a - dt / 0.3); if (now) now.shownA = u.a; card.material.opacity = u.a * u.a * (3 - 2 * u.a); card.visible = u.a > 0; }

const deepCounts = () => ({ on: step >= 0, ma: step >= 0 ? AGES[step].ma : 0, ...counts, state: now && now.deep ? now.deep.state : '', seaDrawn: !!sea, underWater: !!(veil && veil.visible), underFrames: under, seaTop: sea ? Math.round(sea.userData.top) : null, placedNow: !!(now && now.then), coastNow: !!(now && now.coast && now.coast.length), errs: counts.errs.slice(-3) });

export { deepTool, deepClose, deepStep, deepCounts };
