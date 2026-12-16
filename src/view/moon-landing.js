// (Moon landing, easy mode) Tools ring: Moon landing. You ride the Apollo 11 lunar module (assets/models/lm5.glb, true size) down
// over the Moon, seen from behind and above. The autopilot (src/lander.js) flies the approach (P64); at the last part (P66) you
// fly: the triggers change the way down in 0.3 m/s clicks (right: slower, left: faster), the left stick leans it (at most 15
// degrees; let go and it holds still over the ground), the engine stays automatic. Time runs at real speed, from the approach
// (about 507 s after the start of the burn, worked out at once on starting), so it takes a few minutes.
// The Moon is one big sphere with the atlas's colour picture (assets/moon/colour.jpg); near the ground a speckled patch under
// you gives the sense of height and speed (the picture is far too coarse to show it). A small card holds the figures.
// The Moon site's own numbers are public (Apollo 11 landed at Tranquility Base); no place on Earth is named or used here.
// Nothing to hear: no sound. (A part of the view's thread, src/draw-worker.js, which imports it; it needs from there only what is
// passed to mlStart.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { glbMesh } from '../glb-mesh.js';
import { lander, MOON_R } from '../lander.js';
import { cardMesh, C, fadeStep } from '../hud-kit.js';

const D = Math.PI / 180, MODEL = new URL('../../assets/models/lm5.glb', import.meta.url), SPEC = new URL('../../assets/models/lm5.json', import.meta.url), MOON = new URL('../../assets/moon/', import.meta.url);
const AHEAD = [0, -2.5, -16]; /* (the lander, from the eye: 16 m ahead, 2.5 m below: you are behind it and a little above) */
const PROBE = 1.73; /* (the contact probes hang this far under the lander's reference point: lander.js contactProbe) */
// Apollo 11's landing spot on the Moon (public: NASA), at the Sea of Tranquility: latitude, longitude east
const SITE = [0.674, 23.473]; /* location-scan: public place */
const ST = { loaded: false, err: '', tris: 0, starts: 0, ms: 0, landed: 0, crashed: 0 };
let rig = null, ship = null, flame = null, moon = null, patch = null, card = null, spec = null, lm = null, loading = null, on = false, hintFn = () => {}, cam = null, scene = null;
let speed = 1, acc = 0, rate = -2, tilt = 0, prevThr = [0, 0], holdT = [0, 0], shown = '', fade = { a: 0 }, cardT = 0, sinceClick = 0;

// the model, the spec, the Moon's picture, fetched once
export function mlLoad() {
  if (loading) return loading; const t0 = performance.now();
  loading = Promise.all([
    fetch(MODEL).then((r) => { if (!r.ok) throw new Error('the lander model ' + r.status); return r.arrayBuffer(); }),
    fetch(SPEC).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(new URL('moon.json', MOON)).then((r) => r.json()).then((p) => fetch(new URL(p.layers[0].pic, MOON))).then((r) => { if (!r.ok) throw new Error('the Moon picture ' + r.status); return r.blob(); })
      .then((b) => createImageBitmap(b, { imageOrientation: 'flipY' })).catch(() => null),
  ]).then(([buf, s, bmp]) => { spec = s; build(glbMesh(buf), bmp); ST.loaded = true; ST.ms = Math.round(performance.now() - t0); })
    .catch((e) => { ST.err = (e && e.message) || String(e); });
  return loading;
}
const LIN = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

function speckle() { // a tile of grey dust, small rocks and craters, made here (repeats; no pictures to fetch)
  const S = 256, c = new OffscreenCanvas(S, S), g = c.getContext('2d'); g.fillStyle = '#8a857e'; g.fillRect(0, 0, S, S); let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const dot = (x, y, r, col) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.fillStyle = col; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 6.2832); g.fill(); } };
  for (let i = 0; i < 900; i++) dot(rnd() * S, rnd() * S, 0.6 + rnd() * 2.2, rnd() < 0.5 ? 'rgba(60,57,53,0.55)' : 'rgba(190,186,178,0.5)');
  for (let i = 0; i < 22; i++) { const x = rnd() * S, y = rnd() * S, r = 5 + rnd() * 14; dot(x, y, r, 'rgba(70,66,62,0.45)'); dot(x - r * 0.12, y - r * 0.12, r * 0.8, 'rgba(120,116,110,0.8)'); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(50, 50); return t;
}

