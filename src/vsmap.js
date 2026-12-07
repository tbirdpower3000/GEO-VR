// (LiDAR step 5) A scan against the map: how far each scanned point stands above or below the elevation map's ground.
// The map is coarse (a height every 10 to 30 m), so what it cannot hold stands out: a boulder, a bush, a cut bank, a
// hole. The scan can be coloured by that (warm above the map, cool below, grey on it), and the bumps that stand
// clearly above it are marked and guessed at: green ones as plants, the rest as rocks. The guesses go by shape and
// colour only, and are labelled as guesses everywhere they show.

// The map's frame: a scan point in the view's frame (vx, vy, vz) is at Ry(-north)(v - o) + (sx, eyeY, sz) on the map,
// where o is ARKit's position when the scan began, (sx, sz) your spot then and eyeY your eyes' height on the map.
export function mapAt(ref, x, z) {
  const fx = (x - ref.gx0) / ref.cell, fz = (z - ref.gz0) / ref.cell, G = ref.G; if (!(fx >= 0 && fz >= 0)) return NaN;
  const i = fx | 0, j = fz | 0; if (i + 1 >= G || j + 1 >= G) return NaN; const u = fx - i, v = fz - j, k = j * G + i, h = ref.grid;
  return h[k] * (1 - u) * (1 - v) + h[k + 1] * u * (1 - v) + h[k + G] * (1 - u) * v + h[k + G + 1] * u * v;
}
// each point's height above the map (metres; NaN off the map)
export function mapDiff(pos, ref) {
  const n = pos.length / 3, out = new Float32Array(n), c = Math.cos(-ref.north), s = Math.sin(-ref.north);
  for (let i = 0; i < n; i++) { const x = pos[i * 3] - ref.ox, y = pos[i * 3 + 1] - ref.oy, z = pos[i * 3 + 2] - ref.oz;
    const mx = ref.sx + c * x + s * z, mz = ref.sz - s * x + c * z; out[i] = ref.eyeY + y - mapAt(ref, mx, mz); }
  return out;
}
// the middle value of a sample (the scan's own ground against the map's: what is taken off before colouring, so an eye
// height a little off does not colour everything)
export function median(a) { const b = Array.from(a).filter((v) => !Number.isNaN(v)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }

// colours in linear light (the view's): grey within 5 cm of the map, warmer up to 50 cm above, cooler down to 50 cm below
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const HOT = [217, 72, 15].map(lin), COOL = [28, 126, 214].map(lin), GREY = [150, 150, 150].map(lin), OFF = [70, 70, 80].map(lin);
export function diffColours(dif, med) {
  const n = dif.length, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const d = dif[i] - med; let c = OFF;
    if (!Number.isNaN(d)) { const t = Math.max(0, Math.min(1, (Math.abs(d) - 0.05) / 0.45)), e = d > 0 ? HOT : COOL; c = [0, 1, 2].map((k) => GREY[k] + (e[k] - GREY[k]) * t); }
    out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2]; }
  return out;
}

// The bumps: the scan's ground laid out in 25 cm squares, each holding its highest point above the map; squares more than
// 20 cm above it, touching each other, make one bump. Each bump: where (its highest point), how high, how wide, and a
// guess (green on the camera: a plant; otherwise a rock). col is the camera's colours (0 to 255, 4 a point; alpha 0
// where the camera never saw it). Bumps under two squares (about an eighth of a square metre) are left out.
export function bumps(pos, col, dif, med, opts = {}) {
  const cell = opts.cell || 0.25, rise = opts.rise || 0.2, n = pos.length / 3; if (!n) return [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = pos[i * 3], z = pos[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const W = Math.min(400, Math.floor((x1 - x0) / cell) + 1), H = Math.min(400, Math.floor((z1 - z0) / cell) + 1), top = new Float32Array(W * H).fill(-Infinity), at = new Int32Array(W * H).fill(-1), g = new Float32Array(W * H), seen = new Float32Array(W * H);
  for (let i = 0; i < n; i++) { const d = dif[i] - med; if (Number.isNaN(d)) continue; const ci = Math.min(W - 1, Math.floor((pos[i * 3] - x0) / cell)), cj = Math.min(H - 1, Math.floor((pos[i * 3 + 2] - z0) / cell)), k = cj * W + ci;
    if (d > top[k]) { top[k] = d; at[k] = i; }
    if (d > rise && col[i * 4 + 3]) { const r = col[i * 4], gr = col[i * 4 + 1], b = col[i * 4 + 2]; g[k] += gr > r * 1.08 && gr > b * 1.08 ? 1 : 0; seen[k]++; } }
  const done = new Uint8Array(W * H), out = [];
  for (let k = 0; k < W * H; k++) { if (done[k] || !(top[k] > rise)) continue;
    const stack = [k], cells = []; done[k] = 1;
    while (stack.length) { const q = stack.pop(); cells.push(q); const qi = q % W, qj = (q / W) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = qi + di, b = qj + dj; if (a < 0 || b < 0 || a >= W || b >= H) continue; const r = b * W + a; if (!done[r] && top[r] > rise) { done[r] = 1; stack.push(r); } } }
    if (cells.length < 2) continue;
    let best = cells[0], green = 0, looked = 0, ci0 = Infinity, ci1 = -Infinity, cj0 = Infinity, cj1 = -Infinity;
    for (const q of cells) { if (top[q] > top[best]) best = q; green += g[q]; looked += seen[q]; const qi = q % W, qj = (q / W) | 0; ci0 = Math.min(ci0, qi); ci1 = Math.max(ci1, qi); cj0 = Math.min(cj0, qj); cj1 = Math.max(cj1, qj); }
    const i = at[best], plant = looked > 0 && green / looked > 0.5;
    out.push({ kind: plant ? 'plant?' : 'rock?', at: [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]].map((v) => Math.round(v * 100) / 100), high: Math.round(top[best] * 100) / 100, wide: Math.round(Math.max(ci1 - ci0 + 1, cj1 - cj0 + 1) * cell * 100) / 100, green: looked ? Math.round((100 * green) / looked) : null });
  }
  return out.sort((a, b) => b.high - a.high).slice(0, 40);
}
