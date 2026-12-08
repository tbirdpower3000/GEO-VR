// (0.9.0) What makes the full-size view worth standing in, besides the ground itself: a compass band round you a little
// above the horizon, the names of the peaks in sight, and labels for the distance rings drawn on the ground (the rings
// themselves are in the terrain's shader, src/looks.js). Everything here shows only standing at full size.
//   const st = makeStanding(THREE, { scene, world, hAt })
//   st.setPeaks(list, frameToXZ)  list: [{ name, lat, lon, ele, kind }] (OpenStreetMap), or [] to use the ground's own high points
//   st.summits(heights, M, size)  the ground's own high points, for when no names came
//   st.update(cam, now, on, northYaw, spot)  each picture
//   st.counts() -> { peaks, shown, named }
const D = Math.PI / 180;
const ACCENT = '#C9854A'; /* (the sandstone accent, Brian's choice of 7 Dec) */
import { kit, C as KC, FAMILY, fadeStep as kfade } from './hud-kit.js';
const FONT = (w, px) => w + ' ' + px + 'px ' + FAMILY;

// a glass label: a title and an optional second line, on a dark frosted pill (the panels' look), drawn once
export function label(THREE, title, line, opts = {}) {
  // (0.11.0) drawn with the kit (src/hud-kit.js): its clear glass, its type, a coloured dot for what kind of thing it is
  const ppm = 2143, meas = kit(new OffscreenCanvas(8, 8).getContext('2d'), ppm), S = 2, M = 10 * S;
  const tw = meas.width('label', title), lw = line ? meas.width('caption', line) : 0, ph = (line ? 78 : 50) * S;
  const W = Math.ceil(Math.max(tw, lw) + 44 * S + (opts.dot ? 22 * S : 0)) + 2 * M, H = ph + 2 * M + (opts.stem ? 40 * S : 0), c = new OffscreenCanvas(W, H), g = c.getContext('2d'), k = kit(g, ppm);
  k.panel(M, M, W - 2 * M, ph, { tone: 'clear', r: 22 * S });
  let x = M + 22 * S; if (opts.dot) { g.beginPath(); g.arc(x + 6 * S, M + (line ? 26 * S : ph / 2), 6 * S, 0, Math.PI * 2); g.fillStyle = opts.dot; g.fill(); x += 22 * S; }
  k.text('label', title, x, M + (line ? 27 * S : ph / 2 + S), KC.t1); if (line) k.text('caption', line, x, M + 57 * S, KC.t2);
  if (opts.stem) { const y0 = M + ph - 2; g.fillStyle = 'rgba(20,17,14,0.5)'; g.fillRect(W / 2 - 2.5 * S, y0, 5 * S, H - y0); g.fillStyle = 'rgba(240,235,228,0.95)'; g.fillRect(W / 2 - 1.25 * S, y0, 2.5 * S, H - y0); g.beginPath(); g.arc(W / 2, H - 4 * S, 4 * S, 0, Math.PI * 2); g.fill(); } /* (a line down to the summit, a dot on it) */
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W / H, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 19; m.frustumCulled = false; m.visible = false; m.userData.a = 0; m.userData.stemFrom = opts.stem ? (H - M - ph) / H : 0; return m;
}
// (0.11.0) a label's fade: in 0.18 s, out 0.24 s, so names never pop on or off as you turn or a ridge comes between
function fadeTo(m, want, dt) { if (!m) return; const o = kfade(m.userData, want, dt); m.material.opacity = o; m.visible = m.userData.a > 0; }
export function drop(m) { if (!m) return; m.parent && m.parent.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }

