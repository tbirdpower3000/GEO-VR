// (0.11.12) Ring run: a small game for jet flight that times your reactions (Brian, 8 Dec: "add in code to measure
// reaction time", then "maybe create a small game for the plane"). Tools ring, Ring run: you take off (or keep flying)
// and rings come up one at a time over the real ground, off to one side of the nose. Each ring times you from the moment
// it shows to your first move of the left stick toward it: that is your reaction time. Fly through it (or past it) and
// the next one comes up. Ten rings a round; the card at the end gives how many you flew through and your reactions.
// Kept fair for a phone in a viewer and for the jet's real turn (0.11.9 flight model): rings are big (80 m from the
// middle to the edge of the hole; 0.11.16, after Brian's first run got 0 of 5 through), about 10 s of flight ahead and 8 to 20 degrees off the nose, never low over the
// ground, and away from the map's edge (out there the ring is on the side that turns you back in).
// Also timed here: a flight warning (STALL, PULL UP..., when the jet has them) to your first stick or trigger move.
// Plain sums with no three.js, so the checks run them in Node (tests/quick/28-ring-run.cjs).
//
//   const g = ringRun(seed)
//   g.start(n)                                  a round of n rings (10 if not given)
//   g.step(dt, jet, input, groundAt, half, now) jet: { x, y, z, hdg, v } (src/flight.js); input: { sx, sy, thr, brk };
//                                               now: ms. Returns what happened: '', 'show', 'through', 'missed', 'done'
//   g.ring                                      the ring now: { x, y, z, nx, nz, side, shownAt, react }, or null
//   g.warn(text, input, now)                    each picture in flight: the warning shown now ('' for none)
//   g.sum()                                     what the report and the end card need
export const RINGS = 10, RADIUS = 80, AHEAD_S = 10, MIN_AHEAD = 800, MAX_AHEAD = 3200, SIDE_MIN = 8, SIDE_MAX = 20, OVER = 90, GIVE_UP = 25000, MOVED = 0.35;
const D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mid = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[(s.length - 1) >> 1]; };

