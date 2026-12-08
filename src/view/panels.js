// the panels at your feet: the places, and the way back to the table
// They show when you look more than 50 degrees down, laid out round the way you were facing then, 1.1 m off.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint } from './hud.js';
import { mapColourHint, scanCol, scanColours, scanMapped, scanStart } from './scan.js';
import { compareCard, scanCompared } from './compare-card.js'; /* (0.10.5: scan and compare) */
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
let panels = [];
// (0.6.5) one icon set with the page (Lucide shapes on a 24 grid), drawn with Path2D, which works in a worker
const PICON = { mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v3', locate: 'M12 2v3M12 19v3M2 12h3M19 12h3M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14ZM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5Z',
  back: 'M10 6l-6 6 6 6M4 12h16', move: 'M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10ZM12 8.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5Z',
  layers: 'M12 3l9 5-9 5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5', scan: 'M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5M12 12v10', mountain: 'M3 19l6-11 4 6 2.5-3.5L21 19Z', check: 'M5 12.5l4.5 4.5L19 7.5', sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01', cloud: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z', globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z' };
function drawIcon(g, name, cx, cy, size, color, width = 1.75) { g.save(); g.translate(cx - size / 2, cy - size / 2); g.scale(size / 24, size / 24); g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.stroke(new Path2D(PICON[name])); g.restore(); }
function textPanel(lines, wide, tall, opts = {}) {
  // (0.5.1) the first line is the title; the rest wrap to the panel's width rather than being squeezed, and with
  // opts.wrap the panel grows to fit them. (0.6.5) Glass like the page: lit along the top edge, shaded below; an
  // optional icon on the left with the words beside it; aimed at, a blue outline (not a fill, which flickers at the
  // lens edge); picked, a blue fill; opts.sel, a blue tick for the place you are at.
  const px = 512, big = opts.big || 46, small = opts.small || 30, fontOf = (q) => (q === 0 ? '600 ' + big : '500 ' + small) + 'px system-ui, -apple-system, sans-serif';
  const ix = opts.icon ? 116 : 0, maxW = opts.icon ? (opts.sel ? 316 : 372) : px - 56;
  const meas = new OffscreenCanvas(8, 8).getContext('2d'), rows = [];
  lines.forEach((l, q) => { if (q === 0) { rows.push([l, 0]); return; } meas.font = fontOf(1); let cur = '';
    for (const w of String(l).split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && meas.measureText(t).width > maxW) { rows.push([cur, 1]); cur = w; } else cur = t; } if (cur) rows.push([cur, 1]); });
  const lh = (k) => (k ? small * 1.22 : big * 1.18), textH = rows.reduce((a, r) => a + lh(r[1]), 0);
  if (opts.wrap) tall = (wide * (textH + 40)) / px;
  const c = new OffscreenCanvas(px, Math.round((px * tall) / wide)), g = c.getContext('2d');
  const draw = (lit) => { const W = c.width, H = c.height, r = 36, picked = lit === 'picked'; g.clearRect(0, 0, W, H);
    const fill = g.createLinearGradient(0, 0, 0, H);
    if (picked) { fill.addColorStop(0, 'rgba(226,173,126,0.97)'); fill.addColorStop(1, 'rgba(168,105,58,0.97)'); }
    else if (lit) { fill.addColorStop(0, 'rgba(84,70,56,0.98)'); fill.addColorStop(1, 'rgba(44,37,30,0.98)'); }
    else if (opts.alert) { fill.addColorStop(0, 'rgba(196,84,52,0.96)'); fill.addColorStop(1, 'rgba(122,40,22,0.96)'); } /* (0.7.2: ember, for a weather alert) */
    else { fill.addColorStop(0, opts.bg ? 'rgba(52,44,36,0.92)' : 'rgba(64,54,44,0.94)'); fill.addColorStop(1, opts.bg ? 'rgba(20,17,14,0.9)' : 'rgba(28,24,20,0.94)'); }
    g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, r); g.fillStyle = fill; g.fill();
    const shine = g.createLinearGradient(0, 0, 0, H * 0.5); shine.addColorStop(0, 'rgba(255,255,255,0.10)'); shine.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = shine; g.fill(); /* (the glass's sheen) */
    const edge = g.createLinearGradient(0, 0, 0, H); edge.addColorStop(0, 'rgba(255,255,255,0.38)'); edge.addColorStop(0.5, 'rgba(255,255,255,0.10)'); edge.addColorStop(1, 'rgba(255,255,255,0.06)');
    g.lineWidth = lit && !picked ? 6 : 2.5; g.strokeStyle = lit && !picked ? '#c9854a' : edge; g.beginPath(); g.roundRect(lit && !picked ? 6 : 5, lit && !picked ? 6 : 5, W - (lit && !picked ? 12 : 10), H - (lit && !picked ? 12 : 10), r - 2); g.stroke();
    const ink = picked ? '#1c1008' : null;
    if (opts.icon) drawIcon(g, opts.icon, 64, H / 2, 64, ink || (lit ? '#ffffff' : '#b8afa4'), 1.75);
    if (opts.sel) { g.beginPath(); g.arc(462, H / 2, 22, 0, Math.PI * 2); g.fillStyle = picked ? '#1c1008' : '#c9854a'; g.fill(); drawIcon(g, 'check', 462, H / 2, 28, picked ? '#c9854a' : '#1c1008', 3); }
    g.textAlign = opts.icon ? 'left' : 'center'; g.textBaseline = 'middle'; let y = (H - textH) / 2;
    for (const [l, k] of rows) { g.fillStyle = ink || (k === 0 ? (lit ? '#ffffff' : '#f0ebe4') : opts.sel ? '#c9854a' : '#d9d1c7'); g.font = fontOf(k); y += lh(k) / 2; g.fillText(l, opts.icon ? ix : W / 2, y, opts.icon ? maxW : W - 40); y += lh(k) / 2; }
    tex.needsUpdate = true; };
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 20; draw(false); m.userData.draw = draw; m.userData.lit = false; return m;
}
const menu = new THREE.Group();
function makePanels() {
  for (const p of panels) { menu.remove(p); p.geometry.dispose(); p.material.map.dispose(); p.material.dispose(); } panels = [];
  const items = [];
  if (V.geo && !(V.siteKey === 'here' && V.following)) items.push({ icon: 'locate', lines: ['Where I am', 'Within ' + Math.round(V.geo.acc) + ' m'], act: () => V.blink(() => { if (V.siteKey === 'here' && V.here && Math.hypot(V.hereXZ(V.geo.lat, V.geo.lon).x, V.hereXZ(V.geo.lat, V.geo.lon).z) < V.here.size * 0.35) V.standHere(); else return V.loadSite('here').catch((e) => { self.postMessage({ error: e.message }); hint('Where you are', e.message); }); }, 'Where you are') });
  // (0.8.15) one pick: A (or a pinch) always does what the ring is on, so there is no pick mode to set here. Detail is
  // the controller's X; with hands, standing, it is this tile, round where you stand. Rocks are named wherever you go.
  if (V.ctl.with !== 'pad' && V.mode === 'stand') items.push({ icon: 'layers', lines: ['Build detail', 'Round where you stand'], act: () => { if (V.building) return; hint('Building detail', 'Fetching the elevation round where you stand...'); V.buildPatch(V.spot.x, V.spot.z); } });
  items.push({ icon: 'sun', lines: ['Look', V.looks.label(V.looks.now)], act: () => { const n = V.looks.names[(V.looks.names.indexOf(V.looks.now) + 1) % V.looks.names.length]; V.looks.apply(n); V.looks.setMode(V.looks.mode, V.cam.far, V.scene.background); self.postMessage({ saveLook: n }); makePanels(); } }); /* (0.7.1: the looks, src/looks.js; each pick, the next) */
  if (V.arkit && V.arkit.lidar && V.mode !== 'scan') items.push({ icon: 'scan', lines: ['Scan with LiDAR', 'What is round you'], act: () => V.blink(scanStart) });
  if (V.mode === 'model' && (scanMapped() || scanCompared())) { const order = ['cam'].concat(scanCompared() ? ['change'] : [], scanMapped() ? ['map'] : []);
    items.push({ icon: 'layers', lines: ['Colours', { cam: 'From the camera', map: 'Against the map', change: 'What changed' }[scanCol]], act: () => { const nx = order[(order.indexOf(scanCol) + 1) % order.length]; scanColours(nx); makePanels(); if (nx === 'change') compareCard(); else mapColourHint(); } }); }
  if (V.mode === 'globe') { const L = V.globe.layerNow(); items.push({ icon: 'layers', lines: ['Globe map', L ? L.label : ''], act: () => V.globeLayer() }); items.push({ icon: 'back', lines: ['Back to ' + (V.site ? V.site.name.split(',')[0] : 'the table')], act: () => V.blink(() => { V.setMode('table'); makePanels(); }) }); }
  if (V.mode === 'model') items.push({ icon: 'back', lines: ['Back to the terrain'], act: () => { V.setMode('table'); makePanels(); hint(V.site.name, 'Look at a spot and pinch to stand there.'); } });
  if (V.mode === 'stand') items.push({ icon: 'back', lines: ['Back to the table'], act: () => { V.setMode('table'); makePanels(); hint(V.site.name, 'Look at a spot and pinch to stand there.'); } });
  if (V.wxQuiet) items.push({ icon: 'cloud', lines: ['Weather', V.wxQuiet.short || V.wxQuiet.title], act: () => { hint(V.wxQuiet.title, V.wxQuiet.line); } }); /* (0.8.9: calm weather waits here; a pick shows the full line) */
  for (const [k, s] of Object.entries(V.SITES)) items.push({ icon: 'mountain', sel: k === V.siteKey, lines: [s.name.split(',')[0], k === V.siteKey ? 'Here now' : (s.name.split(',')[1] || '').trim()], act: () => { if (k !== V.siteKey) V.blink(() => V.loadSite(k).catch((e) => self.postMessage({ error: e.message })), s.name.split(',')[0]); } });
  if (V.mode !== 'globe' && V.mode !== 'scan') items.push({ icon: 'globe', lines: ['Earth', 'Spin it, pick a spot'], act: () => V.openGlobe() }); /* (0.10.0: last, after the places, so the rows above stay where they were) */
  items.forEach((it, q) => { const p = textPanel(it.lines, 0.34, 0.16, { big: 46, small: 34, icon: it.icon, sel: it.sel }); p.userData.act = it.act; p.userData.title = it.lines[0]; p.userData.row = Math.floor(q / 3); p.userData.col = q % 3; p.userData.inRow = Math.min(3, items.length - p.userData.row * 3); panels.push(p); menu.add(p); });
  placeMenu();
}
// (0.5.1) at most three a row, laid on one flat board square to your look 56 degrees down, 1.05 m off: 37 cm apart
// across (about 20 degrees each side at most) and 18 cm between rows, so nothing sits out at the lens edge, and all
// face the same way, so their words stay level; (0.7.0) round where the head is, which moves in the iPhone app
const mDir = new THREE.Vector3(), mX = new THREE.Vector3(), mY = new THREE.Vector3(), mE = new THREE.Euler();
function placeMenu() { const o = V.cam ? V.cam.position : V.UP.clone().setY(0), r = 1.05, rows = Math.ceil(panels.length / 3);
  mE.set(-56 * V.D, V.menuYaw * V.D, 0, 'YXZ'); mDir.set(0, 0, -1).applyEuler(mE); mX.set(1, 0, 0).applyEuler(mE); mY.set(0, 1, 0).applyEuler(mE);
  for (const p of panels) { const u = p.userData, ox = (u.col - (u.inRow - 1) / 2) * 0.37, oy = ((rows - 1) / 2 - u.row) * 0.18;
    p.position.copy(mDir).multiplyScalar(r).add(o).addScaledVector(mX, ox).addScaledVector(mY, oy); p.rotation.copy(mE); } }
const fwd = new THREE.Vector3(); const plane = new THREE.Plane(), hitP = new THREE.Vector3(), lp = new THREE.Vector3(), r3 = new THREE.Ray();
function panelHit() { if (!V.menuOn) return null; r3.set(V.rayO, V.rayD); let best = null, bt = 1e9;
  for (const p of panels) { p.updateMatrixWorld(); plane.setFromNormalAndCoplanarPoint(fwd.set(0, 0, 1).applyQuaternion(p.quaternion), p.position); if (!r3.intersectPlane(plane, hitP)) continue;
    lp.copy(hitP); p.worldToLocal(lp); const g = p.geometry.parameters; if (Math.abs(lp.x) <= g.width / 2 && Math.abs(lp.y) <= g.height / 2) { const t = hitP.distanceTo(V.rayO); if (t < bt) { bt = t; best = p; } } }
  return best; }

export { makePanels, fwd, textPanel, menu, placeMenu, panels, panelHit, lp };