function build(m, bmp) {
  const g = new THREE.BufferGeometry(), n = m.pos.length / 3, c = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) c[i] = LIN(m.col[(i / 3 | 0) * 4 + (i % 3)]);
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  if (m.nrm) g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3)); else g.computeVertexNormals(); ST.tris = m.tris;
  rig = new THREE.Group(); rig.visible = false;
  // the lander turns about its reference point (PROBE above its lowest point); the sun and sky do not turn with it
  const sun = new THREE.DirectionalLight(0xfff6ea, 3.0); sun.position.set(-0.4, 0.8, 0.8).multiplyScalar(100); rig.add(sun, sun.target, new THREE.HemisphereLight(0xb8bcc4, 0x4a4640, 1.4));
  ship = new THREE.Group(); const body = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.12, roughness: 0.5 })); body.position.y = -PROBE; body.frustumCulled = false; ship.add(body); rig.add(ship);
  // the descent engine's flame, grown with the throttle (little to see in daylight on the real one; here it shows the throttle)
  flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  flame.geometry.translate(0, 0.5, 0); flame.position.y = -PROBE + 1.0; flame.rotation.x = Math.PI; ship.add(flame); /* (the point down, away from the engine bell) */
  // the Moon: one sphere, the picture on it, drawn first and without depth (it is only ever behind everything)
  const tex = bmp ? new THREE.Texture(bmp) : null; if (tex) { tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; }
  moon = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.MeshBasicMaterial({ map: tex, color: tex ? 0xffffff : 0x8a857e, fog: false, depthTest: false, depthWrite: false })); moon.scale.setScalar(MOON_R); moon.renderOrder = -10; moon.frustumCulled = false; moon.visible = false;
  // the ground close under you: a round patch, clear at its edge
  const RP = 3000, rings = 8, segs = 40, pos = [], col = [], uv = [], idx = [];
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= segs; s++) { const a = (s / segs) * 6.2832, d = (r / rings) * RP, x = Math.cos(a) * d, z = Math.sin(a) * d; pos.push(x, 0, z); uv.push(x / RP, -z / RP); const al = r / rings < 0.45 ? 1 : 1 - ((r / rings - 0.45) / 0.55); col.push(1, 1, 1, Math.max(0, al * al)); }
  for (let r = 0; r < rings; r++) for (let s = 0; s < segs; s++) { const a = r * (segs + 1) + s, b = a + segs + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx);
  patch = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: speckle(), vertexColors: true, transparent: true, depthWrite: false, depthTest: false, fog: false })); patch.renderOrder = -9; patch.frustumCulled = false; patch.visible = false;
  // orient the Moon so its landing spot lies under the lander's touchdown and east runs the way you travel (-z)
  const lat = SITE[0] * D, p = (SITE[1] + 180) * D, v = new THREE.Vector3(-Math.cos(p) * Math.cos(lat), Math.sin(lat), Math.sin(p) * Math.cos(lat)).normalize();
  const e = new THREE.Vector3(Math.sin(p), 0, Math.cos(p)).normalize(), zb = e.clone().negate(), xb = new THREE.Vector3().crossVectors(v, zb);
  moon.userData.base = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xb, v, zb)).invert();
  scene.add(moon, patch, rig);
}

const fmt = (v, d = 0) => (Math.abs(v) < 0.05 && d ? 0 : v).toFixed(d);
const PHASE = { P63: 'Braking', P64: 'Approach', P66: 'You fly: land it', down: '' };
function paint(key, lines) {
  shown = key; card.userData.repaint((k, W, H) => { const bad = lines.bad;
    k.panel(8, 8, W - 16, H - 16, { tone: bad ? 'alert' : 'base' });
    k.text('kicker', lines.kicker, 40, 46, bad ? C.white : C.accentHi); k.text('title', lines.title, 40, 92, C.white, { max: W - 80 });
    lines.stats.forEach(([v, u, l], i) => { const cx = 40 + i * ((W - 80) / 4); k.value(v, u, cx, 156, 'numeral', bad ? C.white : C.t1); k.text('caption', l, cx, 196, bad ? '#ffe3d9' : C.t2); });
    k.text('caption', lines.foot, 40, H - 40, bad ? '#ffe3d9' : C.t2, { max: W - 80 }); }); }