export function ringRun(seed) {
  let r = (seed >>> 0) || 1; const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; }; /* (a fixed seed in the checks; the clock's in the game) */
  const g = {
    on: false, n: RINGS, i: 0, ring: null, through: 0, missed: 0, wrong: 0, held: 0, reacts: [], rounds: 0, done: 0, best: 0, startT: 0, endT: 0,
    warnNow: '', warnAt: 0, warnReacts: [], warnMissed: 0, warns: 0, warnHeld: [], warnBusy: 0, lastRound: null,
    start(n) { Object.assign(g, { on: true, n: n || RINGS, i: 0, ring: null, through: 0, missed: 0, wrong: 0, held: 0, reacts: [], startT: 0, endT: 0 }); g.rounds++; },
    stop() { if (!g.on) return; g.on = false; g.ring = null; g.lastRound = g.round(); }, /* (landed mid-round: the round so far is kept) */
    // a new ring, off to one side of the nose, about AHEAD_S seconds of flight ahead
    place(jet, groundAt, half, now, inp) {
      const ax = -Math.sin(jet.hdg), az = -Math.cos(jet.hdg), dist = clamp(Math.max(jet.v, 60) * AHEAD_S, MIN_AHEAD, MAX_AHEAD);
      let side = rnd() < 0.5 ? -1 : 1; let ang = (SIDE_MIN + rnd() * (SIDE_MAX - SIDE_MIN)) * D;
      const at = (s) => { const h = jet.hdg - s * ang; return { x: jet.x - Math.sin(h) * dist, z: jet.z - Math.cos(h) * dist }; }; /* (a right turn is a smaller heading, as in src/flight.js) */
      const far = (q) => Math.max(Math.abs(q.x), Math.abs(q.z)), lim = half * 0.75;
      if (far(jet) > half * 0.3 || far(at(side)) > lim) { if (far(at(-side)) < far(at(side))) side = -side;
        const home = Math.atan2(jet.x, jet.z), off = Math.abs(Math.atan2(Math.sin(home - jet.hdg), Math.cos(home - jet.hdg))); ang = clamp(off * 0.4, ang, 30 * D); } /* (out toward the map's edge: the side that turns you back in, so its turn home does not spoil the ring) */
      let p = at(side);
      p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim);
      // high enough over the ground under it and on the way to it, near the jet's own height
      let gTop = -Infinity; for (let k = 0; k <= 4; k++) { const h = groundAt(jet.x + (p.x - jet.x) * k / 4, jet.z + (p.z - jet.z) * k / 4); if (!Number.isNaN(h)) gTop = Math.max(gTop, h); }
      const y = Math.max(jet.y + (rnd() - 0.5) * 60, (gTop === -Infinity ? 0 : gTop) + OVER + RADIUS);
      const dx = p.x - jet.x, dz = p.z - jet.z, l = Math.hypot(dx, dz) || 1; /* (the ring faces the way you will come at it) */
      g.ring = { x: p.x, y, z: p.z, nx: dx / l, nz: dz / l, side, shownAt: now, react: null, wrong: false, along: l, px: jet.x, py: jet.y, pz: jet.z };
      if (inp && (inp.sx || 0) * side > MOVED) { g.ring.react = -1; g.held++; } /* (the stick already held that way: not a reaction, not timed) */
      if (!g.startT) g.startT = now; return 'show';
    },
    step(dt, jet, inp, groundAt, half, now) {
      if (!g.on || !jet) return '';
      if (!g.ring) return g.place(jet, groundAt, half, now, inp);
      const R = g.ring, sx = inp.sx || 0;
      // the reaction: the first stick move past MOVED toward the ring's side (a move the wrong way first is counted)
      if (R.react == null) { if (sx * R.side > MOVED) { R.react = now - R.shownAt; g.reacts.push(R.react); }
        else if (sx * R.side < -MOVED && !R.wrong) { R.wrong = true; g.wrong++; } }
      // through or past: the jet crosses the ring's flat side; where it crossed says through or not
      const along = (jet.x - R.x) * -R.nx + (jet.z - R.z) * -R.nz; /* (metres still to go, the way the ring faces) */
      let out = '';
      if (along <= 0 && R.along > 0) { const f = R.along / (R.along - along), off = Math.hypot(R.px + (jet.x - R.px) * f - R.x, R.py + (jet.y - R.py) * f - R.y, R.pz + (jet.z - R.pz) * f - R.z);
        out = off <= RADIUS ? 'through' : 'missed'; }
      else if (now - R.shownAt > GIVE_UP) out = 'missed'; /* (flown off the other way) */
      R.along = along; R.px = jet.x; R.py = jet.y; R.pz = jet.z;
      if (!out) return '';
      if (out === 'through') g.through++; else g.missed++; g.i++; g.ring = null;
      if (g.i >= g.n) { g.on = false; g.done++; g.endT = now; g.best = Math.max(g.best, g.through); g.lastRound = g.round(); return 'done'; }
      return out;
    },
    // a warning shown: timed from when it came up to the first stick or trigger move
    warn(text, inp, now) {
      // (0.11.16, Brian's 0.11.12 run: "answered in 0.02 s" was the stick already pulled as the warning came) a control
      // already past MOVED when the warning shows does not count until it has come back and moved again
      const c = [Math.abs(inp.sx || 0), Math.abs(inp.sy || 0), inp.thr || 0, inp.brk || 0];
      if (text && !g.warnNow) { g.warnNow = text; g.warnAt = now; g.warns++; g.warnHeld = c.map((v) => v > MOVED); if (g.warnHeld.some(Boolean)) g.warnBusy++; }
      else if (text && text !== g.warnNow) { g.warnNow = text; g.warns++; } /* (one warning after another, no gap: the same moment to answer, timed from the first) */
      else if (!text && g.warnNow) { if (g.warnAt) g.warnMissed++; g.warnNow = ''; g.warnAt = 0; } /* (gone before a fresh move) */
      if (g.warnNow && g.warnAt) { c.forEach((v, k) => { if (v <= MOVED) g.warnHeld[k] = false; });
        if (now > g.warnAt && c.some((v, k) => v > MOVED && !g.warnHeld[k])) { g.warnReacts.push(now - g.warnAt); g.warnAt = 0; } }
    },
    round() { const t = g.reacts.filter((v) => v >= 0); return { rings: g.i, of: g.n, through: g.through, mid: Math.round(mid(t)), best: t.length ? Math.round(Math.min(...t)) : 0, slow: t.length ? Math.round(Math.max(...t)) : 0, timed: t.length, wrong: g.wrong, early: !g.on && g.i < g.n, s: g.startT ? Math.round(((g.endT || g.startT) - g.startT) / 1000) : 0 }; },
    sum() { const w = g.warnReacts; return { on: g.on, side: g.ring ? g.ring.side : 0, rounds: g.rounds, done: g.done, best: g.best, now: g.on ? g.round() : g.lastRound, warns: g.warns, warnTimed: w.length, warnMid: Math.round(mid(w)), warnSlow: w.length ? Math.round(Math.max(...w)) : 0, warnMissed: g.warnMissed, warnBusy: g.warnBusy }; },
  };
  return g;
}
// the run report's line (src/main.js, reportText), and the few words for its "In short" line
const sec = (ms) => (ms / 1000).toFixed(2) + ' s';
export function ringLine(s) {
  if (!s || (!s.rounds && !s.warns)) return 'Your reactions: not timed (Tools ring, Ring run: a round of ten rings in jet flight)';
  const r = s.now, parts = [];
  if (r && !r.rings && r.early) parts.push('Ring run: landed before the first ring was reached' + (r.timed ? '; reaction to it ' + sec(r.mid) : ''));
  else if (r) parts.push((s.on ? 'Ring run under way: ' : 'Ring run: ') + r.through + ' of ' + r.rings + ' rings flown through' + (s.on ? ' so far' : r.early ? ' (landed before the round of ' + r.of + ' ended)' : '') + (r.timed ? '; reaction to a ring ' + sec(r.mid) + ' (middle), best ' + sec(r.best) + ', slowest ' + sec(r.slow) + ' over ' + r.timed + (r.timed === 1 ? ' ring' : ' rings') : '; no reaction timed') + (r.wrong ? '; ' + r.wrong + ' first moves the wrong way' : '') + (s.rounds > 1 ? '; ' + s.rounds + ' rounds started, ' + s.done + ' finished, best ' + s.best + ' through' : ''));
  if (s.warns) parts.push('flight warnings: ' + s.warns + ', answered by a fresh stick or trigger move (one begun after the warning) in ' + (s.warnTimed ? sec(s.warnMid) + ' (middle), slowest ' + sec(s.warnSlow) + ' over ' + s.warnTimed + (s.warnTimed === 1 ? ' warning' : ' warnings') : 'none') + (s.warnMissed ? ', ' + s.warnMissed + ' gone before a fresh move' : '') + (s.warnBusy ? '; ' + s.warnBusy + ' came with the stick or a trigger already held' : ''));
  return 'Your reactions: ' + parts.join('; ');
}
export function ringShort(s) { const r = s && s.now; return r && r.rings ? 'Ring run ' + r.through + ' of ' + r.rings + (r.timed ? ', reaction ' + Math.round(r.mid) + ' ms' : '') : ''; }
