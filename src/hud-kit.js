// (0.11.0) The headset's one visual language: every card, label, legend and readout in the viewer is drawn with this kit,
// so they read as one system (Brian, 8 Dec: "make all the different data visualizations in the viewer look more
// professional and seamless", and "I want the ui to feel like I am on a gaming system"). Plain Canvas 2D, so it works
// in the view's worker; no DOM. The flight/cockpit HUD that is being planned is meant to reuse it as it is.
//
// The rules it keeps:
//   - Colour: warm browns with the sandstone accent (#C9854A, Brian's choice of 7 Dec); ember only for "needs you"
//     (alerts, quakes of the last day); blue only for a live sensor. Never amber or yellow (C1).
//   - Type: sizes are set in metres at the card's distance and turned into pixels by the card's own density, so a
//     caption is the same size in the eye on every card. The smallest (caption, 21 mm at 1.3 m, about 0.9 degrees) is
//     still about 12 pixels tall in a 1186-pixel Cardboard eye.
//   - Space: one 8-unit grid; corners one radius.
//   - Panels: one glass (lit along the top, shaded below, a thin bright rim, a soft dark halo so words stay readable
//     over bright ground). Aimed at: a sandstone rim and corner brackets that slide in, the console "focus".
//   - Controller prompts: the buttons drawn in our own style (A filled sandstone, the main action; B ember-ringed,
//     back; the rest chalk-ringed), never a console maker's artwork.
//   - Every data readout ends in a source line (C8): where it came from and how accurate it is.
//   - Motion: things fade and settle in (0.18 s in, 0.24 s out, a slight lift), never pop.
//
//   const k = kit(g, ppm)       g: a 2D context; ppm: the card's pixels per metre (PPM for a 1024-pixel, 0.9 m card)
//   k.font(role) k.px(metres) k.sp(n) k.panel(x, y, w, h, opts) k.header(...) k.prompts(...) k.legend(...) k.source(...)
export const PPM = 1138; /* (the standard card: 1024 pixels across 0.9 m) */
export const C = {
  ink0: '#14110E', ink1: '#1C1814', ink2: '#241E18', ink3: '#2E261F', ink4: '#40362C',
  t1: '#F0EBE4', t2: '#B8AFA4', t3: '#8C8278', white: '#FFFFFF',
  accent: '#C9854A', accentHi: '#E2AD7E', accentLo: '#8E5A2E', press: '#B3753E', onAccent: '#1C1008',
  alert: '#F08466', alertLo: '#7A2816', live: '#6CC4E6', good: '#7FC48A', muted: '#958A7E',
};
export const HEX = { accent: 0xc9854a, accentHi: 0xe2ad7e, t1: 0xf0ebe4, t2: 0xb8afa4, alert: 0xf08466, live: 0x6cc4e6, muted: 0x958a7e, ink0: 0x14110e, good: 0x7fc48a };
// [weight, metres tall at the card, letter spacing in em, capitals]
export const TYPE = {
  kicker: [650, 0.017, 0.12, true], caption: [500, 0.021, 0, false], body: [500, 0.025, 0, false], label: [600, 0.028, 0, false],
  title: [650, 0.040, -0.01, false], display: [700, 0.054, -0.015, false], numeral: [650, 0.036, 0, false], glyph: [750, 0.026, 0, false],
};
export const FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MOTION = { in: 0.18, out: 0.24, lift: 0.02, focus: 0.12 }; /* (seconds; metres) */
export const ease = { smooth: (t) => t * t * (3 - 2 * t), out: (t) => 1 - (1 - t) ** 3, back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 };
// one step of a fade: u = { a } (0..1); returns the opacity to draw with (eased)
export function fadeStep(u, want, dt) { u.a = want ? Math.min(1, (u.a || 0) + dt / MOTION.in) : Math.max(0, (u.a || 0) - dt / MOTION.out); return ease.smooth(u.a); }