// the compass band: an open ring 3 m round your eyes, 13 to 18 degrees above the horizon, with a mark every 5 degrees,
// the bearing every 30 and the eight points of the compass, north in the sandstone accent; turned with the land to the compass
function compassBand(THREE) {
  const W = 4096, H = 128, c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  const paint = (names, maps) => { g.clearRect(0, 0, W, H);
  const back = g.createLinearGradient(0, 0, 0, H); back.addColorStop(0, 'rgba(20,17,14,0)'); back.addColorStop(0.3, 'rgba(20,17,14,0.3)'); back.addColorStop(0.7, 'rgba(20,17,14,0.3)'); back.addColorStop(1, 'rgba(20,17,14,0)');
  g.fillStyle = back; g.fillRect(0, 0, W, H);
  const at = (b) => ((((b + 180) % 360) + 360) % 360) / 360 * W, NAMES = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let b = 0; b < 360; b += 5) for (const wrap of [-W, 0, W]) { const x = at(b) + wrap, big = b % 45 === 0, mid = b % 15 === 0;
    g.fillStyle = 'rgba(240,235,228,' + (big ? 0.95 : mid ? 0.7 : 0.4) + ')'; g.fillRect(x - (big ? 2 : 1), big ? 92 : 100, big ? 4 : 2, big ? 26 : mid ? 16 : 10);
    if (NAMES[b] != null) { g.font = FONT(700, b % 90 === 0 ? 54 : 40); g.fillStyle = b === 0 ? ACCENT : '#F0EBE4'; g.fillText(NAMES[b], x, 50); }
    else if (b % 30 === 0) { g.font = FONT(500, 30); g.fillStyle = 'rgba(184,175,164,0.95)'; g.fillText(String(b), x, 52); } }
    // (0.9.0) the credits, small, in the band between the marks (the peak names' between N and 30, the map's between 60
    // and E, and the same each quarter round), always in sight somewhere but never over the view: they were cards in the
    // middle of the view once (the RTX 3060 shots, 7 Dec), and a peak's label can cover one, never all
    const say = (text, bs) => { if (!text) return; g.font = FONT(600, 21); const fit = Math.min(1, 300 / g.measureText(text).width); g.font = FONT(600, Math.floor(21 * fit)); g.fillStyle = 'rgba(216,208,198,0.95)';
      for (const b of bs) for (const wrap of [-W, 0, W]) g.fillText(text, at(b) + wrap, 52); };
    say(names ? 'Names \u00a9 OpenStreetMap' : '', [15, 105, 195, 285]); say(maps, [75, 165, 255, 345]); };
  paint(false, '');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1; tex.anisotropy = 4; /* (seen from inside: turned round, so the words read the right way) */
  const r = 3, y0 = r * Math.tan(14 * D), y1 = r * Math.tan(18 * D);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 128, 1, true), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }));
  m.geometry.translate(0, (y0 + y1) / 2, 0); m.renderOrder = 18; m.frustumCulled = false; m.visible = false;
  let had = [false, '']; m.userData.credit = (names = had[0], maps = had[1]) => { if (names === had[0] && maps === had[1]) return; had = [names, maps]; paint(names, maps); tex.needsUpdate = true; }; return m;
}

// (0.11.0) the heading readout: a small glass box with the bearing in figures and its compass point, redrawn only when
// the whole degree changes (a few times a second at most while turning)
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function headingTag(THREE) { const W = 256, H = 96, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), k = kit(g, 2600);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; let was = -1;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3 * H / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 18; m.frustumCulled = false; m.visible = false;
  m.userData.set = (b) => { if (b === was) return; was = b; g.clearRect(0, 0, W, H); k.panel(8, 4, W - 16, H - 22, { tone: 'clear', r: 18, halo: false });
    g.fillStyle = ACCENT; g.beginPath(); g.moveTo(W / 2 - 10, H - 9); g.lineTo(W / 2 + 10, H - 9); g.lineTo(W / 2, H); g.fill(); /* (the caret, pointing down at the band) */
    k.text('numeral', String(b).padStart(3, '0') + '\u00b0', W / 2 - 14, 4 + (H - 22) / 2, KC.t1, { align: 'center' }); k.text('caption', POINTS[Math.round(b / 45) % 8], W - 34, 4 + (H - 22) / 2, ACCENT, { align: 'center' }); tex.needsUpdate = true; };
  return m; }

