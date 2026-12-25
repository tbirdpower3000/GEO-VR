# GEO-VR code map

Read this first. It says where things live, which files to open for a kind of change, and how to avoid clashing
with the other pull requests that are open at the same time. Every file in `src/` is listed below; a check
(`node tests/codemap.test.cjs`, in the "checks" job) fails when a new file in `src/` is not named here.

Sizes are as of 0.10.1 (8 Dec 2026). A size in tokens is about the size in KB divided by 4, times 1,000.

## How the app is put together

- `index.html` is the start page and Settings, with all of its styling inside it (lines 17 to 418 are CSS).
- `src/main.js` is the page's thread: sensors (motion, GPS, compass), the controller, voice, the hand finder's thread,
  ARKit in the iPhone app, field notes, weather, the run report, and the messages to and from the view.
- `src/draw-worker.js` is the view, drawn in a thread of its own: the terrain, detail on demand, what a pick does,
  building the scene and drawing each picture. The page talks to it only by `postMessage`. Its parts are in
  `src/view/` (listed below): the lenses, the cards that float ahead, the panels at your feet, the Tools ring, the
  guide, earthquakes, the LiDAR scan, note pins, your hand and hand moves.
- How a part in `src/view/` reaches the view's own values: `src/draw-worker.js` fills `V` (`src/view/state.js`) with a
  getter for each name a part needs (search draw-worker for `Object.defineProperties(V`, one name a line, a to z). A
  part writes `V.mode`, `V.scene`, `V.hint(...)`. A part that needs a name not there yet adds one line to that list.
  Parts import each other directly (`import { hint } from './hud.js'`).
- `src/tile-worker.js`, `src/scan-worker.js`, `src/hand-worker.js` and `src/rock-worker.js` are the other threads.
- `sw.js` keeps the page on the phone for use with no signal. It takes the version from its own address (`sw.js?v=`), so
  the version is written only in `src/main.js`. Its `CORE` list names every file in `src/` (subfolders too), one a line
  (the quick test checks it).
- No build step. three.js r178 comes from jsDelivr, pinned. Workers import by full address.

## Where to change what

