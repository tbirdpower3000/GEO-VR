// (0.9.9) Under the ground: "see into the ground you are standing on". Saying "Geo, underground" cuts a
// square hole in the ground where the ring is and shows its walls going down: the rock layers under that spot, the
// depth below sea level, and the earthquakes inside it as dots at their true depth (the quake layer draws those; the
// hole lets you see them where they are). Again closes it.
// - The layers are Macrostrat's rock column for the spot (macrostrat.org, CC BY 4.0): the units under it, youngest at
//   the top, each drawn as thick as the column says (the middle of its least and greatest thickness). Where the column
//   ends the wall says the deeper rock is not mapped. With no column (offline, or none for that spot), the walls show
//   only depths and quakes and say so.
// - The layers are drawn level unless a strike and dip was measured (a LiDAR scan pinched on a rock face, this run):
//   then they lean that way, and the wall says it is your measurement carried down, a guess.
// - The hole is made by leaving the ground's own triangles out inside the square (src/lod.js), so the ground's shader
//   costs nothing more; the walls are five flat pieces with one picture each, drawn once when the hole opens.
//   const un = makeUnder(THREE, { scene, world, hAt })
//   un.open({ cx, cz, cell, base, quakes, dip, northYaw }) -> the box { x0, x1, z0, z1, top, bottom, depthM }
//   un.setColumn(col)   col: { units: [{ name, lith, age, thick, color }], from, err } (from parseColumn)
//   un.inside(x, z)     is the spot in the hole (the ground left out there)
//   un.close(); un.update(cam); un.counts()
import { label, drop } from './standing.js';

const ROCK = '#6f675e', DEEP = '#4d463e', CHALK = '#F0EBE4', MUTED = '#B8AFA4', ACCENT = '#C9854A';
import { kit, C as KC, FAMILY } from './hud-kit.js';
const FONT = (w, px) => w + ' ' + px + 'px ' + FAMILY;
// (0.11.0) a word on the wall on a small dark pill (the kit's look), so it reads over any rock colour
function pill(g, text, x, y, px, color, align = 'center', maxW = 9999) { g.font = FONT(600, px); const w = Math.min(maxW, g.measureText(text).width), h = px * 1.45, x0 = align === 'center' ? x - w / 2 - px * 0.5 : x;
  g.fillStyle = 'rgba(20,17,14,0.72)'; g.beginPath(); g.roundRect(x0, y - h / 2, w + px, h, h / 2); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, x0 + px * 0.5, y + 1, maxW); }

// Macrostrat's /units answer made into a column, top to bottom. Units of the same age side by side (two sections of
// one column) are kept once: the first that starts below the one before it.
// A column covers a wide area, and its top is the youngest rock anywhere in it: at the Grand Canyon's rim it began with
// Grand Staircase rocks that are not there (the RTX 3060 run, 7 Dec). So the column starts at the rock Macrostrat's map
// shows at the spot (surf, the first unit of /geologic_units/map): from the column unit the map names, else from the
// first unit not wholly younger than it. Where the map's rock is not in the column at all (Yosemite's granite), it is
// put on top, its thickness a guess.
// natural colours by rock type (the coordinator's call, 8 Dec: Macrostrat's map colours made Yosemite's granite grass
// green); Macrostrat's own colour only for a type not listed here
const NATURAL = [[/granit|granodior|tonalit|plutonic|intrusive/, '#c9b8ac'], [/basalt|gabbro|diabase/, '#4a4744'], [/andesit|dacit|volcanic|tuff|lava|rhyolit/, '#8a7a70'],
  [/limestone|dolomit|dolostone|carbonate|chalk/, '#d8cfb8'], [/sandstone|quartzite|arenite/, '#c4986a'], [/conglomerat|breccia/, '#a58a6e'], [/shale|mudstone|siltstone|argillit|claystone/, '#8c7466'],
  [/slate|phyllite|schist/, '#6e6a68'], [/gneiss|migmatit/, '#9a8f88'], [/marble/, '#e4ded4'], [/alluvi|sand|gravel|till|unconsolidated|deposit/, '#b5a68f'], [/coal/, '#2f2b28'], [/evaporit|gypsum|salt/, '#e8e2da']];