export function makeStanding(THREE, { scene, world, hAt }) {
  const band = compassBand(THREE); scene.add(band);
  // (0.11.0) the heading readout under the band, where you look: the bearing in figures, like a flight instrument's
  const headTag = headingTag(THREE); scene.add(headTag);
  let lastT = 0; const want = new Set();
  const RINGS = [1000, 2000, 5000, 10000], ringTags = RINGS.map((R) => { const m = label(THREE, R / 1000 + ' km', '', {}); scene.add(m); return m; });
  let peaks = [], named = 0, rr = 0, hid = 0; const kept = [], bp = new THREE.Vector3();
  // a label's pill as a box in the view (x and y over the distance in front), a tenth wider each way; null behind you
  const box = (m) => { bp.copy(m.position).applyMatrix4(inv); if (bp.z > -0.01) return null; const s = m.scale.x, f = m.userData.stemFrom || 0, w = (m.geometry.parameters.width * s) * 0.55, h = s * (1 - f) * 0.55, cy = bp.y + s * f / 2, z = -bp.z;
    return [(bp.x - w) / z, (cy - h) / z, (bp.x + w) / z, (cy + h) / z]; }; const wp = new THREE.Vector3(), cp = new THREE.Vector3(), inv = new THREE.Matrix4(), eye = new THREE.Vector3(), fwd = new THREE.Vector3();
  const st = {
    band,
    setPeaks(list, toXZ) { for (const p of peaks) drop(p.mesh); peaks = []; named = 0;
      for (const q of list || []) { const at = toXZ(q.lat, q.lon); if (!at) continue; const g = hAt(at.x, at.z); if (Number.isNaN(g)) continue;
        peaks.push({ ...q, x: at.x, z: at.z, h: g }); }
      // the highest first; at most 14, and none within 600 m of a higher one already kept (a summit and its false summit)
      peaks.sort((a, b) => (b.ele || b.h) - (a.ele || a.h)); const keep = [];
      for (const p of peaks) if (keep.length < 14 && !keep.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < 600)) keep.push(p);
      peaks = keep; for (const p of peaks) { if (p.name) named++; p.mesh = null; p.seen = true; p.lastD = -1; } band.userData.credit(named > 0); },
    mapCredit(text) { band.userData.credit(undefined, text || ''); },
    // the ground's own high points: a point higher than everything within about 1.2 km round it, at least 120 m above the
    // lowest point of that circle; the eight highest, labelled by height alone. (0.9.6) In gentler country the rise asked
    // for is a fifth of the place's whole range, down to 20 m: Where you are in Brian's 0.9.2 runs, near sea level with no
    // named peak on OpenStreetMap, labelled none at all, twice.
    summits(heights, M, size, base) { const out = [], R = Math.max(4, Math.round((1200 / size) * (M - 1)));
      let lo0 = Infinity, hi0 = -Infinity; for (let q = 0; q < M * M; q++) { const v = heights[q]; if (v < lo0) lo0 = v; if (v > hi0) hi0 = v; }
      const rise = st.rise = Math.round(Math.min(120, Math.max(20, (hi0 - lo0) / 5)));
      for (let j = R; j < M - R; j += 2) for (let i = R; i < M - R; i += 2) { const h = heights[j * M + i]; let top = true, lo = h;
        for (let b = -R; b <= R && top; b += 2) for (let a = -R; a <= R; a += 2) { const v = heights[(j + b) * M + i + a]; if (v > h) { top = false; break; } if (v < lo) lo = v; }
        if (top && h - lo > rise) out.push({ x: (i / (M - 1) - 0.5) * size, z: (j / (M - 1) - 0.5) * size, h, ele: h + base }); }
      out.sort((a, b) => b.h - a.h); return out.slice(0, 8); },
    setSummits(list) { st.setPeaks([], () => null); peaks = list.map((p) => ({ ...p, name: '', mesh: null, seen: true, lastD: -1 })); },
    update(cam, now, on, northYaw, spot) {
      const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now;
      band.visible = on; headTag.visible = on; for (const t of ringTags) t.visible = false; for (const p of peaks) if (p.mesh) p.mesh.visible = false;
      if (!on) { for (const t of ringTags) t.userData.a = 0; for (const p of peaks) if (p.mesh) p.mesh.userData.a = 0; return; }
      cam.getWorldPosition(cp); band.position.copy(cp); band.rotation.y = northYaw;
      world.updateMatrixWorld(); inv.copy(world.matrixWorld).invert(); eye.copy(cp).applyMatrix4(inv); /* (your eyes in the land's own metres) */
      fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); const yaw0 = Math.atan2(-fwd.x, -fwd.z) - northYaw;
      { const brg = Math.round(((-yaw0 / D) % 360 + 360) % 360) % 360, hy = yaw0 + northYaw, r = 2.9, y = r * Math.tan(20.5 * D); /* (just above the band, its caret pointing down at it: clear of the cards in front of you, which stand lower) */ headTag.userData.set(brg);
        headTag.position.set(cp.x - Math.sin(hy) * r, cp.y + y, cp.z - Math.cos(hy) * r); headTag.rotation.set(0, hy, 0); }
      // the distance rings' labels, on each ring a little right of your look, standing on the ground
      RINGS.forEach((R, k) => { const yaw = yaw0 + (12 + 9 * k) * D, x = spot.x - Math.sin(yaw) * R, z = spot.z - Math.cos(yaw) * R, g = hAt(x, z); const t = ringTags[k]; if (Number.isNaN(g) || !clear(eye, { x, z, h: g - 10 })) return; /* (spread out to the right of your look, one below the next; hidden behind a hill as its ring is) */
        wp.set(x, g + R * 0.012, z).applyMatrix4(world.matrixWorld); const d = wp.distanceTo(cp); t.position.copy(wp); t.scale.setScalar(d * 0.045); t.quaternion.copy(cam.quaternion); t.visible = true; });
      // the peaks: a label above each, the same size in the view at any distance; one is checked each picture for ground
      // in the way (a ridge between you and it hides it)
      if (peaks.length) { const p = peaks[rr++ % peaks.length]; p.seen = clear(eye, p); }
      for (const p of peaks) { const dx = p.x - eye.x, dz = p.z - eye.z, dist = Math.hypot(dx, dz);
        if (dist < 400 || dist > 32000 || !p.seen) continue;
        const km = dist < 9500 ? (dist / 1000).toFixed(1) : String(Math.round(dist / 1000));
        if (!p.mesh || p.lastD !== km) { const a0 = p.mesh ? p.mesh.userData.a : 0; if (p.mesh) drop(p.mesh); const ele = Math.round(p.ele != null ? p.ele : p.h);
          p.mesh = label(THREE, p.name || ele.toLocaleString('en-US') + ' m', (p.name ? ele.toLocaleString('en-US') + ' m, ' : 'High point, ') + km + ' km', { dot: p.name ? ACCENT : '#B8AFA4', stem: true }); p.mesh.userData.a = a0; scene.add(p.mesh); p.lastD = km; } /* (a new distance keeps the label's fade) */
        wp.set(p.x, p.h, p.z).applyMatrix4(world.matrixWorld); const d = wp.distanceTo(cp), s = d * 0.075;
        p.mesh.scale.setScalar(s); p.mesh.quaternion.copy(cam.quaternion); p.mesh.position.copy(wp).addScaledVector(fwd.set(0, 1, 0).applyQuaternion(cam.quaternion), s * 0.5 + d * 0.003); p.mesh.visible = true; }
      // (0.9.0) no label over another: the peaks highest first, then the ring labels; one that would cover a label
      // already kept is left out this picture (the RTX 3060 shots of 7 Dec had names drawn over names)
      inv.copy(cam.matrixWorld).invert(); kept.length = 0; hid = 0;
      for (const m of [...peaks.map((p) => p.mesh), ...ringTags]) { if (!m || !m.visible) continue; const r = box(m);
        if (r && kept.some((k) => r[0] < k[2] && r[2] > k[0] && r[1] < k[3] && r[3] > k[1])) { m.visible = false; hid++; } else if (r) kept.push(r); }
      // (0.11.0) then each fades toward what was decided (a label going keeps its last place while it fades)
      for (const m of [...peaks.map((p) => p.mesh), ...ringTags]) if (m) fadeTo(m, m.visible, dt);
    },
    counts() { return { peaks: peaks.length, named, rise: st.rise || 120, shown: peaks.filter((p) => p.mesh && p.mesh.visible && p.mesh.userData.a > 0.5).length, rings: ringTags.filter((t) => t.visible && t.userData.a > 0.5).length, crowded: hid }; },
  };
  // is the top of the peak in sight from the eye? the line between them is followed in 48 steps over the ground
  function clear(e, p) { const top = p.h + 15; for (let k = 2; k < 47; k++) { const f = k / 48, x = e.x + (p.x - e.x) * f, z = e.z + (p.z - e.z) * f, g = hAt(x, z); if (!Number.isNaN(g) && g > e.y + (top - e.y) * f) return false; } return true; }
  return st;
}
