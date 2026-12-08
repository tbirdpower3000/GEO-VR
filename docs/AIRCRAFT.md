# The GEO-VR aircraft standard (version 1)

One way to say how a plane, a drone or a helicopter flies, so every flying thing in GEO-VR is described the same way and
every figure can be traced back to where it came from. Brian, 8 Dec 2026: "can we use real flight characteristics from
online too" and "lets standardize that". The code is `src/aircraft-std.js`; `tests/aircraft.test.cjs` checks it in the
"checks" job.

## The file

A `.json` beside the model's `.glb` (the mesh standard, `docs/MESHES.md`), for example `assets/models/f104.json` beside
`assets/models/f104.glb`:

| Field | What it holds |
|---|---|
| `standard`, `v` | `"geo-vr-aircraft"`, `1` |
| `kind` | `plane`, `drone`, `helicopter` or `lander` |
| `name` | what it is called, and which version the figures are for |
| `model` | the `.glb` beside it (metres, y up, nose to -z, lowest point at y = 0) |
| `figures` | the real figures (below), each `{ value, unit, source, accuracy }` |
| `game` | what GEO-VR chooses itself where no figure is published, each `{ value, why }`; the why says it is a game choice |
| `sources` | each `{ id, title, url, fix }`: `fix` is `{ url, label }` to correct it at the source, or `{ none: why }` (rule C8) |
| other blocks | allowed, for a thing's own needs (the lunar module's `events1969` timings); the checker reads only the fields here |
| `seat` | optional: the pilot's eye in the model, `{ value: [x, y, z], unit: "m" }`, for the 1st person view |

Rules:

- Each figure has a fixed unit (the table below). The checker refuses any other.
- Each figure names a source in the list and says how accurate it is, in plain words. Where sources differ, say by how much.
- A figure no source gives is left out, or written as `"value": null` with a `why`. It is never made up. Where the game
  needs a number anyway, it goes under `game`, said as a game choice.
- No place: no GPS position, ever (as in the mesh standard).
- When the `.glb` is beside it, its length, span and height must match the model within 10% (height: within 40%, since a
  model may be drawn wheels up).

## The figures and their units

| Figure | Unit | What it is |
|---|---|---|
| `length` | m | nose to tail |
| `span` | m | wing tip to wing tip (a drone: across the arms or rotor tips) |
| `height` | m | ground to the top, standing |
| `massEmpty`, `massTakeoff`, `massMax` | kg | empty; a normal take-off; the most it may take off at |
| `thrustMax` | N | the most thrust: a jet with afterburner; a drone **all its motors together** |
| `thrustDry` | N | a jet without afterburner |
| `vMax`, `vCruise`, `vStall` | m/s | top speed (say at what height), cruising speed, slowest it flies |
| `climb`, `descent` | m/s | fastest climb from low down; fastest safe descent (drones) |
| `ceiling` | m | service ceiling, above sea level |
| `gMax` | g | the most load it is built for |
| `rollRate`, `turnRate` | deg/s | fastest roll; fastest steady turn |
| `range` | km | how far on one load of fuel or battery |
| `batteryWh` | Wh | battery size (drones) |
| `flightTime` | min | time in the air on one battery or tank |
| `windMax` | m/s | the strongest wind it can fly in (drones) |
| `motors` | count | how many motors or rotors (drones) |
| `propDiameter` | m | one propeller, tip to tip (drones) |
| `dragArea` | m2 | drag coefficient times the front area (Cd x A) |
| `hoverPower` | W | power drawn to hover (drones) |
| `cameraFov` | deg | its camera, corner to corner across (drones) |
| `massPdi`, `fuelPdi`, `propDescent` | kg | a lander's mass and propellant left when the powered descent starts; its full descent propellant |
| `isp` | s | specific impulse of a rocket engine |
| `throttleMin`, `throttleMax` | fraction | the lowest and highest usable throttle, as a share of `thrustMax` (0 to 1) |
| `contactProbe` | m | length of a lander's probes that touch the ground first |

A figure the list does not have is added here and in `FIGURES` in `src/aircraft-std.js`, with its unit, in the same
pull request.

## How the flight uses it

`flightPerf(spec)` turns a spec into plain numbers for the flight sums (SI units, angles in radians): `vMax`, `vStall`,
`climb`, `ceiling`, `gMax`, `roll`, `turn`, `mass`, `dragArea`, and `accel` (thrust over take-off mass). Then come the
game's own choices (a `game` key ending in `Deg` is turned into radians and loses the `Deg`). A real figure always wins
over a game choice of the same name. The sums (`src/flight.js`, the jet flight thread's) keep their own defaults for
anything missing.

## Checking a file

    node scripts/check-aircraft.cjs assets/models/f104.json

It prints PASS or FAIL, then one line for each problem. It also checks the model beside the spec against the mesh
standard.

## The F-104 (assets/models)

- The model is GEO-VR's own, made in Blender from `scripts/blender/f104.py` (a detailed pass by Opus, checked by Fable). It is a true-size shape after the
  published size and layout, with no markings. Run it again to rebuild the `.glb`:
  `blender -b -P scripts/blender/f104.py -- assets/models/f104.glb`.
- The figures are the F-104A's, from the Smithsonian's record of the ex-NASA F-104A, This Day in Aviation and the
  Federation of American Scientists. They were checked on 8 Dec 2026 from search results only: the cloud machine that
  wrote them could not open those pages. Each figure says how far the sources differ.
- Roll rate, sustained turn rate and the g limit were not found in a source. They are game choices, under `game`.
- In the app it shows in Tools: Sources as "Jet flight: the F-104 and its figures" (`src/sources.js`, id `aircraft`).

## Not done yet

- My drones (PR 107) is to use this format for its specs card and drone templates.
- Only the size is checked against the model. The checker cannot know whether a speed is right: the sources can.