const natural = (lith, macro) => { const t = String(lith || '').toLowerCase(); for (const [re, c] of NATURAL) if (re.test(t)) return c; return /^#[0-9a-f]{6}$/i.test(macro || '') ? macro : ROCK; };
const lithOf = (s) => { const t = String(s || ''), m = /Major:\{([^}]*)\}/.exec(t); return (m ? m[1] : t.replace(/[{}]|Major:|Minor:/g, '')).split(',')[0].trim().slice(0, 30); };
export function parseColumn(j, surf) {
  const data = j && j.success && Array.isArray(j.success.data) ? j.success.data : [];
  let us = data.filter((u) => u && u.t_age != null && u.b_age != null).sort((a, b) => a.t_age - b.t_age || a.b_age - b.b_age); const out = [];
  const st = surf && surf.t_age != null && !isNaN(+surf.t_age) ? +surf.t_age : null, sb = surf && surf.b_age != null && !isNaN(+surf.b_age) ? +surf.b_age : null;
  if (st != null) { const ids = Array.isArray(surf.macro_units) ? surf.macro_units.map(Number) : [], k = ids.length ? us.findIndex((u) => ids.includes(+u.unit_id)) : -1;
    us = k >= 0 ? us.slice(k) : us.filter((u) => +u.b_age > st + 0.01);
    if (sb != null && k < 0 && (!us.length || +us[0].t_age >= sb)) { const when = surf.b_int_name && surf.t_int_name && surf.b_int_name !== surf.t_int_name ? surf.b_int_name + ' to ' + surf.t_int_name : surf.b_int_name || surf.t_int_name || surf.best_int_name || '';
      out.push({ name: String(surf.name || surf.strat_name || 'Rock at the surface').slice(0, 48), lith: lithOf(surf.lith), age: when, thick: 1000, guessed: true, color: natural(lithOf(surf.lith) + ' ' + (surf.name || ''), surf.color), fromMap: true }); } }
  let last = null;
  for (const u of us) { if (last && u.t_age < last.b_age - 0.01) continue; last = u;
    const lo = +u.min_thick || 0, hi = +u.max_thick || 0, thick = hi > 0 ? (lo + hi) / 2 : 0;
    const liths = Array.isArray(u.lith) ? u.lith.slice().sort((a, b) => (b.prop || 0) - (a.prop || 0)) : [];
    const when = u.b_int_name && u.t_int_name && u.b_int_name !== u.t_int_name ? u.b_int_name + ' to ' + u.t_int_name : u.b_int_name || u.t_int_name || '';
    out.push({ name: String(u.strat_name_long || u.unit_name || 'Unnamed unit').slice(0, 48), lith: liths[0] && liths[0].name ? String(liths[0].name) : '', age: when,
      thick: thick > 0 ? thick : 40, guessed: !(thick > 0), color: natural(liths[0] && liths[0].name, u.color) });
    if (out.length >= 40) break; }
  return out;
}

