// (hab 5) The whole balloon-drop mission, put together from the parts: the air (atmosphere.js), the wind (winds.js),
// the balloon's climb (balloon.js) and the glider (glider.js). Climb drifting with the wind, release, glide toward
// home choosing the speed for each height's wind, then the motor below 300 m if it is still short. Home is the launch
// point (e = n = 0). Pure sums (tests/hab.test.cjs); the view (a later step) draws its track.
//   run({ spec, wind, releaseM, batteryWh, climbRate, motorM, eta }) ->
//     { ascent: { e, n, t }, glideEnd: { e, n, t }, overHomeM, motorM, final: { e, n }, finalDist, maxMach, track }
import { climb } from './balloon.js';
import { windAt } from './winds.js';
import { gliderOf, bestFor, cruise } from './glider.js';
export function run({ spec, wind, releaseM = 28000, batteryWh = 50, climbRate = 5, motorH = 300, eta = 0.45, usable = 0.8 } = {}) {
  const gl = gliderOf(spec), up = climb(wind, releaseM, climbRate), track = up.track.map((p) => ({ ...p, stage: 'climb' }));
  let { e, n } = up, h = releaseM, t = 0, overHomeM = null, maxMach = 0; const dt = 1;
  while (h > motorH) {
    const w = windAt(wind, h), d = Math.hypot(e, n);
    const ux = d > 1 ? -e / d : 0, uy = d > 1 ? -n / d : 0, head = -(w.e * ux + w.n * uy);   // wind against the way home
    const b = bestFor(gl, h, d > 200 ? head : 0); maxMach = Math.max(maxMach, b.v / Math.sqrt(1.4 * 287.053 * b.T));
    if (d <= 200) { if (overHomeM === null) overHomeM = h; const ws = Math.hypot(w.e, w.n); if (b.v < ws) { e += (w.e / ws) * (ws - b.v) * dt; n += (w.n / ws) * (ws - b.v) * dt; } }
    else { e += (w.e + b.v * ux) * dt; n += (w.n + b.v * uy) * dt; }
    h -= b.sink * dt; t += dt; if (t % 30 === 0) track.push({ e, n, h, t: up.t + t, stage: 'glide' });
  }
  const glideEnd = { e, n, t }; track.push({ e, n, h: motorH, t: up.t + t, stage: 'glide' });
  let motorM = 0; const d = Math.hypot(e, n);
  if (d > 200 && batteryWh > 0) {
    const w = windAt(wind, motorH), head = -(w.e * -e / d + w.n * -n / d), c = cruise(gl, motorH, head, eta);
    if (c) { motorM = Math.min(d, usable * batteryWh * 3600 / c.J); e -= e / d * motorM; n -= n / d * motorM; track.push({ e, n, h: motorH, t: up.t + t + motorM / (c.v - head), stage: 'motor' }); }
  }
  return { ascent: { e: up.e, n: up.n, t: up.t }, glideEnd, overHomeM, motorM, final: { e, n }, finalDist: Math.hypot(e, n), maxMach, track };
}
