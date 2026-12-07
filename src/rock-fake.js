// A made-up rock for Scan a rock away from the app (the "made-up rock" button on a computer, and the checks): a brown,
// banded egg 10 by 7 by 8 cm on a pale table, seen from a phone held upright that circles it 30 cm away. It answers as the
// app's native part does (src/rock.js asks it for "depth" and "photo"), so the same merging runs on it. It shows the
// page's side only: real LiDAR distances are rougher than these.
const R = [0.05, 0.035, 0.04], C = [0, 0.032, 0], W = 256, H = 192, IW = 1920, IH = 1440, FX = 1450, CX = 960, CY = 720;
function look(t) { /* the phone's place round the rock at time t (s), and its turn: held upright, so the camera's x points down */
  const a = 0.6 * t, pos = [0.3 * Math.sin(a), 0.16 + 0.06 * Math.sin(0.37 * t), 0.3 * Math.cos(a)], tg = [C[0], C[1], C[2]];
  let f = [tg[0] - pos[0], tg[1] - pos[1], tg[2] - pos[2]]; const fl = Math.hypot(...f); f = f.map((v) => v / fl);
  const z = f.map((v) => -v), d = f[1]; let x = [0 + d * f[0], -1 + d * f[1], 0 + d * f[2]]; const xl = Math.hypot(...x); x = x.map((v) => v / xl);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, pos[0], pos[1], pos[2], 1];
}
// where a ray from the camera first meets the rock or the table: { t (along the ray), rock }
function hit(o, r) {
  const ox = (o[0] - C[0]) / R[0], oy = (o[1] - C[1]) / R[1], oz = (o[2] - C[2]) / R[2], rx = r[0] / R[0], ry = r[1] / R[1], rz = r[2] / R[2];
  const a = rx * rx + ry * ry + rz * rz, b = 2 * (ox * rx + oy * ry + oz * rz), c = ox * ox + oy * oy + oz * oz - 1, q = b * b - 4 * a * c;
  let best = Infinity, rock = false;
  if (q >= 0) { const t = (-b - Math.sqrt(q)) / (2 * a); if (t > 0 && o[1] + t * r[1] >= 0) { best = t; rock = true; } }
  if (r[1] < 0) { const t = -o[1] / r[1]; if (t < best) { best = t; rock = false; } }
  return { t: best, rock };
}
const ray = (T, px, py) => { const xc = (px - CX) / FX, yc = -(py - CY) / FX, zc = -1; return [T[0] * xc + T[4] * yc + T[8] * zc, T[1] * xc + T[5] * yc + T[9] * zc, T[2] * xc + T[6] * yc + T[10] * zc]; };
export function fakeDepth(t) {
  const T = look(t), o = [T[12], T[13], T[14]], d = new Float32Array(W * H), s = IW / W;
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const r = ray(T, (u + 0.5) * s, (v + 0.5) * s), h = hit(o, r); d[v * W + u] = h.t < 3 ? h.t * 1 /* (z along the axis: the ray's camera z is -1) */ : 0; }
  return { w: W, h: H, d, imageW: IW, imageH: IH, fx: FX, fy: FX, cx: CX, cy: CY, transform: T };
}
// the upright picture (portrait, w by h), as RGBA bytes: the rock brown with darker bands every 1 cm, the table pale
export function fakePhoto(t, w = 240, h = 320) {
  const T = look(t), o = [T[12], T[13], T[14]], px = new Uint8ClampedArray(w * h * 4);
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { /* (upright picture, 'right': sensor u = b, v = 1 - a; see rock-fuse.js) */
    const su = (b + 0.5) / h, sv = 1 - (a + 0.5) / w, r = ray(T, su * IW, sv * IH), q = hit(o, r), i = (b * w + a) * 4;
    if (q.t === Infinity) { px[i] = px[i + 1] = px[i + 2] = 30; }
    else if (q.rock) { const y = o[1] + q.t * r[1], band = Math.floor(y / 0.01) % 2; px[i] = band ? 150 : 110; px[i + 1] = band ? 95 : 70; px[i + 2] = band ? 60 : 45; }
    else { px[i] = 210; px[i + 1] = 205; px[i + 2] = 195; }
    px[i + 3] = 255; }
  return { px, pw: w, ph: h };
}
export const FAKE_ROCK = { size: [2 * R[0], C[1] + R[1], 2 * R[2]], volume: Math.PI * (2 / 3 + C[1] / R[1] - (C[1] / R[1]) ** 3 / 3) * R[0] * R[1] * R[2] }; /* (the part above the table) */
