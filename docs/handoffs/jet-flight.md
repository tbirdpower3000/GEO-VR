# Jet flight: handoff (8 Dec 2026)

What was built in the thread "Build jet flight with a cockpit" (later "Build jet-like camera flight"), for the next
person or AI thread that works on flight in GEO-VR.

## What it is

Fly over the place you are viewing like a jet. In the headset: LB opens the Tools ring, Jet flight is first, A takes
off (or say "Geo, take off"). B, or the tool again, lands you where you are. A pick on the ground, Where I am (Y) or a
change of place also lands you.

## Versions and pull requests

| Version | PR | What |
|---|---|---|
| 0.10.11 | 98 | First flight: camera only, speed, bank, climb, lifted over ground, turned home at the map's edge |
| 0.11.7 | 112 | Fix: in the iPhone app ARKit's small head steps landed the jet at once ("it doesn't start"); Jet flight first in the ring; checks that wait for state |
| 0.11.9 | 116 | Flies like a jet: lift and drag, bleed in turns, stalls, warnings (C11) |
| 0.11.14 | 121 | No freezes starting or landing (the plane's lights stay in the scene); stalls and SPEED only when slow; warnings held 1.5 s |
| 0.11.16 | 126 | Flying on a hot phone, the ground is drawn with fewer triangles |
| 0.11.20 | 133 | While flying, A, X, Y and the D-pad's places and turns do nothing (C6) |
| 0.11.22 | next | OVER G only at the very limit: the top g held over 2 s (was 7 in one flight) |

## Brian's rules for flight

- C10 (8 Dec): "it doesn't need a cockpit or sound effects just the movement of the camera". No cockpit frame and no
  sound. (The F-104 thread rewords C10 to allow its plane model and the 1st/3rd person views.)
- C11 (8 Dec): "I want it to bleed in turns, stall and have cockpit warnings. 1st and 3rd person view". The warnings
  are shown on a card with a controller rumble, still no sound.
- C6: nothing on RB (his is broken). New functions go in the Tools ring (src/padmap.js TOOLS). Y stays Where I am.

## Controls (0.11.9)

| Input | Does |
|---|---|
| Left stick left/right | Roll (bank). Let go and the wings level |
| Left stick back / forward | Pull: nose up and a harder turn (more g). Push: nose down. Let go and the climb or dive holds |
| Right trigger / left trigger | Throttle up / down; it stays where left. Left trigger held with the throttle shut: air brake |
| B | Land |

## Key files

- `src/flight.js`: the model, plain sums, no three.js (Node-testable). `flight(perf)`, `start`, `step(dt, input, groundAt, half, seaY)`, `lean()`, `warn`. The view reads `fl.x/y/z, hdg, bank, pitch` (keep the names: the F-104 view uses them).
- `src/draw-worker.js`, section "jet flight": flyStart, flyEnd, flyLand, flyStep, flyStats. Flight's heading is folded into `northYaw` (the world turns round you), and the compass easing is paused while flying.
- `src/view/flight-warn.js`: the warning card (hud-kit glass), fixed to the camera.
- `src/main.js`: triggers sent while held (`{ thr: [lt, rt] }`), the warning rumble (`{ rumble }`), the voice line, the report's "Jet flight:" line.
- `tests/quick/23-jet-flight.cjs`, `tests/corrections.test.cjs` (C10, C11), `scripts/fly-bench.cjs` (a flat-out flight timed on a computer; `--chrome` on the PC).

## The model in one paragraph

The load the wing can give is (v / vStall)^2 times the air density ratio, capped at gMax. Induced drag is
g * K * n^2 * (vStall / v)^2, so hard turns at low speed bleed speed fast. Parasite drag matches full thrust at
vMax. Neutral stick holds the flight path, up to 90% of the wing's limit. Full stick asks for 112% of the limit, so a
full pull when slow stalls the jet. A stall comes after a quarter second past 104% of the limit and ends below 80% at
1.05 times vStall. Defaults are F-104A-like (vMax 400 m/s down low, vStall 90, gMax 7.33, thrust/mass 7.5 m/s^2).
Sources: JSBSim's aerodynamics notes (a stall shows mainly as a drag rise) and the FlightGear F-104 linear model.
War Thunder's code is closed and was not used.

## Measured

- PC (RTX 3060, Chrome WebGPU), 0.10.11, 40 s flat out with photos on: 75 pictures a second (the screen's cap), none
  late. 0.11.9 not yet timed on the PC; its own sums cost well under a millisecond.
- Nothing has been tried on a phone.

## Open items and gotchas

- Phone run wanted: take off, a hard turn, a stall, a dive to PULL UP, B to land, then Copy report (the Jet flight
  line has stalls, speed bled and warnings).
- Any `setMode('stand', x, z)` with a new spot used to land the jet; now only `m !== 'stand'` lands it. A new
  "jump" path must call `flyEnd()` itself.
- PULL UP looks only 3 s ahead along the nose, plus 6 s of sink under you. Take-off is over the highest ground in the
  first 3 km ahead, so a mountain in front does not warn at once.
- The F-104 thread owns the plane model, 1st/3rd person views and `assets/models/f104.json` / `src/aircraft-std.js`
  (`flightPerf`).
- The native Swift view (iPhone app) has no Tools ring or flight. Brian paused the Swift version on 8 Dec.