// begin: build it if need be, work out the burn up to the approach, put the Moon under you
export function mlStart(o) {
  cam = o.cam; scene = o.scene; hintFn = o.hint || hintFn; on = true; ST.starts++; lm = null; rate = -2; tilt = 0; acc = 0; sinceClick = 0; prevThr = [0, 0]; fade.a = 0; shown = '';
  const ready = () => { if (!on || lm) return; if (!ST.loaded) { hintFn('Moon landing', ST.err || 'The lunar module and the Moon are loading...'); return; }
    lm = lander(spec); lm.startApproach(); lm.pilot = { rate, tilt: 0 }; mlShow(true); };
  if (!card) { card = cardMesh(THREE, 0.62, 640, 260, () => {}); card.position.set(0, 0.5, -1.3); card.renderOrder = 60; card.visible = false; card.material.opacity = 0; cam.add(card); }
  if (ST.loaded) { ready(); } else { scene = o.scene; mlLoad().then(ready); }
  hintFn('Moon landing', 'The autopilot brings you in. For the last part you fly: triggers change the way down, left stick leans. B: leave.');
}
function mlShow(v) { if (!rig) return; rig.visible = moon.visible = patch.visible = v; }
export function mlEnd() { on = false; lm = null; mlShow(false); if (card) { card.visible = false; card.material.opacity = 0; } }
export const mlOn = () => on;
export const mlSpeed = (n) => { speed = Math.max(0, Math.min(60, +n || 1)); };

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0);
// each picture: dt seconds, the left stick { x, y }, the triggers held [left, right]
export function mlStep(dt, walk, thr) {
  if (!on) return; if (!lm) { if (ST.loaded) { lm = lander(spec); lm.startApproach(); lm.pilot = { rate, tilt: 0 }; mlShow(true); } else return; }
  // the triggers: a click is 0.3 m/s (held, one more every 0.3 s after the first half second)
  sinceClick += dt;
  for (const i of [0, 1]) { const down = (thr && thr[i] > 0.5) ? 1 : 0, was = prevThr[i]; prevThr[i] = down; let click = false;
    if (down && !was) { click = true; holdT[i] = 0; } else if (down) { holdT[i] += dt; if (holdT[i] > 0.5) { holdT[i] -= 0.3; click = true; } }
    if (click) rate = Math.max(-4, Math.min(-0.3, rate + (i === 1 ? 0.3 : -0.3))); }
  tilt = Math.max(-1, Math.min(1, (walk && walk.y) || 0)) * 15 * D; /* (forward on the stick leans forward) */
  lm.pilot = { rate, tilt };
  acc = Math.min(acc + dt * speed, 5); while (acc >= 0.05) { acc -= 0.05; lm.step(0.05); }
  // the picture: you stay put, the lander turns, the Moon runs under it
  const p = cam.position; rig.position.set(p.x + AHEAD[0], p.y + AHEAD[1], p.z + AHEAD[2]); ship.rotation.x = lm.pitch;
  flame.scale.set(1, 0.4 + 7 * lm.throttle, 1); flame.material.opacity = lm.phase === 'down' ? 0 : 0.15 + 0.5 * lm.throttle;
  const h = lm.h, cy = rig.position.y - h; moon.position.set(rig.position.x, cy - MOON_R, rig.position.z);
  moon.quaternion.copy(qa.setFromAxisAngle(ax, lm.x / MOON_R)).multiply(moon.userData.base);
  patch.position.set(rig.position.x, cy, rig.position.z); patch.material.opacity = Math.max(0, Math.min(1, 1 - (h - 1500) / 3000)); patch.visible = patch.material.opacity > 0.01;
  patch.material.map.offset.set(0, (lm.x / 60) % 1); /* (the speckle runs back as you go on: one tile is 60 m) */
  // the card
  const done = lm.phase === 'down', bad = done && lm.crashed, key = [lm.phase, Math.round(lm.h), Math.round(lm.vh * 10), Math.round(lm.vx * 10), Math.round(lm.fuel / lm.fig.fuelPdi * 100), done].join('|');
  cardT += dt; if (key !== shown && (cardT > 0.2 || done)) { cardT = 0; const fuel = Math.max(0, lm.fuel / lm.fig.fuelPdi * 100);
    paint(key, { bad, kicker: done ? (bad ? 'Crashed' : 'Landed') : 'Moon landing', title: done ? (bad ? 'Too hard: crashed' : 'Landed gently') : PHASE[lm.phase] || lm.phase,
      stats: [[fmt(Math.max(0, lm.h - PROBE), lm.h < 20 ? 1 : 0), 'm', 'Height'], [fmt(-lm.vh, 1), 'm/s', 'Down'], [fmt(lm.vx, 1), 'm/s', 'Along'], [fmt(fuel, 0), '%', 'Fuel']],
      foot: done ? 'Touchdown: ' + fmt(-lm.vh, 1) + ' m/s down, ' + fmt(Math.abs(lm.vx), 1) + ' m/s along. B: leave.' : lm.phase === 'P66' ? 'Way down ' + fmt(-rate, 1) + ' m/s wanted: right trigger slower, left faster, stick leans.' : 'The autopilot is flying.' });
    if (done && !lm.counted) { lm.counted = true; if (lm.crashed) ST.crashed++; else ST.landed++; } }
  const a = fadeStep(fade, true, dt); card.visible = a > 0.001; card.material.opacity = a;
}
export function mlStats() {
  return { on, loaded: ST.loaded, err: ST.err, tris: ST.tris, ms: ST.ms, starts: ST.starts, phase: lm ? lm.phase : '', t: lm ? Math.round(lm.t) : 0, h: lm ? Math.round(lm.h * 10) / 10 : null, vh: lm ? Math.round(lm.vh * 100) / 100 : null, vx: lm ? Math.round(lm.vx * 100) / 100 : null,
    fuelPct: lm ? Math.round(lm.fuel / lm.fig.fuelPdi * 100) : null, rate: Math.round(rate * 10) / 10, tiltDeg: Math.round(tilt / D), landed: !!(lm && lm.landed), crashed: !!(lm && lm.crashed), speed, landedN: ST.landed, crashedN: ST.crashed, card: card ? card.visible : false };
}
