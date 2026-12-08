// (0.11.13) Fly drone: how a drone flies over the place, from its own figures: its weight, what its motors can push, its
// battery and the wind. Flown with a controller in the usual drone layout ("mode 2").
// Brian, 8 Dec 2026: "build a way to import 3-d model drones and have the ability to test them in the engine"; he chose
// "fly like the real thing". Plain sums with no three.js, so the checks run them in Node.
//
//   left stick  up/down: climb, sink     left/right: turn on the spot
//   right stick up/down: forward, back   left/right: sideways
// The sticks ask for a speed, as a camera drone's flight controller does (let go, it holds its place). What it can do
// comes from the figures (SPEC_KEYS):
//   - it lifts off only when its motors push more than it weighs; how hard it leans is how fast it gets going;
//   - its top speed in still air is its top speed figure; the drag that sets it is worked out from it and its lean;
//   - the wind pushes it: into the wind it is slower, and in a wind stronger than it can lean into it drifts;
//   - the battery runs down by how hard the motors work (hover time is the figure); at 20 % it warns, at 10 % it says
//     land now, and empty, the motors stop and it falls;
//   - it crashes when it meets the ground faster than CRASH_V (straight into it); sinking slowly onto it sets it down,
//     and the last 2 m down are slowed, as most drones do.
// It stays inside the place.
//
//   const d = droneFly(spec)            spec: SI figures as SPEC_KEYS names them (missing ones from TEMPLATES.mini)
//   d.start(x, z, groundY, hdg)         on the ground at x, z; hdg: the way its nose points (radians, 0 = -z, north)
//   d.setWind({ speed, gust, from })    m/s, m/s, radians clockwise from north (the way it comes from); speed 0: calm
//   d.step(dt, input, groundAt, half)   input { lx, ly, rx, ry } (-1..1); groundAt(x, z): height or NaN; half: half
//                                       the place's width. Moves it; returns nothing.
//   d.tilt()                            { pitch, roll } (radians): how it leans, for drawing
//   d.vf, d.vs, d.vy                    its speeds: forward, sideways (right), up (m/s, over the ground)
//   d.battery                           0..1;  d.warn: '' | 'low' | 'land' | 'empty';  d.crashed: null | { speed, at }
export const G = 9.81, RHO = 1.225, YAW_MAX = 100 * Math.PI / 180, YAW_ACC = 4, KP = 2.5, KI = 1.2, CRASH_V = 3, SLOW_LAST = 2, SLOW_SINK = 1, EDGE = 0.02;
// The figures, in SI. Labels and the units shown in My drones are there (src/drone-page.js); these are what the sums use.
export const SPEC_KEYS = ['massTakeoff', 'thrustMax', 'batteryWh', 'flightTime', 'vMax', 'climb', 'descent', 'tiltMax', 'windMax'];
// Typical figures for three kinds of drone, rounded: not one maker's product, and not measured. Change them to your own.
//   massTakeoff kg, thrustMax N (all motors together), batteryWh, flightTime min (hovering, full to empty), vMax m/s,
//   climb m/s, descent m/s, tiltMax degrees, windMax m/s (the most it is made to fly in)
export const TEMPLATES = {
  mini: { name: 'Mini camera drone, under 250 g', massTakeoff: 0.249, thrustMax: 5.9, batteryWh: 18, flightTime: 30, vMax: 16, climb: 5, descent: 3.5, tiltMax: 30, windMax: 10.7 },
  fpv5: { name: '5-inch FPV quad', massTakeoff: 0.65, thrustMax: 58.8, batteryWh: 28.9, flightTime: 6, vMax: 33, climb: 15, descent: 8, tiltMax: 60, windMax: 14 },
  mapper: { name: 'Mapping quad, about 1 kg', massTakeoff: 1.05, thrustMax: 24.5, batteryWh: 77, flightTime: 30, vMax: 14, climb: 6, descent: 4, tiltMax: 30, windMax: 12 },
};
export const TWR_MIN = 1.3; /* (below this it can hover but not climb or lean much: it is told so) */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), toward = (v, want, rate, dt) => v + clamp(want - v, -rate * dt, rate * dt);

// The figures filled in and checked. ok: false says why it cannot fly, in plain words.
export function specOf(s) {
  const t = TEMPLATES.mini, o = {};
  for (const k of SPEC_KEYS) { const v = s && Number(s[k]); o[k] = Number.isFinite(v) && v > 0 ? v : t[k]; }
  o.tiltMax = clamp(o.tiltMax, 5, 75); o.name = (s && s.name) || '';
  const W = o.massTakeoff * G; o.twr = o.thrustMax / W; o.hoverW = o.batteryWh / (o.flightTime / 60);
  // drag so that leaning all the way in still air ends at its top speed: CdA = 2 m g tan(lean) / (rho v^2)
  o.dragArea = 2 * W * Math.tan(o.tiltMax * Math.PI / 180) / (RHO * o.vMax * o.vMax);
  o.ok = o.twr > 1; o.problem = o.ok ? (o.twr < TWR_MIN ? 'Its motors only just hold it up (' + o.twr.toFixed(2) + ' times its weight): it will climb and turn slowly.' : '')
    : 'Too heavy to fly: its motors push ' + Math.round(o.thrustMax / G * 1000) + ' g and it weighs ' + Math.round(o.massTakeoff * 1000) + ' g. They have to push more than it weighs.';
  return o;
}