export function kit(g, ppm = PPM) {
  const px = (m) => Math.round(m * ppm), sp = (n) => Math.round(n * 8 * (ppm / PPM)), R = sp(4.5);
  const font = (role) => { const t = TYPE[role] || TYPE.body; g.font = t[0] + ' ' + px(t[1]) + 'px ' + FAMILY; if ('letterSpacing' in g) g.letterSpacing = (t[2] * px(t[1])).toFixed(1) + 'px'; return t; };
  const text = (role, s, x, y, color, opts = {}) => { const t = font(role); g.fillStyle = color || C.t1; g.textAlign = opts.align || 'left'; g.textBaseline = opts.base || 'middle';
    g.fillText(t[3] ? String(s).toUpperCase() : String(s), x, y, opts.max); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
  const width = (role, s) => { const t = font(role), w = g.measureText(t[3] ? String(s).toUpperCase() : String(s)).width; if ('letterSpacing' in g) g.letterSpacing = '0px'; return w; };
  const wrap = (role, s, maxW, maxRows = 9) => { font(role); const rows = []; let cur = '';
    for (const w of String(s).split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && g.measureText(t).width > maxW) { rows.push(cur); cur = w; } else cur = t; } if (cur) rows.push(cur);
    if ('letterSpacing' in g) g.letterSpacing = '0px'; if (rows.length > maxRows) { rows.length = maxRows; rows[maxRows - 1] += '…'; } return rows; };
  const lineH = (role) => px((TYPE[role] || TYPE.body)[1]) * 1.3;
  const round = (x, y, w, h, r = R) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

  // the glass panel. opts: state 'rest' | 'focus' | 'press'; tone 'base' | 'alert' | 'accent' | 'clear'; r; halo (default on)
  function panel(x, y, w, h, opts = {}) { const r = opts.r != null ? opts.r : R, st = opts.state || 'rest', tone = opts.tone || 'base';
    g.save();
    if (opts.halo !== false) { g.shadowColor = 'rgba(8,6,4,0.55)'; g.shadowBlur = sp(3); g.shadowOffsetY = sp(0.75); }
    const f = g.createLinearGradient(0, y, 0, y + h);
    if (st === 'press') { f.addColorStop(0, 'rgba(226,173,126,0.98)'); f.addColorStop(1, 'rgba(168,105,58,0.98)'); }
    else if (tone === 'alert') { f.addColorStop(0, 'rgba(196,84,52,0.96)'); f.addColorStop(1, 'rgba(122,40,22,0.96)'); }
    else if (tone === 'accent') { f.addColorStop(0, 'rgba(201,133,74,0.96)'); f.addColorStop(1, 'rgba(142,90,46,0.96)'); }
    else if (tone === 'clear') { f.addColorStop(0, 'rgba(36,30,24,0.78)'); f.addColorStop(1, 'rgba(20,17,14,0.78)'); }
    else if (st === 'focus') { f.addColorStop(0, 'rgba(78,64,50,0.97)'); f.addColorStop(1, 'rgba(40,33,26,0.97)'); }
    else { f.addColorStop(0, 'rgba(58,49,40,0.94)'); f.addColorStop(1, 'rgba(26,22,18,0.94)'); }
    round(x, y, w, h, r); g.fillStyle = f; g.fill(); g.restore();
    g.save(); round(x, y, w, h, r); g.clip();
    const sh = g.createLinearGradient(0, y, 0, y + h * 0.5); sh.addColorStop(0, 'rgba(255,255,255,0.11)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(x, y, w, h * 0.5);
    if (st === 'focus') { const gl = g.createRadialGradient(x + w / 2, y + h, 0, x + w / 2, y + h, Math.max(w, h) * 0.8); gl.addColorStop(0, 'rgba(201,133,74,0.22)'); gl.addColorStop(1, 'rgba(201,133,74,0)'); g.fillStyle = gl; g.fillRect(x, y, w, h); }
    g.restore();
    const lw = Math.max(1.5, sp(0.3)), e = g.createLinearGradient(0, y, 0, y + h); e.addColorStop(0, 'rgba(255,255,255,0.40)'); e.addColorStop(0.5, 'rgba(255,255,255,0.10)'); e.addColorStop(1, 'rgba(255,255,255,0.05)');
    g.lineWidth = lw; g.strokeStyle = st === 'focus' ? C.accent : tone === 'alert' ? 'rgba(255,214,200,0.55)' : e; if (st === 'focus') g.lineWidth = sp(0.6);
    round(x + g.lineWidth / 2, y + g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth, r - g.lineWidth / 2); g.stroke();
    if (st === 'focus') brackets(x, y, w, h, opts.focusT == null ? 1 : opts.focusT); }
  // the console focus: four sandstone corner brackets just outside the panel; t (0..1) slides them in from further out
  function brackets(x, y, w, h, t = 1) { const o = sp(1) + (1 - ease.out(t)) * sp(2.5), L = Math.min(sp(3.5), w / 4, h / 3);
    g.save(); g.globalAlpha = Math.min(1, t * 1.4); g.strokeStyle = C.accentHi; g.lineWidth = sp(0.55); g.lineCap = 'round';
    for (const [cx, cy, dx, dy] of [[x - o, y - o, 1, 1], [x + w + o, y - o, -1, 1], [x - o, y + h + o, 1, -1], [x + w + o, y + h + o, -1, -1]]) {
      g.beginPath(); g.moveTo(cx, cy + dy * L); g.lineTo(cx, cy); g.lineTo(cx + dx * L, cy); g.stroke(); }
    g.restore(); }
  // a card's top: a small capitals kicker over the title, an optional right-hand note; returns the y under it
  function header(x, y, w, { kicker, title, right, kickerColor }) { let yy = y;
    if (kicker) { text('kicker', kicker, x, yy + lineH('kicker') / 2, kickerColor || C.accentHi); yy += lineH('kicker') + sp(0.5); }
    if (title) { text('title', title, x, yy + lineH('title') / 2, C.white, { max: right ? w - width('caption', right) - sp(3) : w }); }
    if (right) text('caption', right, x + w, (kicker ? y + lineH('kicker') / 2 : yy + lineH('title') / 2), C.t2, { align: 'right' });
    yy += title ? lineH('title') : 0; return yy + sp(1); }
  function rule(x, y, w, a = 0.14) { g.fillStyle = 'rgba(240,235,228,' + a + ')'; g.fillRect(x, Math.round(y), w, Math.max(1, sp(0.15))); }
  // a controller button, drawn in our own style; d is its size across
  function glyph(b, cx, cy, d) { const r = d / 2, lw = Math.max(2, d * 0.07); g.save(); g.lineWidth = lw; g.textAlign = 'center'; g.textBaseline = 'middle';
    const cap = (fill, ring) => { const f = g.createLinearGradient(0, cy - r, 0, cy + r); f.addColorStop(0, fill[0]); f.addColorStop(1, fill[1]); g.beginPath(); g.arc(cx, cy, r - lw / 2, 0, Math.PI * 2); g.fillStyle = f; g.fill(); g.strokeStyle = ring; g.stroke(); };
    const letter = (s, col, k = 0.52) => { g.fillStyle = col; g.font = '750 ' + Math.round(d * k) + 'px ' + FAMILY; g.fillText(s, cx, cy + d * 0.03); };
    const DARK = ['rgba(70,59,48,1)', 'rgba(30,25,20,1)'];
    if (b === 'A') { cap([C.accentHi, C.accent], 'rgba(255,240,225,0.7)'); letter('A', C.onAccent); }
    else if (b === 'B') { cap(DARK, C.alert); letter('B', C.t1); }
    else if (b === 'X' || b === 'Y') { cap(DARK, 'rgba(240,235,228,0.75)'); letter(b, C.t1); }
    else if (b === 'LB' || b === 'RB' || b === 'LT' || b === 'RT') { const w = d * 1.5, h = d * 0.82, x = cx - w / 2, y = cy - h / 2, rr = b[1] === 'T' ? [h * 0.5, h * 0.5, h * 0.2, h * 0.2] : b[0] === 'L' ? [h * 0.5, h * 0.2, h * 0.2, h * 0.2] : [h * 0.2, h * 0.5, h * 0.2, h * 0.2];
      const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, DARK[0]); f.addColorStop(1, DARK[1]); g.beginPath(); g.roundRect(x, y, w, h, rr); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(240,235,228,0.75)'; g.stroke(); letter(b, C.t1, 0.4); }
    else if (b === 'T') { g.restore(); glyph('LT', cx - d * 0.42, cy, d * 0.72); glyph('RT', cx + d * 0.42, cy, d * 0.72); return; }
    else if (b === 'LS' || b === 'RS') { cap(DARK, 'rgba(240,235,228,0.75)'); g.beginPath(); g.arc(cx, cy, r * 0.5, 0, Math.PI * 2); g.fillStyle = 'rgba(240,235,228,0.9)'; g.fill(); letter(b[0], C.ink0, 0.34); }
    else if (b === 'D') { const a = d * 0.3, L = r * 0.95; g.fillStyle = 'rgba(240,235,228,0.85)'; g.beginPath(); g.roundRect(cx - a / 2, cy - L, a, 2 * L, a * 0.25); g.roundRect(cx - L, cy - a / 2, 2 * L, a, a * 0.25); g.fill(); }
    else if (b === 'V') { cap(DARK, 'rgba(240,235,228,0.6)'); g.strokeStyle = C.t1; g.lineWidth = Math.max(1.5, d * 0.06); const s = d * 0.24; g.strokeRect(cx - s * 1.05, cy - s * 0.8, s * 1.3, s * 1.05); g.strokeRect(cx - s * 0.25, cy - s * 0.25, s * 1.3, s * 1.05); }
    else if (b === 'M') { cap(DARK, 'rgba(240,235,228,0.6)'); g.fillStyle = C.t1; const s = d * 0.26; for (const dy of [-s * 0.6, 0, s * 0.6]) g.fillRect(cx - s, cy + dy - d * 0.03, 2 * s, d * 0.06); }
    else if (b === 'S') { cap(DARK, 'rgba(240,235,228,0.6)'); g.strokeStyle = C.t1; g.lineWidth = Math.max(1.5, d * 0.07); g.beginPath(); g.moveTo(cx, cy + d * 0.18); g.lineTo(cx, cy - d * 0.2); g.moveTo(cx - d * 0.13, cy - d * 0.07); g.lineTo(cx, cy - d * 0.2); g.lineTo(cx + d * 0.13, cy - d * 0.07); g.stroke(); }
    else if (b === 'head') { g.strokeStyle = C.t2; g.beginPath(); g.arc(cx, cy - r * 0.1, r * 0.62, 0, Math.PI * 2); g.stroke(); g.strokeStyle = C.accent; g.lineWidth = lw * 1.2; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy - r * 0.1, r * 0.95, -2.6, -0.55); g.stroke(); }
    else { cap(DARK, 'rgba(240,235,228,0.6)'); letter(String(b).slice(0, 2), C.t1, 0.38); }
    g.restore(); }
  const glyphW = (b, d) => (b === 'LB' || b === 'RB' || b === 'LT' || b === 'RT' ? d * 1.5 : b === 'T' ? d * 1.6 : d);
  // a row of button prompts, the console way: [[button, words], ...], laid out from x (align 'left') or back from x ('right')
  function prompts(items, x, y, align = 'left', d = sp(4.25)) { const gap = sp(1), between = sp(3); let w = 0;
    const ws = items.map(([b, s]) => glyphW(b, d) + gap + width('label', s)); w = ws.reduce((a, v) => a + v, 0) + between * (items.length - 1);
    let cx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    items.forEach(([b, s], i) => { const gw = glyphW(b, d); glyph(b, cx + gw / 2, y, d); text('label', s, cx + gw + gap, y, C.t1); cx += ws[i] + between; }); return w; }
  // a legend: [{ color, label, shape: 'dot' | 'ring' | 'line' | 'bar' | 'block', size }] in a row (or a column with opts.column)
  function legend(items, x, y, opts = {}) { const s = opts.d || sp(2.25), gap = sp(1), between = sp(2.5); let cx = x, cy = y;
    for (const it of items) { const sx = cx + s / 2; g.save();
      if (it.shape === 'ring') { g.beginPath(); g.arc(sx, cy, (it.size || 1) * s / 2 - 1.5, 0, Math.PI * 2); g.lineWidth = Math.max(2, s * 0.16); g.strokeStyle = it.color; g.stroke(); }
      else if (it.shape === 'line') { g.fillStyle = it.color; g.fillRect(cx, cy - Math.max(1.5, s * 0.08), s, Math.max(3, s * 0.16)); }
      else if (it.shape === 'block') { g.fillStyle = it.color; g.beginPath(); g.roundRect(cx, cy - s / 2, s, s, s * 0.2); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1.5; g.stroke(); }
      else { g.beginPath(); g.arc(sx, cy, (it.size || 1) * s / 2, 0, Math.PI * 2); g.fillStyle = it.color; g.fill(); }
      g.restore(); text('caption', it.label, cx + s + gap, cy, C.t2);
      const step = s + gap + width('caption', it.label) + between; if (opts.column) cy += lineH('caption') + sp(0.5); else cx += step; }
    return opts.column ? cy - y : cx - x - between; }
  // the C8 line under any readout: where it came from, and how accurate it is
  function source(s, x, y, maxW, align = 'left') { text('caption', s, x, y, C.t3, { align, max: maxW }); }
  // a value with its unit, the unit smaller and muted: "12.4 km"
  function value(v, unit, x, y, role = 'numeral', color = C.t1) { text(role, v, x, y, color); if (unit) text('caption', unit, x + width(role, v) + sp(0.6), y + px(TYPE[role][1]) * 0.12, C.t2); }
  return { g, ppm, px, sp, R, font, text, width, wrap, lineH, round, panel, brackets, header, rule, glyph, glyphW, prompts, legend, source, value };
}

// a canvas-backed plane for three.js, the same for every card: (THREE, widthMetres, heightPixels or null, paint(k, W, H))
export function cardMesh(THREE, wide, W, H, paint, ppm) { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'), k = kit(g, ppm || W / wide);
  paint(k, W, H); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, (wide * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.userData.repaint = (fn) => { g.clearRect(0, 0, W, H); fn(k, W, H); tex.needsUpdate = true; }; return m; }

// units, said one way everywhere
export const fmt = {
  dist: (m) => (m >= 9500 ? Math.round(m / 1000) + ' km' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m'),
  height: (m) => Math.round(m).toLocaleString('en-US') + ' m',
  deg: (d) => Math.round(((d % 360) + 360) % 360) + '°',
  mag: (m) => 'M' + (Math.round(m * 10) / 10).toFixed(1),
};