| To change... | Open these | Usually also touches |
|---|---|---|
| What a controller button does | `src/padmap.js` | `src/main.js` (padRead), `src/draw-worker.js` (command), `src/view/tools-ring.js`, `scripts/pad-bench.cjs` (a made-up controller through all of it) |
| The Tools wheel (LB): groups, then a group's tools (0.11.19) | `src/padmap.js` (TOOLS, TOOL_GROUPS: a new tool goes in both), `src/view/tools-ring.js` | `src/main.js` (toolsShow, toolsNearest) |
| A voice command | `src/main.js` (voiceCommand) | draw-worker (command) |
| A card that floats in the headset | `src/view/hud.js` | |
| The guided first 30 seconds | `src/guide.js` | `src/view/flight-warn.js` | 2 | Jet flight's warnings in the headset: STALL, PULL UP, SPEED, OVER G, OVERSPEED |
| `src/hab/atmosphere.js` | 2 | Balloon drop: the air at any height to 47 km (1976 standard atmosphere); sums only |
| `src/hab/bays.js` | 2 | Balloon drop: the glider's four swap-in payload bays (one mount, one plug) and a check that a load-out fits its size, weight, balance and power limits; sums only |
| `src/hab/balloon.js` | 2 | Balloon drop: gas fill, neck lift, burst height (CUSF method), the climb drifting with the wind; sums only |
| `src/hab/glider.js` | 2 | Balloon drop: the glider's speed and sink in thin air from its aircraft spec, best speed into a wind, powered cruise; sums only |
| `src/hab/mission.js` | 2 | Balloon drop: the whole mission from the parts (climb, release, glide home, motor); sums only |
| `src/hab/winds.js` | 2 | Balloon drop: wind by height (typical winter and summer presets; a forecast drops in with fromLevels); sums only |
| `src/hab/drop.js` | 4 | Balloon drop: the flight a step at a time for the view (20 times faster, let go or skip, the stick takes over from the autopilot, the landing report); sums only |
| `src/view/deep-time.js` | 9 | Deep time in the view: the card with that time's map, and the sea drawn over the ground |
| `src/view/guide-card.js` |
| A map layer draped on the ground | `src/layers.js` | `src/sources.js`, `index.html` (Settings, Map layers) |
| Earthquakes | `src/quakes.js` | `src/view/quakes.js`, `src/main.js` (quakesAsk) |
| Weather | `src/weather.js` | `src/main.js` (wxRefresh), `src/view/hud.js` (showWeather) |
| What rock (aim the ring, see the rock's name, age and kind) | `src/view/rock-lens.js` | `src/padmap.js` (TOOLS), draw-worker (command 'rock') |
| Under the ground | `src/under.js` | draw-worker (underToggle, underColumn) |
| Deep time (the spot millions of years ago) | `src/deeptime.js`, `src/view/deep-time.js` | `src/padmap.js` (TOOLS), `src/sources.js` (deep-rock, deep-plates) |
| The full-size view's extras (compass band, peaks, sun) | `src/standing.js`, `src/peaks.js` | |
| Far ground detail, close-up detail | `src/lod.js`, draw-worker section "detail on demand" | `src/tile-worker.js` |
| How the terrain and sky look | `src/looks.js` | |
| The Earth globe, the Moon globe | `src/globe.js` (body param) | draw-worker section "the Earth globe"; Tools entry in `src/padmap.js`; Moon pack in `assets/moon/` |
| Buildings and city 3D | `src/city3d.js`, `src/city-ui.js` | `src/vendor/3d-tiles.js` (made by a script, do not edit) |
| Data sources, accuracy and edit links (rule C8) | `src/sources.js`, `src/sources-ui.js` | `src/view/sextant.js` | 16 | The Sextant in the view: the drawn sky, the ring's sight (A), the card with the star fix against the GPS |
| `src/view/sources-card.js` |
| The phone test tour and the heat test | `src/tour.js` | `src/main.js` section "phone tests", `index.html` (Settings, Phone tests) |
| Field notes | `src/notes.js` | `src/main.js` section "field notes", `src/view/note-pins.js` |
| LiDAR scan in the viewer | `src/arkit.js`, `src/scan-worker.js`, `src/scans.js`, `src/vsmap.js`, `src/dip.js` | `src/view/scan.js` |
| Scan and compare (a scan against the USGS lidar, what changed) | `src/compare.js`, `src/view/compare-card.js` | `src/scan-worker.js` (lidarFetch, finish), `src/view/scan.js` (lidarAsk) |
| How every saved 3D scan is written (the mesh standard: .glb, metres, frame, source, no place) | `src/mesh-std.js`, `docs/MESHES.md` | `src/scans.js` (toGlb, scanInfo), `tests/mesh.test.cjs`, `scripts/check-mesh.cjs` |
| Scan a rock (rock.html) | `src/rock.js`, `src/rock-fuse.js`, `src/rock-worker.js`, `src/rock-fake.js` | |
| How fast the app answers (press or head reading to the picture) | `src/lag.js` | draw-worker (lagStep), `src/main.js` (padHit, reportText) |
| Ring run (the reaction game in jet flight) | `src/ring-run.js`, `src/view/ring-run.js` | `src/padmap.js` (TOOLS), draw-worker (controls, command 'rings') |
| My drones (add a drone's 3D model, true size, how it flies (its figures), the test wind; keeping it bakes the mesh the view flies) | `src/drone-page.js`, `src/drone-file.js`, `src/drones.js`, `drones.html` | `tests/drones.test.cjs`, `tests/quick/31-drones.cjs` |
| Fly drone (Tools ring: your drone over the place; chase, its camera, watch; wind from `src/main.js` droneWindNow, battery and crash words) | `src/view/drone.js`, `src/drone.js` | `src/padmap.js` (TOOLS), `src/main.js` (padRead: right stick and D-pad while it flies), draw-worker (controls, command), `tests/quick/32-fly-drone.cjs` |
| Balloon drop sums (the space project's balloon-launched glider: air, wind, balloon, glider, mission; one job a file, swap a part without touching the rest) | `src/hab/atmosphere.js`, `src/hab/winds.js`, `src/hab/balloon.js`, `src/hab/glider.js`, `src/hab/mission.js`, `src/hab/bays.js` | `assets/models/hab-glider.json` (the glider's figures), `tests/hab.test.cjs` |
| Balloon drop in the headset (Tools ring, Fly: the glider climbs under the balloon, lets go, glides or motors home; one card ahead) | `src/view/balloon-drop.js`, `src/hab/drop.js` | `src/padmap.js` (TOOLS), draw-worker (command, pick, controls, stats), `tests/quick/41-balloon-drop.cjs` |
| See-through (the camera in both eyes: Room, Walk) | `src/view/pass-through.js`, `src/pass-cam.js` | `src/padmap.js` (TOOLS), draw-worker (command 'pass') |
| A standalone headset (Meta Quest, WebXR): Enter VR, its Touch controllers and hands (pointing, grabbing), Comfort, its eyes | `src/xr.js`, `src/view/xr-hands.js`, `src/view/xr-eyes.js` | `src/main.js` (drawStart, start, xrInput, padRead), draw-worker (xrPose, draw), `src/padmap.js` (CARDS, setScheme, schemeWords), `src/device.js`, `tests/quick/42-quest.cjs` |
| The Pi microscope (its live picture in the headset; the controller drives focus, the stage, light, zoom, snapshots) | `src/microscope.js`, `src/view/microscope.js`, `pi/geo_pi.py` (runs on the Pi); without the headset: `scope.html` + `src/scope-page.js` | `src/padmap.js` (TOOLS), `src/main.js` (padRead: scopePad), `src/microscope-ui.js` + `index.html` (Settings, Microscope), `docs/PI-MICROSCOPE.md`, `pi/test_geo_pi.py`, `tests/quick/39-microscope.cjs` |
| The Sextant (star sights, a star fix against the GPS) | `src/sky.js`, `src/view/sextant.js`, `assets/sky/` (VR Portal Sky viewer's stars and constellation lines) | `src/padmap.js` (TOOLS), draw-worker (command 'sextant', pick), `src/main.js` (sextantLine), `src/sources.js` (sky) |
| Jet flight | `src/flight.js` (the flight model and its warnings) | draw-worker section "jet flight", `src/view/flight-warn.js`, `src/padmap.js` (TOOLS), `src/main.js` (padRead: the triggers) |
| Apollo 11 landing (step 1: the lander's flight and autopilot; plan: the "Apollo 11 landing in GEO-VR" doc) | `src/lander.js` | `assets/models/lm5.json` (the figures, each with its source), `tests/lander.test.cjs` |
| Jet flight's plane (the F-104), 3rd and 1st person, its exhaust | `src/view/jet-plane.js` | `assets/models/f104.glb` (made by `scripts/blender/f104.py`), draw-worker "jet flight" (planeStep), `src/main.js` (D-pad up: jetView) |
| How a plane or drone flies, as figures with sources (the aircraft standard) | `src/aircraft-std.js`, `docs/AIRCRAFT.md` | `assets/models/f104.json`, `tests/aircraft.test.cjs`, `scripts/check-aircraft.cjs` |
| Moon landing (easy: the autopilot, then you fly the last part) | `src/view/moon-landing.js`, `src/lander.js` (lm.pilot, startApproach) | draw-worker (command 'moonland', controls, setMode 'moonland'), `src/padmap.js` (TOOLS), `assets/models/lm5.glb`, `assets/moon/` |
| Hand moves | `src/gestures.js` | `src/view/hand-moves.js`, `src/view/hand.js` |
| The lenses | `src/view/lenses.js` (VR Portal's own, from VR-Portal-WebGpu's `src/draw-worker.js`: change it there first) | |
| The run report (Copy report) | `src/main.js` (reportText) | `scripts/report-row.cjs`, `REPORTS.md` |
| Offline packs | `src/packs.js`, `sw.js` | |
| Phone to computer | `src/stream.js`, `src/link.js`, `src/pc.js`, `pc.html` | `docs/STREAM.md` |
| The start page and Settings look | `index.html` (its CSS), `src/ui.js` | `src/pad-nav.js` (the controller there) |
| How any card, label or readout in the headset looks | `src/hud-kit.js` | `docs/hud-style.md`; data cards: `src/view/hud.js` `hint(title, line, spec)` and `srcLine(id)` |
| The virtual wearer: tours played on a computer with a fake phone and controller (a test aid, not the app) | `tests/tours/*.tour` (the moves), `tests/sim/tour.cjs` (reads and plays them) | `tests/sim/fake-phone.js` (glide), `scripts/sim.cjs` (`--tour=name`, `--record=name`, `--pad=real`), `tests/quick/35-tours.cjs`, `tests/quick/36-tour-record.cjs` |
| The random wearer (random presses and moves from the controller map; nightly, report only) | `scripts/random-wearer.cjs` | `tests/sim/tour.cjs`, `.github/workflows/random-wearer.yml` |
| The iPhone app's native part | `app/ios/App/App/CapacitorView.swift`, `app/ios/App/App/NativeView.swift` (the native view), `src/barometer.js` | `app/README.md`; build only when Brian asks |

The sections still in draw-worker start with a line `// ---------- name ----------`; search for the name. In order:
the terrain; map layers; detail on demand; what you look at; moving (blink); easier controls (command); building the
scene; each picture; the Earth globe.

`src/main.js` has fewer markers. Search for these names: `handStart` (hand finder), `onArPose` (ARKit), `showNotes`
(field notes), `showScans` (saved scans), `drawStart` (starting the view), `start` (Start), `padRead` (controller),
`voiceCommand` and `wakeIn` (voice), `wxRefresh` (weather), `reportText` (the run report), `window.geoVR` (what the tests
reach).

## The files most pull requests touch (clash hotspots)

Of the 30 pull requests merged before 0.10.1, these files were changed by:

| File | PRs (of 30) | Size | Why it clashes |
|---|---|---|---|
| `sw.js` | 22 | 6 KB | The version line and the one-line `CORE` list (fixed: version from its address, one file a line) |
| `src/main.js` | 22 | 88 KB | The version line (now the only one), and long lines holding many things each |
| `src/draw-worker.js` | 21 | 172 KB (now 106 KB) | Most features had a section here (now split: the parts are in `src/view/`) |
| `tests/quick.test.cjs` | 21 | 142 KB | Every feature added its checks to this one file (fixed: now one file a feature in `tests/quick/`) |
| `index.html` | 11 | 76 KB | Settings rows and CSS in one file |

Until those are split (see the plan in the pull request that added this map), to keep clashes small:

- Fetch main and branch from it just before you start, and again before you push.
- Change the version in `src/main.js` only (`sw.js` takes it from there), and only once, in the last commit.
- Add a new feature as a new file in `src/` (or `src/view/`, for something drawn in the view) with a short header comment,
  and keep its lines in draw-worker and main.js to a few calls into that file. Add the new file to `sw.js`'s `CORE` list and to this map.
- Do not reformat or re-wrap lines you are not changing.
- Put a new feature's quick checks in a new file in `tests/quick/` (the next free number), not in an existing one.

## Every file in src/

| File | KB | What it is |
|---|---|---|
| `src/arkit.js` | 8 | ARKit in the iPhone app: the head's turn and position, Apple's hand finder, the LiDAR scan |
| `src/barometer.js` | 8 | The app's native part as the page sees it: barometer, and that page and app match |
| `src/city-ui.js` | 4 | Settings, Map layers: Buildings and city 3D |
| `src/city3d.js` | 11 | Buildings and city 3D in the view (3D Tiles), optional, online only |
| `src/aircraft-std.js` | 6 | The aircraft standard: a plane's or drone's figures, each with unit, source and accuracy; the checker; the figures for the flight sums |
| `src/compare.js` | 10 | Scan and compare: a LiDAR scan lined up on the USGS lidar map, what changed |
| `src/deeptime.js` | 7 | Deep time: sea or land at a spot millions of years ago (rock record), where it was (plate model), the steps back |
| `src/device.js` | 2 | What it is running on (Quest, iPhone, iPad, Android, computer) and each one's main controls; sums only |
| `src/dip.js` | 4 | Strike and dip of a rock face (LiDAR step 2): the sums |
| `src/drone.js` | 6 | Fly drone: how the drone flies from its figures (weight, thrust, battery, top speed), the wind, crashes; typical drones (TEMPLATES); sums only |
| `src/drone-file.js` | 5 | My drones: what a drone's 3D file is (.glb, .gltf, .obj, .stl), its units and up side, checked with no three.js |
| `src/drone-page.js` | 12 | My drones (`drones.html`): add a drone's model, see it turning at true size, fix up and nose, keep it |
| `src/drones.js` | 2 | My drones: the drones kept on this device (IndexedDB), each with its file, size, source and licence |
| `src/draw-worker.js` | 106 | The view, in its own thread (see its sections above; its parts are in `src/view/`) |
| `src/flight.js` | 8 | Jet flight's model: lift, drag, thrust, the bleed in turns, stalls, warnings, never into the ground, turned home at the edge |
| `src/gestures.js` | 4 | Hand moves read from the hand finder's points |
| `src/glb-mesh.js` | 4 | Reads a small .glb into one coloured mesh, with no loader (the F-104; the shape My drones bakes) |
| `src/globe.js` | 13 | The Earth and Moon globes, from the Planetary Modeling Atlas |
| `src/guide.js` | 4 | The guided first 30 seconds: its steps |
| `src/hud-kit.js` | 15 | The headset's one look: every card, label, legend, button prompt and fade (rules: `docs/hud-style.md`) |
| `src/hand-worker.js` | 6 | The hand finder's thread. VR Portal's own: change it there first |
| `src/lag.js` | 2 | How fast the app answers: a controller press, or a head reading, to the picture drawn (middle and worst) |
| `src/lander.js` | 7 | The Apollo 11 lunar module: its flight from the start of the burn and the autopilot (P63, P64, P66), no pictures yet |
| `src/layers.js` | 3 | Map layers draped over the terrain: the list |
| `src/link.js` | 11 | The phone-to-computer link, shared by both sides |
| `src/lod.js` | 5 | Far ground drawn with fewer triangles |
| `src/looks.js` | 13 | How the terrain, sky and air are drawn |
| `src/main.js` | 88 | The page's thread (see above) |
| `src/mesh-std.js` | 6 | The mesh standard: the block every saved .glb carries, the place as an OGC GeoPose (beside it only), the file checker |
| `src/native-view.js` | 4 | The app's native view (Swift): its start-page button, the app 9 "Draw with" tiles, the ways in (scenes, hooks) and its figures |
| `src/native-photos.js` | 4 | (app 9) Aerial photos stitched over each place for the Swift view, and Where I am's tiles |
| `src/native-geo.js` | 4 | (app 9) Quakes, peak names and distance rings for the Swift view: the page's data, labels, and the hook that places them |
| `src/notes.js` | 5 | Field notes and voice memos, kept on the phone |
| `src/packs.js` | 9 | Offline map packs |
| `src/pad-nav.js` | 6 | The start page and Settings with the controller: focus frame, A, B, prompt strip |
| `src/padmap.js` | 4 | The controller's buttons and the Tools ring, in one place |
| `src/pass-cam.js` | 4 | See-through, the page's side: opens the back camera and hands its pictures to the view |
| `src/microscope.js` | 8 | The Pi microscope, the page's side: fetches its pictures, sends the controller's commands (focus, Y/X stage, light, zoom, snapshot), the report line |
| `src/microscope-ui.js` | 2 | Settings, Microscope: the Pi's address and key (kept on the phone), Save and test |
| `src/pc.js` | 19 | The computer's page (pc.html) |
| `src/peaks.js` | 3 | Peak names round a place |
| `src/quakes.js` | 6 | Earthquakes from the USGS catalogue |
| `src/ring-run.js` | 7 | Ring run: a round of rings over the ground in jet flight, your reaction to each timed; flight warnings timed too |
| `src/rock-fake.js` | 4 | A made-up rock for Scan a rock on a computer and in the checks |
| `src/rock-fuse.js` | 15 | Scan a rock: LiDAR distances merged into a shape |
| `src/rock-worker.js` | 6 | Scan a rock's own thread |
| `src/rock.js` | 18 | Scan a rock's page (rock.html) |
| `src/scope-page.js` | 6 | The Microscope page (`scope.html`): drive the Pi microscope from the phone or a computer, buttons and keys; the Pi's pin map (/pins) |
| `src/scan-worker.js` | 11 | The LiDAR scan's pieces, made ready to draw, in their own thread |
| `src/scans.js` | 12 | Saved LiDAR scans, kept on the phone |
| `src/sky.js` | 12 | The Sextant's sums: the navigational stars, the Sun, sight reduction, the star fix (no view needed) |
| `src/sound.js` | 3 | Sound cues (tick, pick, back, open, alert), made on the spot; Settings > Sounds |
| `src/sources-ui.js` | 2 | Settings, Data sources |
| `src/sources.js` | 13 | Where each piece of data comes from, its accuracy, where to correct it |
| `src/standing.js` | 13 | The full-size view's extras: compass band, peak names, rings, sun |
| `src/stream.js` | 7 | Send to a computer: the phone's side |
| `src/tiff.js` | 7 | Reads the US lidar service's TIFF heights |
| `src/tile-worker.js` | 12 | Elevation tiles turned into terrain, in its own thread |
| `src/tour.js` | 3 | Phone tests (Settings > Phone tests): the test tour's steps and the heat test's rungs, for the report |
| `src/ui.js` | 27 | The start page's look and feel |
| `src/under.js` | 19 | Under the ground: the hole at your feet and its rock column |
| `src/vsmap.js` | 6 | A LiDAR scan against the elevation map |
| `src/weather.js` | 7 | Weather alerts and the latest weather (US only) |
| `src/xr.js` | 13 | A standalone headset (WebXR), the page's side: finds it, opens its session, runs the view on the page's thread, sees what is in your hands (Touch controllers, bare hands, an Xbox controller) and reads it |
| `src/wmm.js` | 5 | The World Magnetic Model: magnetic against true north |
| `src/view/compare-card.js` | 8 | Scan and compare in the view: the change colours' card and Tools, Compare |
| `src/view/drone.js` | 6 | Fly drone in the view: your drone at true size, flown with the sticks; chase, its own camera, or watch it |
| `src/view/guide-card.js` | 7 | The guided first 30 seconds: the card in the headset |
| `src/view/hand-moves.js` | 3 | Hand moves in the view: drags that turn and zoom the table |
| `src/view/hand.js` | 3 | Your hand, drawn as the camera sees it |
| `src/view/hud.js` | 15 | The cards that float ahead (one column), hints, weather, Listening, the button card |
| `src/view/jet-plane.js` | 8 | Jet flight's plane: the F-104 drawn where you fly, behind it or in its seat, its afterburner and smoke |
| `src/view/lenses.js` | 10 | Each eye's picture fitted to the viewer's lenses; easing the eyes when late or hot. VR Portal's own |
| `src/view/moon-landing.js` | 9 | Moon landing (easy mode) in the view: the lunar module, the Moon, the card, the triggers and stick for the last part |
| `src/view/note-pins.js` | 3 | Field note pins in the view, and dropping a note |
| `src/view/pass-through.js` | 4 | See-through in the view: the camera picture behind the place (Room) or over it (Walk), at its true size |
| `src/view/microscope.js` | 3 | The Pi microscope in the view: its picture on a screen ahead of you, a frame that flashes on a snapshot |
| `src/view/panels.js` | 12 | The panels at your feet (the places, the way back), and the text panel maker every card uses |
| `src/view/quakes.js` | 7 | Earthquakes in the view: rings, depth dots, the picked quake's card |
| `src/view/scan.js` | 10 | The LiDAR scan in the view, the scan against the map, strike and dip |
| `src/view/ring-run.js` | 4 | Ring run in the view: the ring, its cards, the round's end |
| `src/view/rock-lens.js` | 11 | What rock: the card under the ring naming the rock there (name, age, kind), from Macrostrat |
| `src/view/sources-card.js` | 4 | The Sources card in the headset (rule C8) |
| `src/view/xr-eyes.js` | 3 | A standalone headset (WebXR), the view's side: the head from the headset, and each eye drawn to it |
| `src/view/xr-hands.js` | 13 | A standalone headset (WebXR), the view's side of your hands: the line you point along, its beam and ring, grabbing the table, the controllers and hands drawn, the darkened rim (Comfort) |
| `src/view/state.js` | 0.4 | `V`: the view's own values, as the parts read them |
| `src/view/tools-ring.js` | 3 | The Tools ring drawn in the headset |
| `src/view/balloon-drop.js` | 7 | Balloon drop in the view: Tools ring, Fly; the card ahead with the flight's side view, readouts and landing report; A lets go, X skips the climb, the left stick steers |
| `src/vendor/3d-tiles.js` | 200 | Made by `scripts/vendor-3d-tiles.cjs`. Do not edit or read it |
| `src/vendor/astronomy.js` | 117 | Astronomy Engine 2.1.19 (MIT), the Sky viewer's copy, made a module by `scripts/vendor-astronomy.cjs`. Do not edit or read it |

## Elsewhere

- `tests/quick.test.cjs`: the quick check's runner (about 15 s on a fast machine); its checks are in `tests/quick/`, one
  file a feature, run in number order (`ONLY=geology,quakes` runs just those, after the first three). `tests/corrections.test.cjs`: Brian's corrections (CORRECTIONS.md).
  `tests/walk.test.cjs`, `tests/checks.test.cjs`: the simulated wearer. `tests/tiff.test.cjs`: the TIFF reader.
  `tests/codemap.test.cjs`: this map names every file in `src/`. `tests/mesh.test.cjs`: the mesh standard (no browser).
- `scripts/`: one-off tools (report rows, demo film, icons, perf bench, source link check, vendor builds).
- `app/`: the iPhone app (Capacitor). `app/copy-web.cjs` copies `src/` whole, so new files there reach the app.
- `demo/`: the first terrain demo and the bundled places. `assets/`: pictures, fonts, the Earth pack.
- `rust/ground-snap` builds `wasm/ground_snap.wasm`. `wasm/portal_core.wasm` is VR Portal's own: change it there first.
- `PLAN.md` the plan, `REPORTS.md` phone reports (figures only), `CORRECTIONS.md` Brian's corrections, `docs/` notes.

## Handoff papers (docs/handoffs/)

One page per piece of work, written by the thread that did it: what was built, the pull requests and versions, the
files, Brian's rules, how it was measured, and what is still open. Read the one for your area before starting; a thread
that finishes a long piece of work adds one here.

| Paper | Covers |
|---|---|
| [merging.md](handoffs/merging.md) | Merging pull requests in order: versions, conflicts, checks, app builds |
| [jet-flight.md](handoffs/jet-flight.md) | Jet flight (0.10.11, 0.11.7, 0.11.9): the model, controls, C10 and C11 |
| [native-swift-view.md](handoffs/native-swift-view.md) | The native Swift headset view trial (app 6 and 7), the Mac build rule; on hold |
| [seamless-loading.md](handoffs/seamless-loading.md) | Seamless loading (0.10.10, 0.11.5): glide-in, tile memory, fetch ahead, no-freeze patches |