export function droneFly(spec) {
  let S = specOf(spec);
  const W = () => S.massTakeoff * G;
  const d = {
    on: false, x: 0, y: 0, z: 0, hdg: 0, vx: 0, vy: 0, vz: 0, vf: 0, vs: 0, yr: 0, landed: true, t: 0, air: 0, flown: 0, top: 0, high: 0, takeoffs: 0, edgeStops: 0,
    battery: 1, iErr: { x: 0, y: 0, z: 0 }, warn: '', crashed: null, crashes: 0, landings: 0, tooHeavy: 0, wind: { speed: 0, gust: 0, from: 0 }, windNow: 0, drift: 0, lean: 0, push: 0, used: 0,
    get spec() { return S; },
    setSpec(s) { S = specOf(s); },
    setWind(w) { d.wind = { speed: Math.max(0, (w && w.speed) || 0), gust: Math.max(0, (w && w.gust) || 0), from: (w && w.from) || 0 }; },
    start(x, z, g, hdg) { Object.assign(d, { on: true, x, z, y: Number.isNaN(g) ? 0 : g, hdg: hdg || 0, vx: 0, vy: 0, vz: 0, vf: 0, vs: 0, yr: 0, landed: true, battery: 1, used: 0, warn: '', crashed: null, lean: 0, push: 0, iErr: { x: 0, y: 0, z: 0 } }); },
    stop() { d.on = false; d.vx = d.vy = d.vz = d.vf = d.vs = d.yr = 0; },
    ahead() { return { x: -Math.sin(d.hdg), z: -Math.cos(d.hdg) }; },
    // the lean that the push takes, turned into its own frame: nose down to go forward, the side it goes down
    tilt() {
      if (d.crashed) return { pitch: 0.5, roll: 1.3 };
      const p = d.pushDir || { x: 0, z: 0 }, fx = -Math.sin(d.hdg), fz = -Math.cos(d.hdg), sx = Math.cos(d.hdg), sz = -Math.sin(d.hdg);
      return { pitch: -(p.x * fx + p.z * fz), roll: -(p.x * sx + p.z * sz) };
    },
    // the wind over the ground now (m/s, x and z): steady, plus gusts that come and go over some seconds
    windAt(t) {
      const w = d.wind; if (!(w.speed > 0 || w.gust > 0)) return { x: 0, z: 0, s: 0 };
      const g = Math.max(0, (Math.sin(t * 0.7) + Math.sin(t * 1.9 + 1)) / 2), s = w.speed + Math.max(0, w.gust - w.speed) * g;
      return { x: -Math.sin(w.from) * s, z: Math.cos(w.from) * s, s }; /* (from north (0) it blows to +z, south) */
    },
    step(dt, inp, groundAt, half) {
      if (!d.on || !(dt > 0)) return; dt = Math.min(dt, 0.1); d.t += dt;
      const lx = clamp(inp.lx || 0, -1, 1), ly = clamp(inp.ly || 0, -1, 1), rx = clamp(inp.rx || 0, -1, 1), ry = clamp(inp.ry || 0, -1, 1);
      const gAt = (x, z) => { const v = groundAt(x, z); return Number.isNaN(v) ? NaN : v; };
      const g0 = gAt(d.x, d.z), g = Number.isNaN(g0) ? d.y : g0;
      if (d.crashed) { d.y = Math.max(g, d.y); return; }
      // on the ground it only lifts off, and only if its motors can lift it
      if (d.landed) {
        d.vx = d.vy = d.vz = d.vf = d.vs = d.yr = 0; d.y = g; d.lean = 0; d.pushDir = null; d.iErr = { x: 0, y: 0, z: 0 };
        if (ly <= 0 || d.battery <= 0) return;
        if (!S.ok) { d.tooHeavy++; return; }
        d.landed = false; d.takeoffs++;
      }
      d.yr = toward(d.yr, -lx * YAW_MAX, YAW_ACC, dt); d.hdg += d.yr * dt; /* (right on the stick is a smaller heading: the map's own sense) */
      const fx = -Math.sin(d.hdg), fz = -Math.cos(d.hdg), sx = Math.cos(d.hdg), sz = -Math.sin(d.hdg);
      // the speed the sticks ask for, over the ground; the last 2 m down are slowed
      const above = d.y - g; let wantY = ly > 0 ? ly * S.climb : ly * S.descent;
      if (wantY < -SLOW_SINK && above < SLOW_LAST) wantY = -Math.max(SLOW_SINK, (S.descent - SLOW_SINK) * above / SLOW_LAST + SLOW_SINK) ;
      const wx = (fx * ry + sx * rx) * S.vMax, wz = (fz * ry + sz * rx) * S.vMax;
      // the push it needs: to reach that speed, hold it up and beat the drag
      const m = S.massTakeoff, k = 0.5 * RHO * S.dragArea, wind = d.windAt(d.t); d.windNow = wind.s;
      const ax = d.vx - wind.x, az = d.vz - wind.z, ay = d.vy, av = Math.hypot(ax, ay, az);
      const Dx = -k * av * ax, Dy = -k * av * ay, Dz = -k * av * az;
      // (as a flight controller does: what is still missing after a while is added up, so a steady wind is held against)
      const I = d.iErr, add = (e, c) => (Math.abs(e) < 2 ? clamp(e * dt, -c, c) : 0); /* (only near the speed asked for, so a hard start doesn't overshoot) */
      I.x = clamp(I.x + add(wx - d.vx, 1), -15, 15); I.z = clamp(I.z + add(wz - d.vz, 1), -15, 15); I.y = clamp(I.y + add(wantY - d.vy, 1), -5, 5);
      let Fy = m * (KP * (wantY - d.vy) + KI * I.y + G) - Dy, Fx = m * (KP * (wx - d.vx) + KI * I.x) - Dx, Fz = m * (KP * (wz - d.vz) + KI * I.z) - Dz;
      // what it can give: the battery's last few per cent weaken the motors; empty, they stop
      const T = S.thrustMax * (d.battery <= 0 ? 0 : Math.min(1, d.battery / 0.03 * 0.3 + 0.7));
      Fy = clamp(Fy, 0, T);
      const hMax = Math.min(Fy * Math.tan(S.tiltMax * Math.PI / 180), Math.sqrt(Math.max(0, T * T - Fy * Fy))), h = Math.hypot(Fx, Fz);
      if (h > hMax) { Fx *= hMax / h; Fz *= hMax / h; }
      const F = Math.hypot(Fx, Fy, Fz); d.push = F / W(); d.lean = Math.atan2(Math.hypot(Fx, Fz), Math.max(1e-9, Fy));
      d.pushDir = F > 0 ? { x: Math.sin(d.lean) * (Math.hypot(Fx, Fz) > 1e-9 ? Fx / Math.hypot(Fx, Fz) : 0), z: Math.sin(d.lean) * (Math.hypot(Fx, Fz) > 1e-9 ? Fz / Math.hypot(Fx, Fz) : 0) } : null;
      d.vx += (Fx + Dx) / m * dt; d.vz += (Fz + Dz) / m * dt; d.vy += ((Fy + Dy) / m - G) * dt;
      // the battery: hover power at hover, more the harder the motors push (as push to the power 1.5)
      const P = S.hoverW * Math.pow(Math.max(0, d.push), 1.5); d.used += P * dt / 3600; d.battery = Math.max(0, 1 - d.used / S.batteryWh);
      d.warn = d.battery <= 0 ? 'empty' : d.battery < 0.1 ? 'land' : d.battery < 0.2 ? 'low' : '';
      // move; stop at the place's edge
      let nx = d.x + d.vx * dt, nz = d.z + d.vz * dt;
      const lim = half * (1 - EDGE); if (Math.abs(nx) > lim || Math.abs(nz) > lim) { nx = clamp(nx, -lim, lim); nz = clamp(nz, -lim, lim); d.vx = d.vz = 0; d.edgeStops++; }
      d.flown += Math.hypot(nx - d.x, nz - d.z); d.x = nx; d.z = nz; d.y += d.vy * dt;
      d.vf = d.vx * fx + d.vz * fz; d.vs = d.vx * sx + d.vz * sz;
      d.drift = Math.max(d.drift, Math.hypot(d.vx - wx, d.vz - wz) * (rx === 0 && ry === 0 ? 1 : 0));
      // the ground: how fast it meets it, straight into the slope
      const gn0 = gAt(d.x, d.z), gn = Number.isNaN(gn0) ? g : gn0;
      if (d.y <= gn) {
        const e = 0.5, gx = (gAt(d.x + e, d.z) - gAt(d.x - e, d.z)) / (2 * e) || 0, gz = (gAt(d.x, d.z + e) - gAt(d.x, d.z - e)) / (2 * e) || 0, nl = Math.hypot(gx, 1, gz);
        const into = -(-gx * d.vx + d.vy - gz * d.vz) / nl; d.y = gn;
        if (into > CRASH_V) { d.crashed = { speed: Math.round(into * 10) / 10, at: Math.round(d.t * 10) / 10 }; d.crashes++; d.vx = d.vy = d.vz = d.vf = d.vs = d.yr = 0; d.pushDir = null; return; }
        if ((ly < 0 && d.vy <= 0) || d.battery <= 0) { d.landed = true; d.landings++; d.vx = d.vy = d.vz = d.vf = d.vs = d.yr = 0; d.pushDir = null; }
        else d.vy = Math.max(0, d.vy);
      }
      if (!d.landed) d.air += dt;
      d.top = Math.max(d.top, Math.hypot(d.vx, d.vy, d.vz)); d.high = Math.max(d.high, d.y - gn);
    },
  };
  return d;
}
