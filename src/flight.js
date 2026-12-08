// (0.10.11) Jet flight: the camera flies over the place like a fighter jet or a spaceship (Brian, 8 Dec: "feel like I am in
// a fighter jet or a spaceship from the future when I move around"; and, the same morning: "it doesn't need a cockpit or
// sound effects just the movement of the camera", CORRECTIONS.md C10). Only the camera moves: nothing is drawn round you.
// Plain sums with no three.js, so the checks can run them in Node (tests/corrections.test.cjs).
//
// The controller (src/padmap.js: Tools ring, Jet flight; B or the tool again lands you):
//   left stick left/right  bank and turn (the view leans a little into the turn, never more than LEAN_MAX)
//   left stick up/down     climb, dive
//   right trigger          faster;  left trigger: slower (let go of both and the speed holds, like a spaceship)
// Kept gentle for a phone in a viewer (smooth before sharp): every change is eased, the turn is at most 40 degrees a
// second, and you are never flown into the ground: you are lifted over hills ahead of you, at least FLOOR metres up.
//
//   const f = flight()                 a jet at rest
//   f.start(x, z, groundY, facing)     at x, z, GROUND_START metres over the ground; facing: the way you look (radians)
//   f.step(dt, input, groundAt, half)  input { sx, sy, thr, brk } (-1..1, 0..1); groundAt(x, z): height or NaN;
//                                      half: half the place's width (the map's edge). Returns the turn (radians) made.
//   f.lean()                           the view's lean into the turn (radians)
export const V_MAX = 400, V_START = 70, ACCEL = 90, BRAKE = 140, TURN_MAX = 40 * Math.PI / 180, BANK_MAX = 55 * Math.PI / 180;
export const LEAN_MAX = 10 * Math.PI / 180, PITCH_MAX = 35 * Math.PI / 180, FLOOR = 25, CEIL = 6000, GROUND_START = 120, EDGE = 0.1;
const D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), toward = (v, want, rate, dt) => v + clamp(want - v, -rate * dt, rate * dt);

export function flight() {
  const f = {
    on: false, x: 0, z: 0, y: 0, v: 0, hdg: 0, bank: 0, pitch: 0, top: 0, lifted: 0, edgeTurns: 0, snaps: 0, flown: 0, t: 0, atEdge: false,
    start(x, z, g, facing) { Object.assign(f, { on: true, x, z, y: (Number.isNaN(g) ? 0 : g) + GROUND_START, v: V_START, hdg: facing || 0, bank: 0, pitch: 0, atEdge: false }); },
    stop() { f.on = false; f.v = 0; f.bank = 0; f.pitch = 0; },
    lean() { return clamp(f.bank * (LEAN_MAX / BANK_MAX), -LEAN_MAX, LEAN_MAX); }, /* (turned about the way the nose points: a right bank tips the view right) */
    // where the nose points, on the map: x, z of one metre ahead
    ahead() { return { x: -Math.sin(f.hdg), z: -Math.cos(f.hdg) }; },
    step(dt, inp, groundAt, half) {
      if (!f.on || !(dt > 0)) return 0; dt = Math.min(dt, 0.1); f.t += dt;
      const sx = clamp(inp.sx || 0, -1, 1), sy = clamp(inp.sy || 0, -1, 1), thr = clamp(inp.thr || 0, 0, 1), brk = clamp(inp.brk || 0, 0, 1);
      // speed: the right trigger pushes it up (harder pull, faster), the left one down; nothing pressed, it holds
      f.v = clamp(f.v + (thr * thr * ACCEL - brk * BRAKE) * dt, 0, V_MAX); f.top = Math.max(f.top, f.v);
      // bank and pitch eased toward the stick's
      f.bank = toward(f.bank, sx * BANK_MAX, 2.2, dt); f.pitch = toward(f.pitch, sy * PITCH_MAX, 1.6, dt);
      let turn = (f.bank / BANK_MAX) * TURN_MAX * dt; /* (turning right is a smaller heading: the map's own sense) */
      // the map's edge: past 90% of the way out, the nose is turned home (and you are kept inside)
      const r = Math.max(Math.abs(f.x), Math.abs(f.z)), out = r > half * (1 - EDGE);
      if (out) { const home = Math.atan2(f.x, f.z), d = Math.atan2(Math.sin(home - f.hdg), Math.cos(home - f.hdg));
        turn = -clamp(d, -TURN_MAX * dt, TURN_MAX * dt); if (!f.atEdge) f.edgeTurns++; }
      f.atEdge = out; f.hdg -= turn;
      const flat = f.v * Math.cos(f.pitch), a = f.ahead(), ox = f.x, oz = f.z;
      f.x = clamp(f.x + a.x * flat * dt, -half * 0.98, half * 0.98); f.z = clamp(f.z + a.z * flat * dt, -half * 0.98, half * 0.98);
      f.flown += Math.hypot(f.x - ox, f.z - oz);
      f.y += (f.v * Math.sin(f.pitch) + sy * 15) * dt; /* (the stick climbs a little even when slow) */
      // never into the ground: the highest ground under you and up to 1.5 s ahead, plus the floor; lifted smoothly
      let g = groundAt(f.x, f.z); for (const s of [0.5, 1, 1.5]) { const h = groundAt(f.x + a.x * flat * s, f.z + a.z * flat * s); if (!Number.isNaN(h)) g = Number.isNaN(g) ? h : Math.max(g, h); }
      if (!Number.isNaN(g)) { const low = g + FLOOR; if (f.y < low) { const up = Math.min(low - f.y, Math.max(30, f.v * 1.2) * dt); f.y += up; f.lifted += up; if (f.pitch < 0) f.pitch = toward(f.pitch, 0, 3, dt); }
        if (f.y < g + 2) { f.y = g + 2; f.snaps++; } /* (a hard floor, whatever the sums say; counted, as it is a jump) */ f.y = Math.min(f.y, g + CEIL); }
      return -turn;
    },
  };
  return f;
}
