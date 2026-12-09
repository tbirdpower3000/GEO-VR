// (0.11.10) The iPhone app's Swift view (app 8) runs this very file as a plain script in JavaScriptCore, with its
// "export" words dropped (app/ios/App/App/NativeView.swift, NativeFlight): keep it free of imports.
// (0.10.11, 0.11.9) Jet flight: the camera flown like a real jet. Brian, 8 Dec: "feel like I am in a fighter jet or a
// spaceship from the future when I move around"; "it doesn't need a cockpit or sound effects just the movement of the
// camera" (CORRECTIONS.md C10); then, after trying it: "I want it to bleed in turns, stall and have cockpit warnings"
// (C11). Plain sums with no three.js, so the checks can run them in Node.
//
// The flight model (0.11.9) is a point mass with lift, drag and thrust, the way open flight models such as JSBSim build
// it up from published figures, made simple enough to run every picture on a phone:
//   - Lift: the load the wing can pull (in g) grows with the square of the speed and the thickness of the air:
//     n_avail = (v / vStall)^2 * (air density / sea level's), never past the airframe's gMax.
//   - Drag: parasite drag grows with v^2 (it matches full thrust at vMax); induced drag grows with the load squared and
//     falls with v^2, so a hard turn at low speed bleeds speed fast, and a gentle one at high speed hardly at all.
//   - Thrust: the throttle (triggers) times thrust over mass, thinning with altitude. Climbing trades speed for height.
//   - Stall: pull for more load than the wing can give (or fly too slowly to hold 1 g) and it stalls: lift drops, drag
//     jumps, the nose falls and the wings rock. Ease off the stick (and let the speed build) and it flies again.
//   - Warnings, as a jet's own would give them: STALL, SPEED (close to a stall), PULL UP (ground ahead within a few
//     seconds), OVERSPEED, OVER G. Only the warning: no sound (C10).
// Kept kind to a phone in a viewer (smooth before sharp): the view leans at most LEAN_MAX however far the jet banks, and
// you are still never flown into the ground (lifted over it, at least FLOOR metres up), after PULL UP has warned you.
//
// The controller (src/padmap.js: Tools ring, Jet flight; B or the tool again lands you):
//   left stick left/right  roll (bank); let go and the wings level by themselves
//   left stick down/up     pull back: nose up and a harder turn (more g); push: nose down. Let go and the jet holds its
//                          climb or dive as it is, lifting what a level turn needs
//   right trigger          throttle up;  left trigger: throttle down, and held hard, the air brake. The throttle stays put.
//
//   const f = flight(perf)             perf: src/aircraft-std.js flightPerf(spec) numbers, or none for the defaults
//   f.start(x, z, groundY, facing)     at x, z, GROUND_START metres up; facing: the way you look (radians)
//   f.step(dt, input, groundAt, half, seaY)  input { sx, sy, thr, brk } (-1..1, 0..1); groundAt(x, z): height or NaN;
//                                      half: half the place's width; seaY: what height 0 is above sea level (m)
//   f.lean()                           the view's lean into the bank (radians)
//   f.warn                             { stall, speed, pullUp, overspeed, overG, text } (text: the most urgent, or '')
const D = Math.PI / 180, G = 9.81, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), toward = (v, want, rate, dt) => v + clamp(want - v, -rate * dt, rate * dt);
// The defaults: an F-104A-like jet at the heights this map shows (its published figures come in through perf when the
// F-104 spec is there). vMax is kept to 400 m/s down low, where the real one was limited too.
export const DEFAULTS = { vMax: 400, vStall: 90, gMax: 7.33, accel: 7.5, roll: 120 * D, ceiling: 15000, inducedK: 0.18 };
export const LEAN_MAX = 10 * D, FLOOR = 25, CEIL = 6000, GROUND_START = 300, V_START = 200, THR_START = 0.7, EDGE = 0.1, GAMMA_MAX = 75 * D, BANK_MAX = 85 * D;
export const V_MAX = DEFAULTS.vMax; /* (kept for older callers) */
const WARN_HOLD = 1.5; /* (0.11.14: the least time a warning stays up) */
const OVER_G_S = 2; /* (0.11.22: OVER G only at the very limit: the airframe's top g held this long; a short hard pull no longer warns) */
const PULL_UP_S = 6; /* (seconds to the ground at this rate of descent that sound the PULL UP) */

