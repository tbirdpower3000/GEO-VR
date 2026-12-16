// (hab 7) The balloon drop as it happens, a step at a time, for the view to fly: the same sums as mission.js (which runs
// the whole flight at once), but you can release when you like, grab the stick, and watch it in fast time. One job.
// Pure sums (tests/hab.test.cjs). Brian's picks (14 Dec 2026, "go with those"): time about 20 times faster, with a skip
// to release; the autopilot flies home and you can take over at any time.
//   drop({ spec, wind, releaseM, batteryWh, speed })  -> a flight; its fields are read straight off it
//   f.step(realSeconds, { x, y })  stick: x turns (-1 left, +1 right), y pushes (+1 nose down, faster; -1 back, slower).
//                                 Any stick hands the flight to you; 5 s with the stick let go hands it back.
//   f.release()   let go now (climbing only)        f.skip()   climb straight to the release height and let go
//   f.report()    the landing report (also while flying: so far)
// Stages: 'climb' (under the balloon), 'glide', 'motor' (low and still short: flies home on the battery), 'landed'.
// After the motor (home reached or battery spent) it glides down from where it is. Ground is height 0 (no terrain yet).
import { isa } from './atmosphere.js';
import { windAt } from './winds.js';
import { gliderOf, bestFor, polar, cruise } from './glider.js';
const HOME_R = 200, HAND_BACK = 5, TURN = 15 * Math.PI / 180;   // over home within 200 m; 15 deg a second when you steer
export function drop({ spec, wind, releaseM = 28000, batteryWh = 50, speed = 20, climbRate = 5, motorH = 300, eta = 0.45, usable = 0.8 } = {}) {
  const gl = gliderOf(spec);
  const f = { stage: 'climb', e: 0, n: 0, h: 0, t: 0, v: 0, sink: 0, hdg: Math.PI, auto: true, idle: 0, speed, releaseM, motorH,
    battWh: batteryWh, batteryWh, overHomeM: null, releasedM: null, glideEnd: null, maxH: 0, maxMach: 0, takeovers: 0, motorM: 0, track: [{ e: 0, n: 0, h: 0, t: 0, stage: 'climb' }] };
  const dist = () => Math.hypot(f.e, f.n), mark = () => f.track.push({ e: f.e, n: f.n, h: f.h, t: f.t, stage: f.stage });
  const homeDir = () => { const d = dist(); return d > 1 ? { x: -f.e / d, y: -f.n / d } : { x: 0, y: 0 }; };
  function letGo() { if (f.stage !== 'climb') return; f.stage = 'glide'; f.releasedM = f.h; const u = homeDir(); f.hdg = Math.atan2(u.x, u.y); mark(); }
  // one second (or less) of flight
  function tick(dt, stick) {
    const w = windAt(wind, f.h);
    if (f.stage === 'climb') { f.e += w.e * dt; f.n += w.n * dt; f.h = Math.min(f.releaseM, f.h + climbRate * dt); f.v = 0; f.sink = -climbRate; if (f.h >= f.releaseM) letGo(); return; }
    if (f.stage === 'landed') return;
    const d = dist(), u = homeDir(), head = -(w.e * u.x + w.n * u.y);
    if (f.stage === 'motor') {   // level at motorH, straight for home, on the battery
      const c = cruise(gl, f.h, head, eta), left = f.battWh - (1 - usable) * f.batteryWh;
      if (!c || d <= HOME_R || left <= 0) { f.stage = 'glide'; f.auto = true; mark(); return; }
      const step = Math.min(dt, left * 3600 / c.P), gone = Math.min(d, (c.v - head) * step);
      f.e += u.x * gone; f.n += u.y * gone; f.motorM += gone; f.battWh -= c.P * step / 3600; f.v = c.v; f.sink = 0; f.hdg = Math.atan2(u.x, u.y); return;
    }
    // gliding: the autopilot picks the speed for the wind and points home; you can take over
    let b;
    if (f.auto) {
      b = bestFor(gl, f.h, d > HOME_R ? head : 0);
      if (d > HOME_R) f.hdg = Math.atan2(u.x, u.y);
    } else {
      f.hdg += (stick.x || 0) * TURN * dt;
      const best = bestFor(gl, f.h, head).CL; b = polar(gl, f.h, Math.max(0.2, Math.min(1.0, best - 0.4 * (stick.y || 0))));
    }
    f.maxMach = Math.max(f.maxMach, b.v / Math.sqrt(1.4 * 287.053 * b.T));
    if (f.auto && d <= HOME_R) {   // over home: circle there, holding against the wind
      if (f.overHomeM === null) f.overHomeM = f.h;
      const ws = Math.hypot(w.e, w.n); if (b.v < ws) { f.e += (w.e / ws) * (ws - b.v) * dt; f.n += (w.n / ws) * (ws - b.v) * dt; }
    } else { f.e += (w.e + b.v * Math.sin(f.hdg)) * dt; f.n += (w.n + b.v * Math.cos(f.hdg)) * dt; if (dist() <= HOME_R && f.overHomeM === null) f.overHomeM = f.h; }
    f.h -= b.sink * dt; f.v = b.v; f.sink = b.sink;
    if (f.h <= f.motorH && f.glideEnd === null) { f.glideEnd = { e: f.e, n: f.n, t: f.t, dist: dist() }; if (dist() > HOME_R && f.battWh > (1 - usable) * f.batteryWh) { f.h = f.motorH; f.stage = 'motor'; f.auto = true; mark(); } }
    if (f.h <= 0) { f.h = 0; f.stage = 'landed'; f.v = 0; f.sink = 0; mark(); }
  }
  f.step = (real, stick = {}) => {
    const moved = Math.hypot(stick.x || 0, stick.y || 0) > 0.15;
    if (f.stage === 'glide') { if (moved) { if (f.auto) f.takeovers++; f.auto = false; f.idle = 0; } else if (!f.auto && (f.idle += real) >= HAND_BACK) f.auto = true; }
    let left = real * f.speed;
    while (left > 1e-9 && f.stage !== 'landed') { const dt = Math.min(1, left), was = f.stage; tick(dt, stick); f.t += dt; left -= dt; f.maxH = Math.max(f.maxH, f.h);
      if (f.t % 30 < dt || f.stage !== was) mark(); }
    return f;
  };
  f.release = () => { letGo(); return f; };
  f.skip = () => { while (f.stage === 'climb') { tick(1, {}); f.t += 1; f.maxH = Math.max(f.maxH, f.h); if (f.t % 30 < 1) mark(); } return f; };
  f.air = () => { const a = isa(f.h), w = windAt(wind, f.h); return { T: a.T - 273.15, p: a.p / 100, rho: a.rho, above: a.p / 9.80665 / 10, wind: Math.hypot(w.e, w.n), pfotzer: f.h >= 15000 && f.h <= 20000 }; };
  f.report = () => ({ stage: f.stage, landed: f.stage === 'landed', fromHome: dist(), releasedM: f.releasedM, maxH: f.maxH, overHomeM: f.overHomeM, glideEnd: f.glideEnd,
    motorM: f.motorM, batteryUsedWh: f.batteryWh - f.battWh, minutes: f.t / 60, maxMach: f.maxMach, takeovers: f.takeovers });
  return f;
}
