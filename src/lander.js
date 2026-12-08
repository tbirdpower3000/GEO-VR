// The Apollo 11 lunar module, as plain sums (Brian, 8 Dec: "recreate the Apollo 11 Eagle landing", with an easy mode
// and a hard mode that uses the real lander computer; plan: the "Apollo 11 landing in GEO-VR" doc). Step 1 of that plan:
// the lander's flight and an autopilot that flies the real descent from the start of the burn, with no pictures.
// No three.js, so the checks run it in Node (tests/lander.test.cjs). The figures come from assets/models/lm5.json
// (each with its source and accuracy, rule C8); a figure missing there falls back to the defaults below.
//
// The flight is in the plane of the orbit: down-range and up, over a round Moon (so the orbit's speed holds you up at
// the start, as it did). Positions are measured from the landing spot: x is metres along the ground to it (negative
// before it), h is height above it. The engine pushes along the way the lander points; it can turn at TURN_RATE.
//
// The autopilot copies the shape of Apollo's own descent guidance (Klumpp, "Apollo lunar descent guidance", 1974):
// in each phase it aims for a target place, speed and push at a set time ahead, and the push it asks for now is worked
// out from where it is (a curve through now and the target, redone every step). Phases, as the 1969 computer named them:
//   P63 braking    from the start of the burn (PDI) to "high gate", engine first at 10% for 26 s, then held at the
//                  fixed full setting until the push asked for falls into the throttle's range, then throttled
//   P64 approach   high gate to "low gate", the lander pitched up so the crew can see the spot
//   P66 last part  Easy and Hard: flown by hand (not in this step). For the checks, an automatic version: stop moving
//                  sideways, then come down at a set rate (Apollo's P65 did this; it was never used on a flight)
// The phase targets are our own, chosen to land the 1969 times; Luminary 099's real targets come with hard mode.
//
//   const lm = lander(spec)        spec: the lm5.json figures (optional)
//   lm.startPdi()                  the state at the start of powered descent (Apollo 11's orbit, see PDI below)
//   lm.step(dt)                    one step of the autopilot and the flight; returns lm.phase
//   lm.t, lm.x, lm.h, lm.vx, lm.vh, lm.mass, lm.fuel, lm.throttle (0..1 of full), lm.pitch (radians, 0 = upright),
//   lm.pilot = { rate, tilt }      (easy mode) unset: the autopilot flies P66 as above. Set: the pilot flies P66 by hand, forgiving:
//                                  rate is the wanted down-rate (m/s, negative; held near the ground to no faster than a gentle
//                                  touchdown), tilt the lean wanted (radians, positive leans forward; 0: the autopilot holds you
//                                  still over the ground). The engine and its throttle stay automatic.
//   lm.events: [{ t, what }] (throttle down, P64, P66, contact, out of fuel), lm.landed, lm.crashed
export const MOON_R = 1737400, MU = 4.9028e12, G0 = 9.80665; /* (mean radius m; GM m^3/s^2) */
export const DEFAULTS = { thrustMax: 45040, throttleMin: 0.10, throttleMax: 0.60, isp: 311, massPdi: 14950, fuelPdi: 8100, contactProbe: 1.73 };
// the state at the start of powered descent: about 15 km up at the low point of a 15 by 110 km orbit (1695 m/s), facing
// back along the path. RANGE0: how far the landing spot is along the ground, chosen so the throttle comes down about when
// it did in 1969 (tests/lander.test.cjs prints the result beside the 1969 figures)
export const PDI = { h: 15240, vh: 0, RANGE0: 470000 };
// the phase targets: x (m, before the spot), h (m), vx, vh (m/s), ax, ah (m/s^2) and the jerk along the ground jx (m/s^3)
// at the end of the phase; the jerk sets how long the phase takes (timeToGo)
export const TARGETS = {
  P63: { jx: -0.002, x: -7600, h: 2300, vx: 170, vh: -42, ax: -1.4, ah: 0.25 },
  P64: { jx: 0.002, x: -90, h: 150, vx: 22, vh: -4.5, ax: -0.25, ah: 0.08 },
};
export const SWITCH_TGO = 12, TURN_RATE = 8 * Math.PI / 180, IGNITION_LOW = 26, P66_RATE = -0.9, P66_SLOW = 30, P66_TILT = 20 * Math.PI / 180, PILOT_TILT = 15 * Math.PI / 180, PILOT_SOFT = 0.5; /* (PILOT_SOFT: m/s down allowed at the ground at most, rising 1 m/s for each 10 m of height) */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// how long to go in a phase, as Apollo's guidance worked it out: the time that makes the curve along the ground end with
// the target jerk (jx). With s the time to go:  jx s^3 - 6 ax s^2 + (6 vx + 18 vxT) s + 24 (x - xT) = 0
export function timeToGo(x, vx, tg) {
  const f = (s) => tg.jx * s ** 3 - 6 * tg.ax * s * s + (6 * vx + 18 * tg.vx) * s + 24 * (x - tg.x);
  let lo = 0.01, hi = 2000; if (f(lo) * f(hi) > 0) return 0; /* (no time ahead fits: the phase is over) */
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

// a curve from (p, v) now to (pT, vT, aT) in T seconds (a quartic in time); returns the push it needs now
export function aimAccel(p, v, pT, vT, aT, T) {
  // p(t) = p + v t + a t^2/2 + j t^3/6 + s t^4/24; solve for a, j, s from the three end conditions
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const M = [[1, T, T2 / 2], [T, T2 / 2, T3 / 6], [T2 / 2, T3 / 6, T4 / 24]], b = [aT, vT - v, pT - p - v * T];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(M), Mx = M.map((r, i) => [b[i], r[1], r[2]]);
  return det(Mx) / d;
}

export function lander(spec) {
  const fig = { ...DEFAULTS };
  if (spec && spec.figures) for (const k of Object.keys(fig)) { const f = spec.figures[k]; if (f && typeof f.value === 'number') fig[k] = f.value; }
  const lm = {
    fig, t: 0, x: 0, h: 0, vx: 0, vh: 0, mass: fig.massPdi, fuel: fig.fuelPdi, throttle: 0, pitch: 0, dir: 0, phase: 'off',
    events: [], landed: false, crashed: false, fullSet: true, phaseT0: 0, used: 0, pilot: null,
    startPdi() {
      Object.assign(lm, { t: 0, x: -PDI.RANGE0, h: PDI.h, vh: PDI.vh, mass: fig.massPdi, fuel: fig.fuelPdi, throttle: fig.throttleMin, phase: 'P63', phaseT0: 0,
        events: [], landed: false, crashed: false, fullSet: true, used: 0 });
      lm.vx = Math.sqrt(MU * (2 / (MOON_R + PDI.h) - 2 / (2 * MOON_R + PDI.h + 110000))); /* (vis-viva at the low point of the orbit) */
      lm.dir = Math.PI / 2; /* (the push points back along the path, flat) */
      lm.pitch = lm.dir;
      return lm;
    },
    // easy mode starts at the approach: the sums run from the start of the burn to P64, at once. Returns the phase.
    startApproach(dt = 0.1) { lm.startPdi(); lm.pilot = null; for (let i = 0; i < 20000 && lm.phase === 'P63'; i++) lm.step(dt); return lm.phase; },
    note(what) { lm.events.push({ t: +lm.t.toFixed(1), what }); },
    // what pulls the lander down here, less what its speed along a round Moon holds it up by
    gEff() { const r = MOON_R + lm.h; return MU / (r * r) - lm.vx * lm.vx / r; },
    // the push (m/s^2, along the ground and up) the autopilot wants now
    want() {
      const g = lm.gEff();
      if (lm.phase === 'P63' || lm.phase === 'P64') {
        const tg = TARGETS[lm.phase], T = Math.max(timeToGo(lm.x, lm.vx, tg), 4); lm.tgo = T;
        return { ax: aimAccel(lm.x, lm.vx, tg.x, tg.vx, tg.ax, T), ah: aimAccel(lm.h, lm.vh, tg.h, tg.vh, tg.ah, T) + g };
      }
      if (lm.pilot) { // P66 flown by hand (easy mode): the pilot sets the way down and the lean, the engine follows
        const rate = clamp(lm.pilot.rate, -(PILOT_SOFT + lm.h * 0.1), -0.2), ahT = g + clamp((rate - lm.vh) * 0.8, -1.2, 1.2), tilt = lm.pilot.tilt || 0;
        return { ax: Math.abs(tilt) > 0.02 ? ahT * Math.tan(clamp(tilt, -PILOT_TILT, PILOT_TILT)) : clamp(-lm.vx * 0.5, -1.5, 1.5), ah: ahT };
      }
      // P66 (automatic, for the checks): stop moving sideways, hold a slow steady way down
      const rate = lm.h > P66_SLOW ? Math.min(-1.5, -lm.h / 20) : P66_RATE;
      return { ax: clamp(-lm.vx * 0.5, -1.5, 1.5), ah: g + clamp((rate - lm.vh) * 0.8, -1.2, 1.2) };
    },
    step(dt) {
      if (lm.phase === 'off' || lm.landed || lm.crashed) return lm.phase;
      const w = lm.want(), m = lm.mass, need = Math.hypot(w.ax, w.ah) * m / fig.thrustMax;
      // the throttle: 10% for the first 26 s, then the fixed full setting until what is asked for drops under the
      // throttle's top (Luminary's "throttle recovery"), then follow what is asked for between its limits
      if (lm.t < IGNITION_LOW) lm.throttle = fig.throttleMin;
      else if (lm.fullSet) { lm.throttle = 1; if (need < fig.throttleMax * 0.95) { lm.fullSet = false; lm.note('throttle down'); } }
      else if (lm.phase === 'P63' && need > fig.throttleMax * 1.05) { lm.fullSet = true; lm.throttle = 1; lm.note('full throttle again'); } /* (as Luminary did when more push was needed than the throttle's range gives) */
      else lm.throttle = clamp(need, fig.throttleMin, fig.throttleMax);
      if (lm.fuel <= 0) { lm.throttle = 0; if (!lm.events.some((e) => e.what === 'out of fuel')) lm.note('out of fuel'); }
      // the way it points: toward the push asked for (angle from straight up; positive leans the push back along x),
      // turned no faster than TURN_RATE
      let aim = Math.atan2(-w.ax, w.ah);
      if (lm.phase === 'P66') aim = clamp(aim, -P66_TILT, P66_TILT); /* (near the ground the lander is never leaned far over) */
      lm.dir += clamp(aim - lm.dir, -TURN_RATE * dt, TURN_RATE * dt);
      lm.pitch = lm.dir;
      const F = lm.throttle * fig.thrustMax, a = F / m;
      const ax = -Math.sin(lm.dir) * a, ah = Math.cos(lm.dir) * a - lm.gEff();
      const r = MOON_R + lm.h, ahC = ah, axC = ax - lm.vh * lm.vx / r; /* (along a round Moon, sinking turns some speed along into speed down) */
      lm.vx += axC * dt; lm.vh += ahC * dt;
      lm.x += lm.vx * dt * (MOON_R / r); lm.h += lm.vh * dt;
      const burnt = F / (fig.isp * G0) * dt; lm.fuel -= burnt; lm.mass -= burnt; lm.used += burnt;
      lm.t += dt;
      // the phases change when their time is up
      if (lm.phase === 'P63' && lm.tgo <= SWITCH_TGO) { lm.phase = 'P64'; lm.phaseT0 = lm.t; lm.note('P64'); }
      else if (lm.phase === 'P64' && lm.tgo <= SWITCH_TGO) { lm.phase = 'P66'; lm.phaseT0 = lm.t; lm.note('P66'); }
      // the probes under the footpads touch first (the "contact light"); then the engine is stopped
      if (lm.h <= fig.contactProbe) {
        lm.note('contact'); lm.landed = Math.abs(lm.vh) <= 3 && Math.abs(lm.vx) <= 1.2; lm.crashed = !lm.landed;
        lm.throttle = 0; lm.phase = 'down';
      }
      return lm.phase;
    },
  };
  return lm;
}
