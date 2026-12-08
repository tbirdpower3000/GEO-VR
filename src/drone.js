// (0.11.7) Fly drone: how a drone moves over the place, flown with a controller in the usual drone layout ("mode 2").
// Brian, 8 Dec 2026: "build a way to import 3-d model drones and have the ability to test them in the engine"; he chose
// "fly like the real thing". This step flies it simply (the sticks set speeds, eased); the next step puts its weight,
// motors, battery and the wind in. Plain sums with no three.js, so the checks run them in Node.
//
//   left stick  up/down: climb, sink     left/right: turn on the spot
//   right stick up/down: forward, back   left/right: sideways
// It starts sitting on the ground and never goes into it: sunk onto the ground it sets down; ground that rises under it
// lifts it. It stays inside the place.
//
//   const d = droneFly()
//   d.start(x, z, groundY, hdg)        on the ground at x, z; hdg: the way its nose points (radians, 0 = -z, north)
//   d.step(dt, input, groundAt, half)  input { lx, ly, rx, ry } (-1..1); groundAt(x, z): height or NaN; half: half the
//                                      place's width. Moves it; returns nothing.
//   d.tilt()                           { pitch, roll } (radians): how it leans into its speed, for drawing
//   d.ahead()                          x, z of one metre ahead of its nose
export const V_FWD = 16, V_CLIMB = 5, YAW_MAX = 100 * Math.PI / 180, ACC = 9, YAW_ACC = 4, TILT_MAX = 25 * Math.PI / 180, EDGE = 0.02;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), toward = (v, want, rate, dt) => v + clamp(want - v, -rate * dt, rate * dt);

export function droneFly() {
  const d = {
    on: false, x: 0, y: 0, z: 0, hdg: 0, vf: 0, vs: 0, vy: 0, yr: 0, landed: true, t: 0, air: 0, flown: 0, top: 0, high: 0, takeoffs: 0, edgeStops: 0,
    start(x, z, g, hdg) { Object.assign(d, { on: true, x, z, y: Number.isNaN(g) ? 0 : g, hdg: hdg || 0, vf: 0, vs: 0, vy: 0, yr: 0, landed: true }); },
    stop() { d.on = false; d.vf = d.vs = d.vy = d.yr = 0; },
    ahead() { return { x: -Math.sin(d.hdg), z: -Math.cos(d.hdg) }; },
    tilt() { return { pitch: clamp(-d.vf / V_FWD, -1, 1) * TILT_MAX, roll: clamp(-d.vs / V_FWD, -1, 1) * TILT_MAX }; },
    step(dt, inp, groundAt, half) {
      if (!d.on || !(dt > 0)) return; dt = Math.min(dt, 0.1); d.t += dt;
      const lx = clamp(inp.lx || 0, -1, 1), ly = clamp(inp.ly || 0, -1, 1), rx = clamp(inp.rx || 0, -1, 1), ry = clamp(inp.ry || 0, -1, 1);
      const g0 = groundAt(d.x, d.z), g = Number.isNaN(g0) ? d.y : g0;
      // on the ground it only lifts off: the other sticks wait until it is up
      if (d.landed && ly <= 0) { d.vf = d.vs = d.vy = d.yr = 0; d.y = g; return; }
      if (d.landed) { d.landed = false; d.takeoffs++; }
      d.yr = toward(d.yr, -lx * YAW_MAX, YAW_ACC, dt); d.hdg += d.yr * dt; /* (right on the stick is a smaller heading: the map's own sense) */
      d.vf = toward(d.vf, ry * V_FWD, ACC, dt); d.vs = toward(d.vs, rx * V_FWD, ACC, dt); d.vy = toward(d.vy, ly * V_CLIMB, ACC, dt);
      const fx = -Math.sin(d.hdg), fz = -Math.cos(d.hdg), sx = Math.cos(d.hdg), sz = -Math.sin(d.hdg);
      let nx = d.x + (fx * d.vf + sx * d.vs) * dt, nz = d.z + (fz * d.vf + sz * d.vs) * dt;
      const lim = half * (1 - EDGE); if (Math.abs(nx) > lim || Math.abs(nz) > lim) { nx = clamp(nx, -lim, lim); nz = clamp(nz, -lim, lim); d.vf = d.vs = 0; d.edgeStops++; }
      d.flown += Math.hypot(nx - d.x, nz - d.z); d.x = nx; d.z = nz;
      const gn0 = groundAt(d.x, d.z), gn = Number.isNaN(gn0) ? g : gn0;
      d.y += d.vy * dt; if (d.y <= gn) { d.y = gn; if (d.vy < 0 && ly < 0) { d.landed = true; d.vf = d.vs = d.vy = d.yr = 0; } else d.vy = Math.max(0, d.vy); } /* (sinking onto the ground sets it down; ground rising under it only lifts it: the next step makes that a crash) */
      if (!d.landed) d.air += dt;
      d.top = Math.max(d.top, Math.hypot(d.vf, d.vs, d.vy)); d.high = Math.max(d.high, d.y - gn);
    },
  };
  return d;
}