export function makeUnder(THREE, { scene, world, hAt }) {
  const group = new THREE.Group(); group.visible = false; world.add(group);
  let tagA = 0, box = null, walls = [], floor = null, tag = null, col = null, dip = null, quakesIn = 0, opens = 0, northYaw = 0;
  const wp = new THREE.Vector3(), cp = new THREE.Vector3(), up = new THREE.Vector3();

  function clear() { for (const w of walls) { group.remove(w); w.geometry.dispose(); w.material.map.dispose(); w.material.dispose(); } walls = [];
    if (floor) { group.remove(floor); floor.geometry.dispose(); floor.material.map.dispose(); floor.material.dispose(); floor = null; } tagA = tag ? tag.userData.a : 0; drop(tag); tag = null; }

  // a layer boundary's height at a spot: level, or leaning down toward the measured dip direction
  const lean = (x, z) => { if (!dip || !dip.dip) return 0; const b = (dip.dipDir || 0) * Math.PI / 180, t = Math.tan(Math.min(80, dip.dip) * Math.PI / 180);
    return -t * ((x - (box.x0 + box.x1) / 2) * Math.sin(b) - (z - (box.z0 + box.z1) / 2) * Math.cos(b)); }

  // one wall's picture: the layers, sea level and every kilometre below it, the credit at the foot
  function paintWall(g, W, H, P0, P1) {
    const Y = (y) => ((box.texTop - y) / (box.texTop - box.bottom)) * H;
    g.fillStyle = DEEP; g.fillRect(0, 0, W, H);
    if (col && col.units.length) { let d = 0;
      col.units.forEach((u, k) => { const t0 = d, t1 = d + u.thick; d = t1;
        const ya = [P0, P1].map((p) => (k === 0 ? 0 : Y(box.top0 - t0 + lean(p.x, p.z)))), yb = [P0, P1].map((p) => Y(box.top0 - t1 + lean(p.x, p.z)));
        g.beginPath(); g.moveTo(0, ya[0]); g.lineTo(W, ya[1]); g.lineTo(W, yb[1]); g.lineTo(0, yb[0]); g.closePath(); g.fillStyle = u.color; g.fill();
        g.strokeStyle = 'rgba(20,17,14,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, yb[0]); g.lineTo(W, yb[1]); g.stroke();
        const tall0 = Math.min(yb[0] - ya[0], yb[1] - ya[1]), mid = tall0 > 300 ? (ya[0] + ya[1]) / 2 + 60 : (ya[0] + ya[1] + yb[0] + yb[1]) / 4 /* (a tall layer's name just under its top, where you look first, not far down the wall) */, tall = Math.min(yb[0] - ya[0], yb[1] - ya[1]);
        if (tall > 30) pill(g, u.name + (u.lith ? ', ' + u.lith : ''), W / 2, mid, Math.min(28, Math.max(18, tall * 0.4)), CHALK, 'center', W - 140); });
      // below the column: not mapped
      const yz = [P0, P1].map((p) => Y(box.top0 - d + lean(p.x, p.z)));
      g.save(); g.beginPath(); g.moveTo(0, yz[0]); g.lineTo(W, yz[1]); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.clip(); g.fillStyle = DEEP; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(184,175,164,0.3)'; g.lineWidth = 3; for (let x = -H; x < W; x += 36) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke(); } g.restore();
      const yn = Math.max(yz[0], yz[1]) + 40; if (yn < H - 60) pill(g, 'Deeper rock: not in the column', W / 2, yn, 22, MUTED); }
    else { g.strokeStyle = 'rgba(184,175,164,0.18)'; g.lineWidth = 3; for (let x = -H; x < W; x += 36) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke(); }
      pill(g, col && col.err ? 'Rock layers: ' + col.err : col ? 'No rock column for this spot' : 'Asking for the rock column...', W / 2, Y(box.top0) + 60, 22, MUTED, 'center', W - 60); }
    // sea level, and every kilometre under it
    // (0.11.0) a depth ruler down the left edge, like an instrument's: a tick every 250 m, a longer one and a figure each km
    g.fillStyle = 'rgba(20,17,14,0.45)'; g.fillRect(0, 0, 10, H);
    for (let m = 0; m <= box.depthM; m += 250) { const y = Y(-box.base - m); if (y < 4 || y > H - 4) continue; const km = m % 1000 === 0; g.fillStyle = km ? CHALK : 'rgba(240,235,228,0.6)'; g.fillRect(0, y - (km ? 1.5 : 1), km ? 26 : 14, km ? 3 : 2); }
    for (let km = 0; km * 1000 <= box.depthM; km++) { const y = Y(-box.base - km * 1000); if (y < 8 || y > H - 4) continue;
      g.strokeStyle = km ? 'rgba(240,235,228,0.45)' : ACCENT; g.lineWidth = km ? 2 : 3; g.setLineDash(km ? [14, 10] : []); g.beginPath(); g.moveTo(26, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]);
      pill(g, km ? '\u2212' + km + ' km' : 'Sea level', 34, y - 18, 20, km ? CHALK : ACCENT, 'left'); }
    g.font = FONT(500, 18); g.textAlign = 'right'; g.fillStyle = MUTED; g.textBaseline = 'alphabetic';
    const foot = (col && col.units.length ? 'Source: Macrostrat (CC BY 4.0), an area summary: depths off by 10s to 100s of m. ' : '') + (dip && dip.dip ? 'Layers leaned ' + dip.dip + '° toward ' + Math.round(dip.dipDir) + '°: your measurement carried down, a guess' : 'Layers drawn level: no dip measured here');
    g.fillText(foot, W - 12, H - 14, W - 24);
  }

  // the five pieces: four walls facing in (so from outside the hole you see its far walls and floor) and the floor
  function build() {
    clear(); const { x0, x1, z0, z1, cell } = box, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, edges = [];
    // each wall's ends ordered so that, from inside looking out at it, the first is on the left (the words read right)
    for (const [a, b, out] of [[[x0, z0], [x1, z0], [0, -1]], [[x1, z0], [x1, z1], [1, 0]], [[x1, z1], [x0, z1], [0, 1]], [[x0, z1], [x0, z0], [-1, 0]]]) {
      const right = [-out[1], out[0]], first = (b[0] - a[0]) * right[0] + (b[1] - a[1]) * right[1] > 0 ? [a, b] : [b, a]; edges.push(first); }
    let texTop = -Infinity; const tops = edges.map(([a, b]) => { const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell) + 1), t = [];
      for (let k = 0; k < n; k++) { const f = k / (n - 1), x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, h = hAt(x, z); t.push([x, Number.isNaN(h) ? box.top0 : h, z]); texTop = Math.max(texTop, Number.isNaN(h) ? box.top0 : h); } return t; });
    box.texTop = texTop + 5;
    edges.forEach(([a, b], w) => { const t = tops[w], n = t.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
      t.forEach(([x, y, z], k) => { pos.set([x, y + 0.3, z], k * 3); pos.set([x, box.bottom, z], (n + k) * 3); const u = k / (n - 1); uv.set([u, (y - box.bottom) / (box.texTop - box.bottom)], k * 2); uv.set([u, 0], (n + k) * 2); });
      for (let k = 0; k < n - 1; k++) { const A = k, B = k + 1, C = n + k, Dd = n + k + 1;
        // facing the middle of the box
        const ax = pos[A * 3], az = pos[A * 3 + 2], ex = pos[B * 3] - ax, ez = pos[B * 3 + 2] - az, nx = -ez, nz = ex, inward = nx * (cx - ax) + nz * (cz - az) > 0;
        idx.push(...(inward ? [A, B, C, B, Dd, C] : [A, C, B, B, C, Dd])); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
      const c = new OffscreenCanvas(512, 1024), tex = new THREE.CanvasTexture(c); paintWall(c.getContext('2d'), 512, 1024, { x: a[0], z: a[1] }, { x: b[0], z: b[1] }); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, fog: false })); m.frustumCulled = false; m.userData.ends = [a, b]; group.add(m); walls.push(m); });
    // the winding check above is by the top edge's direction; flip any wall whose faces point out (a right-handed check)
    for (const m of walls) { const p = m.geometry.attributes.position.array, ix = m.geometry.index.array, v = (i) => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      const A = v(ix[0]), n = new THREE.Vector3().subVectors(v(ix[1]), A).cross(new THREE.Vector3().subVectors(v(ix[2]), A)); if (n.x * (cx - A.x) + n.z * (cz - A.z) < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } m.geometry.index.needsUpdate = true; } }
    // the floor: the rock at that depth (or the unmapped deep), with a 500 m grid
    const fc = new OffscreenCanvas(256, 256), fg = fc.getContext('2d'); let fcol = DEEP, d = 0; if (col) for (const u of col.units) { d += u.thick; if (box.top0 - d < box.bottom) { fcol = u.color; break; } }
    fg.fillStyle = fcol; fg.fillRect(0, 0, 256, 256); fg.fillStyle = 'rgba(20,17,14,0.35)'; fg.fillRect(0, 0, 256, 256); fg.strokeStyle = 'rgba(240,235,228,0.35)'; fg.lineWidth = 2;
    const nGrid = Math.max(1, Math.round((x1 - x0) / 500)); for (let k = 1; k < nGrid; k++) { const q = (k / nGrid) * 256; fg.beginPath(); fg.moveTo(q, 0); fg.lineTo(q, 256); fg.moveTo(0, q); fg.lineTo(256, q); fg.stroke(); }
    const ftex = new THREE.CanvasTexture(fc); ftex.colorSpace = THREE.SRGBColorSpace;
    floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({ map: ftex, fog: false })); floor.rotation.x = -Math.PI / 2; floor.position.set(cx, box.bottom, cz); floor.frustumCulled = false; group.add(floor);
    // the label above the hole
    const n = col && col.units.length ? col.units.length : 0;
    tag = label(THREE, box.title || 'Under the ring', ((x1 - x0) / 1000).toFixed(1) + ' km across, ' + (box.depthM / 1000).toFixed(1) + ' km below sea level; ' + (n ? n + ' rock layer' + (n > 1 ? 's' : '') : 'no rock column') + ', ' + quakesIn + ' quake' + (quakesIn === 1 ? '' : 's') + ' inside', { dot: ACCENT, stem: true });
    tag.userData.a = tagA; scene.add(tag);
  }

  const un = {
    group, get on() { return !!box; }, get box() { return box; },
    open(o) { northYaw = o.northYaw || 0; dip = o.dip || null; opens++; col = null;
      // the hole's size: deep enough for the quakes under it (and 3 km at least), wide enough to look into
      const near = (o.quakes || []).filter((q) => !q.hide && Math.abs(q.x - o.cx) < 2500 && Math.abs(q.z - o.cz) < 2500), deepest = near.reduce((m, q) => Math.max(m, q.depth || 0), 0);
      const depthM = Math.min(15000, Math.max(3000, Math.ceil(deepest + 1) * 1000)), half = Math.max(o.minHalf || 0, Math.min(2500, Math.max(600, depthM * 0.2))), cell = o.cell;
      let b = { x0: o.cx - half, x1: o.cx + half, z0: o.cz - half, z1: o.cz + half };
      // standing: the hole opens at your feet, its near edge 1 m ahead, so you look over the rim and down its far wall (further
      // off, ground rising ahead hid the hole: the cloud shots of 7 Dec)
      // (the ground's cells are left out by their middles, so the rim follows the ground's grid: 10 m on detail, ~80 m off it)
      if (o.rim) { const { axis, sign, at } = o.rim, e = at + sign * 1, far = e + sign * 2 * half;
        if (axis === 'x') b = { ...b, x0: Math.min(e, far), x1: Math.max(e, far) }; else b = { ...b, z0: Math.min(e, far), z1: Math.max(e, far) }; }
      // on detail ground every edge is laid on a line of its 10 m grid, so no cell reaches into the hole: one did, by up to
      // 5 m, and from your feet it hid the hole's near half (the RTX 3060 shots at 45 and 62 degrees down, 8 Dec). The
      // near edge is moved away from you, never toward you.
      if (o.grid) { const { x0, z0, cell: gc } = o.grid, sn = (v, g0, f) => g0 + f((v - g0) / gc) * gc;
        b = { x0: sn(b.x0, x0, Math.round), x1: sn(b.x1, x0, Math.round), z0: sn(b.z0, z0, Math.round), z1: sn(b.z1, z0, Math.round) };
        if (o.rim) { const { axis, sign, at } = o.rim, k = sign > 0 ? (axis === 'x' ? 'x0' : 'z0') : axis === 'x' ? 'x1' : 'z1', g0 = axis === 'x' ? x0 : z0;
          b[k] = sn(at + sign * 1, g0, sign > 0 ? Math.ceil : Math.floor); } }
      const g0 = hAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      box = { ...b, title: o.rim ? 'Under your feet' : 'Under the ring', cell, base: o.base, depthM, top0: Number.isNaN(g0) ? 0 : g0, bottom: -depthM - o.base };
      quakesIn = (o.quakes || []).filter((q) => !q.hide && q.x > box.x0 && q.x < box.x1 && q.z > box.z0 && q.z < box.z1).length;
      build(); group.visible = true; return box; },
    setColumn(c) { if (!box) return; col = c; build(); },
    close() { clear(); tagA = 0; box = null; group.visible = false; },
    inside(x, z) { return !!box && x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1; },
    update(cam) { if (!tag) return; const u = tag.userData; u.a = group.visible ? Math.min(1, (u.a || 0) + 0.09) : 0; tag.material.opacity = u.a * u.a * (3 - 2 * u.a); tag.visible = group.visible && u.a > 0; /* (0.11.0: it fades in) */
      // the label stays the same size in the view, faces you, and stands above the hole's highest edge
      wp.set((box.x0 + box.x1) / 2, box.texTop, (box.z0 + box.z1) / 2).applyMatrix4(world.matrixWorld); cam.getWorldPosition(cp); const d = wp.distanceTo(cp), s = d * 0.075;
      tag.scale.setScalar(s); tag.quaternion.copy(cam.quaternion); tag.position.copy(wp).addScaledVector(up.set(0, 1, 0).applyQuaternion(cam.quaternion), s * 0.5 + d * 0.003); },
    counts() { return { on: !!box, opens, sizeM: box ? Math.round(box.x1 - box.x0) : 0, depthM: box ? box.depthM : 0, layers: col ? col.units.length : 0, top: col && col.units[0] ? col.units[0].name : '', topFromMap: !!(col && col.units[0] && col.units[0].fromMap), from: col ? col.from : '', err: col ? col.err || '' : '', quakesIn: box ? quakesIn : 0, leaned: !!(dip && dip.dip), box: box ? [box.x0, box.x1, box.z0, box.z1].map(Math.round) : null }; },
  };
  return un;
}