export function flight(perf) {
  const P = { ...DEFAULTS }; if (perf) for (const k of Object.keys(DEFAULTS)) if (perf[k] != null && Number.isFinite(+perf[k]) && +perf[k] > 0) P[k] = +perf[k];
  const f = {
    P, on: false, x: 0, z: 0, y: 0, v: 0, hdg: 0, bank: 0, pitch: 0, thr: THR_START, n: 1, aoa: 0, g: 1,
    stalled: false, stallT: 0, warnT: 0, overT: 0, stalls: 0, top: 0, lifted: 0, edgeTurns: 0, snaps: 0, flown: 0, t: 0, atEdge: false, bled: 0,
    warn: { stall: false, speed: false, pullUp: false, overspeed: false, overG: false, text: '' }, warned: {},
    start(x, z, g, facing) { Object.assign(f, { on: true, x, z, y: (Number.isNaN(g) ? 0 : g) + GROUND_START, v: V_START, thr: THR_START, hdg: facing || 0, bank: 0, pitch: 0, n: 1, aoa: 0, g: 1, stalled: false, stallT: 0, overT: 0, atEdge: false }); },
    stop() { f.on = false; f.v = 0; f.bank = 0; f.pitch = 0; f.stalled = false; for (const k in f.warn) f.warn[k] = k === 'text' ? '' : false; },
    lean() { return clamp(f.bank * (LEAN_MAX / (60 * D)), -LEAN_MAX, LEAN_MAX); }, /* (turned about the way the nose points: a right bank tips the view right) */
    ahead() { return { x: -Math.sin(f.hdg), z: -Math.cos(f.hdg) }; },
    step(dt, inp, groundAt, half, seaY) {
      if (!f.on || !(dt > 0)) return 0; dt = Math.min(dt, 0.1); f.t += dt;
      const sx = clamp(inp.sx || 0, -1, 1), sy = clamp(inp.sy || 0, -1, 1), up = clamp(inp.thr || 0, 0, 1), dn = clamp(inp.brk || 0, 0, 1);
      // the throttle: moved by the triggers, held where it is left
      f.thr = clamp(f.thr + (up - dn) * 0.6 * dt, 0, 1);
      const alt = Math.max(0, f.y + (seaY || 0)), sigma = Math.exp(-alt / 8500); /* (the air's density against sea level's) */
      // roll: the stick rolls at up to P.roll; let go and the wings come level (a jet's own auto-level, as games give it)
      const rollWant = sx ? sx * P.roll : -clamp(f.bank, -1, 1) * 1.2;
      f.bank = clamp(f.bank + rollWant * dt, -BANK_MAX, BANK_MAX);
      if (f.stalled) f.bank += Math.sin(f.t * 7) * 0.6 * dt; /* (the wings rock in a stall) */
      const nAvail = Math.min(P.gMax, (f.v / P.vStall) ** 2 * sigma); /* (what the wing can give at this speed and height) */
      // let go: what holds the flight path (cos(climb) / cos(bank), as a level turn needs), but never past 90% of the
      // wing's limit, so a steep slow bank sinks instead of stalling; pull: up to a little past the limit (a full yank,
      // slow, stalls), never past gMax; push: down to -2.5 g
      const cg = Math.cos(f.pitch), cb = Math.max(0.15, Math.cos(f.bank)), hold = clamp(cg / cb, -2, Math.min(P.gMax, nAvail * 0.9));
      // (0.11.14) a full pull goes a little past the wing's limit only when slow (under 1.2 x stall speed, fading out by
      // 1.5 x); faster, it flies right at the limit (the hardest turn, the most bleed) without stalling. Brian's 0.11.9
      // run had 77 stalls: a full pull stalled at any speed under about 250 m/s.
      const slow = clamp((f.v / P.vStall - 1.2) / 0.3, 0, 1), top = Math.min(P.gMax, nAvail * (1.12 - 0.13 * slow)), pull = Math.max(0, -sy), push = Math.max(0, sy), nWant = clamp(hold + pull * Math.max(0, top - hold) - push * (hold + 1.5), -2.5, P.gMax);
      f.aoa = nAvail > 0 ? nWant / nAvail : 9; /* (1 = the wing's limit: the critical angle) */
      // stall: past the limit for a moment; out again when the load asked for is well inside the limit
      if (!f.stalled && f.aoa > 1.04 && nWant > 0) { f.stallT += dt; if (f.stallT > 0.5) { f.stalled = true; f.stalls++; } } else if (!f.stalled) f.stallT = 0;
      if (f.stalled && f.aoa < 0.85 && f.v > P.vStall * 1.05) { f.stalled = false; f.stallT = 0; }
      let n = f.stalled ? Math.min(nWant, nAvail * 0.45) : clamp(nWant, -nAvail, nAvail); f.n = n; f.g = n;
      // drag (as accelerations, m/s^2): parasite, matching full thrust at vMax; induced, from the load; more in a stall;
      // the air brake on the left trigger held past halfway
      const A = P.accel, para = A * (f.v / P.vMax) ** 2 * sigma, ind = G * P.inducedK * n * n * (P.vStall / Math.max(f.v, 20)) ** 2 / Math.max(sigma, 0.05);
      const brake = dn > 0.5 && f.thr < 0.05 ? para * 1.5 * (dn - 0.5) * 2 : 0, stallDrag = f.stalled ? G * 0.5 : 0, thrust = A * f.thr * sigma ** 0.7;
      const dv = thrust - para - ind - brake - stallDrag - G * Math.sin(f.pitch); f.bled += Math.max(0, ind - 0.3 * A) * dt; /* (speed given up to turning: the bleed) */
      f.v = clamp(f.v + dv * dt, 20, P.vMax * 1.15); f.top = Math.max(f.top, f.v);
      // the flight path turns by the load: up and down by its share in the vertical, round by its share in the bank
      const vv = Math.max(f.v, 30);
      f.pitch += (G / vv) * (n * Math.cos(f.bank) - cg) * dt; if (f.stalled) f.pitch -= 0.35 * dt; /* (the nose drops in a stall) */
      f.pitch = clamp(f.pitch, -GAMMA_MAX, GAMMA_MAX);
      let turn = (G / vv) * n * Math.sin(f.bank) / Math.max(0.25, Math.cos(f.pitch)) * dt; /* (right bank: a smaller heading) */
      // the map's edge: past 90% of the way out, the nose is turned home (and you are kept inside)
      const r = Math.max(Math.abs(f.x), Math.abs(f.z)), out = r > half * (1 - EDGE);
      if (out) { const home = Math.atan2(f.x, f.z), d = Math.atan2(Math.sin(home - f.hdg), Math.cos(home - f.hdg)); turn = -clamp(d, -0.7 * dt, 0.7 * dt); if (!f.atEdge) f.edgeTurns++; }
      f.atEdge = out; f.hdg -= turn;
      const flat = f.v * Math.cos(f.pitch), a = f.ahead(), ox = f.x, oz = f.z;
      f.x = clamp(f.x + a.x * flat * dt, -half * 0.98, half * 0.98); f.z = clamp(f.z + a.z * flat * dt, -half * 0.98, half * 0.98);
      f.flown += Math.hypot(f.x - ox, f.z - oz); f.y += f.v * Math.sin(f.pitch) * dt;
      // the ground: PULL UP when it is a few seconds away; and still never into it (lifted, at least FLOOR up)
      let g = groundAt(f.x, f.z), gAhead = g; const sink = -f.v * Math.sin(f.pitch);
      for (const s of [0.5, 1, 1.5, 3]) { const h = groundAt(f.x + a.x * flat * s, f.z + a.z * flat * s); if (!Number.isNaN(h)) { gAhead = Number.isNaN(gAhead) ? h : Math.max(gAhead, h); if (s <= 1.5) g = Number.isNaN(g) ? h : Math.max(g, h); } }
      const clear = Number.isNaN(gAhead) ? 1e9 : f.y - gAhead;
      if (!Number.isNaN(g)) { const low = g + FLOOR; if (f.y < low) { const lift = Math.min(low - f.y, Math.max(30, f.v * 1.2) * dt); f.y += lift; f.lifted += lift; if (f.pitch < 0) f.pitch = toward(f.pitch, 0, 1.5, dt); }
        if (f.y < g + 2) { f.y = g + 2; f.snaps++; } /* (a hard floor, whatever the sums say; counted, as it is a jump) */ f.y = Math.min(f.y, g + CEIL); if (f.y >= g + CEIL && f.pitch > 0) f.pitch = toward(f.pitch, 0, 0.5, dt); }
      // the warnings, most urgent first
      const w = f.warn; w.stall = f.stalled; w.pullUp = !f.stalled && (clear < FLOOR * 2 || (sink > 5 && (Number.isNaN(g) ? 1e9 : f.y - g) < sink * PULL_UP_S)); /* (ground within 3 s ahead, or under you within PULL_UP_S at this sink) */
      /* (0.11.14: SPEED is for slow flight only: near the wing's limit and under 1.6 x stall speed, or under 1.2 x; at
         speed a full pull is a hard turn, not a warning. It sounded 106 times in Brian's 0.11.9 run) */
      w.speed = !f.stalled && (f.v < P.vStall * 1.2 || (f.aoa > 0.97 && f.v < P.vStall * 1.6)); w.overspeed = f.v > P.vMax * 1.02; f.overT = Math.abs(n) >= P.gMax * 0.97 ? f.overT + dt : 0; w.overG = f.overT > OVER_G_S; /* (0.11.22: was any pull past 95% of gMax: OVER G 7 times in Brian's 0.11.17 run) */
      const now = w.pullUp ? 'PULL UP' : w.stall ? 'STALL' : w.speed ? 'SPEED' : w.overG ? 'OVER G' : w.overspeed ? 'OVERSPEED' : '';
      /* (0.11.14: a warning stays up at least WARN_HOLD s, unless a more urgent one comes, so one that flickers on and off
         at its edge is one warning, not many) */
      const rank = (t) => ['', 'OVERSPEED', 'OVER G', 'SPEED', 'STALL', 'PULL UP'].indexOf(t);
      if (now === w.text) f.warnT = 0; else if (rank(now) > rank(w.text) || (f.warnT += dt) >= WARN_HOLD) { w.text = now; f.warnT = 0; }
      if (w.text && f.warned.last !== w.text) f.warned[w.text] = (f.warned[w.text] || 0) + 1; f.warned.last = w.text;
      return -turn;
    },
  };
  return f;
}
