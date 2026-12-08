# GEO-VR code map

Read this first. It says where things live, which files to open for a kind of change, and how to avoid clashing
with the other pull requests that are open at the same time. Every file in `src/` is listed below; a check
(`node tests/codemap.test.cjs`, in the "checks" job) fails when a new file in `src/` is not named here.

Sizes are as of 0.10.1 (8 Dec 2026). A size in tokens is about the size in KB divided by 4, times 1,000.

## How the app is put together

- `index.html` is the start page and Settings, with all of its styling inside it (lines 17 to 418 are CSS).
- `src/main.js` is the page's thread: sensors (motion, GPS, compass), the controller, voice, the hand finder's thread,
  ARKit in the iPhone app, field notes, weather, the run report, and the messages to and from the view.
- `src/draw-worker.js` is the view, drawn in a thread of its own: the terrain, the lenses, everything that floats in
  the headset, and what a pick does. The page talks to it only by `postMessage`.
- `src/tile-worker.js`, `src/scan-worker.js`, `src/hand-worker.js` and `src/rock-worker.js` are the other threads.
- `sw.js` keeps the page on the phone for use with no signal. It takes the version from its own address (`sw.js?v=`), so
  the version is written only in `src/main.js`. Its `CORE` list names every file in `src/` (subfolders too), one a line
  (the quick test checks it).
- No build step. three.js r178 comes from jsDelivr, pinned. Workers import by full address.

## Where to change what

| To change... | Open these | Usually also touches |
|---|---|---|
| What a controller button does | `src/padmap.js` | `src/main.js` (padRead), `src/draw-worker.js` (command) |
| The Tools ring (LB) | `src/padmap.js` (TOOLS), draw-worker section "the Tools ring" | `src/main.js` (toolsShow) |
| A voice command | `src/main.js` (voiceCommand) | draw-worker (command) |
| A card that floats in the headset | draw-worker section "the words that float ahead" | |
| The guided first 30 seconds | `src/guide.js` | draw-worker section "the guided first 30 seconds" |
| A map layer draped on the ground | `src/layers.js` | `src/sources.js`, `index.html` (Settings, Map layers) |
| Earthquakes | `src/quakes.js` | draw-worker section "earthquakes", `src/main.js` (quakesAsk) |
| Weather | `src/weather.js` | `src/main.js` (wxRefresh), draw-worker (showWeather) |
| Under the ground | `src/under.js` | draw-worker (underToggle, underColumn) |
| The full-size view's extras (compass band, peaks, sun) | `src/standing.js`, `src/peaks.js` | |
| Far ground detail, close-up detail | `src/lod.js`, draw-worker section "detail on demand" | `src/tile-worker.js` |
| How the terrain and sky look | `src/looks.js` | |
| The Earth globe | `src/globe.js` | draw-worker section "the Earth globe" |
| Buildings and city 3D | `src/city3d.js`, `src/city-ui.js` | `src/vendor/3d-tiles.js` (made by a script, do not edit) |
| Data sources, accuracy and edit links (rule C8) | `src/sources.js`, `src/sources-ui.js` | draw-worker section "Sources" |
| Field notes | `src/notes.js` | `src/main.js` section "field notes", draw-worker section "field notes" |
| LiDAR scan in the viewer | `src/arkit.js`, `src/scan-worker.js`, `src/scans.js`, `src/vsmap.js`, `src/dip.js` | draw-worker sections "LiDAR" |
| Scan a rock (rock.html) | `src/rock.js`, `src/rock-fuse.js`, `src/rock-worker.js`, `src/rock-fake.js` | |
| Hand moves | `src/gestures.js` | draw-worker section "hand moves" |
| The lenses | draw-worker section "fitting each eye's picture" (VR Portal's own: change it there first) | |
| The run report (Copy report) | `src/main.js` (reportText) | `scripts/report-row.cjs`, `REPORTS.md` |
| Offline packs | `src/packs.js`, `sw.js` | |
| Phone to computer | `src/stream.js`, `src/link.js`, `src/pc.js`, `pc.html` | `docs/STREAM.md` |
| The start page and Settings look | `index.html` (its CSS), `src/ui.js` | `src/pad-nav.js` (the controller there) |
| How any card, label or readout in the headset looks | `src/hud-kit.js` | `docs/hud-style.md`; data cards: draw-worker `hint(title, line, spec)` |
| The iPhone app's native part | `app/ios/App/App/CapacitorView.swift`, `src/barometer.js` | `app/README.md`; build only when Brian asks |

The draw-worker sections start with a line `// ---------- name ----------`; search for the name. Its sections, in order:
the terrain; map layers; detail on demand; earthquakes; what you look at; your hand; the panels at your feet; the words
that float ahead; Sources; the Tools ring; the guided first 30 seconds; moving (blink); the LiDAR scan; the scan
against the map; strike and dip; field notes; easier controls; hand moves; fitting each eye's picture to the lenses;
building the scene; each picture; the Earth globe.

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
| `src/draw-worker.js` | 21 | 172 KB | Most features have a section here; 198 lines are over 200 characters |
| `tests/quick.test.cjs` | 21 | 142 KB | Every feature added its checks to this one file (fixed: now one file a feature in `tests/quick/`) |
| `index.html` | 11 | 76 KB | Settings rows and CSS in one file |

Until those are split (see the plan in the pull request that added this map), to keep clashes small:

- Fetch main and branch from it just before you start, and again before you push.
- Change the version in `src/main.js` only (`sw.js` takes it from there), and only once, in the last commit.
- Add a new feature as a new file in `src/` with a short header comment, and keep its lines in draw-worker and main.js to
  a few calls into that file. Add the new file to `sw.js`'s `CORE` list and to this map.
- Do not reformat or re-wrap lines you are not changing.
- Put a new feature's quick checks in a new file in `tests/quick/` (the next free number), not in an existing one.

## Every file in src/

| File | KB | What it is |
|---|---|---|
| `src/arkit.js` | 8 | ARKit in the iPhone app: the head's turn and position, Apple's hand finder, the LiDAR scan |
| `src/barometer.js` | 8 | The app's native part as the page sees it: barometer, and that page and app match |
| `src/city-ui.js` | 4 | Settings, Map layers: Buildings and city 3D |
| `src/city3d.js` | 11 | Buildings and city 3D in the view (3D Tiles), optional, online only |
| `src/dip.js` | 4 | Strike and dip of a rock face (LiDAR step 2): the sums |
| `src/draw-worker.js` | 172 | The view, in its own thread (see its sections above) |
| `src/gestures.js` | 4 | Hand moves read from the hand finder's points |
| `src/globe.js` | 13 | The Earth globe, from the Planetary Modeling Atlas |
| `src/guide.js` | 4 | The guided first 30 seconds: its steps |
| `src/hud-kit.js` | 15 | The headset's one look: every card, label, legend, button prompt and fade (rules: `docs/hud-style.md`) |
| `src/hand-worker.js` | 6 | The hand finder's thread. VR Portal's own: change it there first |
| `src/layers.js` | 3 | Map layers draped over the terrain: the list |
| `src/link.js` | 11 | The phone-to-computer link, shared by both sides |
| `src/lod.js` | 5 | Far ground drawn with fewer triangles |
| `src/looks.js` | 13 | How the terrain, sky and air are drawn |
| `src/main.js` | 88 | The page's thread (see above) |
| `src/notes.js` | 5 | Field notes and voice memos, kept on the phone |
| `src/packs.js` | 9 | Offline map packs |
| `src/pad-nav.js` | 6 | The start page and Settings with the controller: focus frame, A, B, prompt strip |
| `src/padmap.js` | 4 | The controller's buttons and the Tools ring, in one place |
| `src/pc.js` | 19 | The computer's page (pc.html) |
| `src/peaks.js` | 3 | Peak names round a place |
| `src/quakes.js` | 6 | Earthquakes from the USGS catalogue |
| `src/rock-fake.js` | 4 | A made-up rock for Scan a rock on a computer and in the checks |
| `src/rock-fuse.js` | 15 | Scan a rock: LiDAR distances merged into a shape |
| `src/rock-worker.js` | 6 | Scan a rock's own thread |
| `src/rock.js` | 18 | Scan a rock's page (rock.html) |
| `src/scan-worker.js` | 11 | The LiDAR scan's pieces, made ready to draw, in their own thread |
| `src/scans.js` | 12 | Saved LiDAR scans, kept on the phone |
| `src/sound.js` | 3 | Sound cues (tick, pick, back, open, alert), made on the spot; Settings > Sounds |
| `src/sources-ui.js` | 2 | Settings, Data sources |
| `src/sources.js` | 13 | Where each piece of data comes from, its accuracy, where to correct it |
| `src/standing.js` | 13 | The full-size view's extras: compass band, peak names, rings, sun |
| `src/stream.js` | 7 | Send to a computer: the phone's side |
| `src/tiff.js` | 7 | Reads the US lidar service's TIFF heights |
| `src/tile-worker.js` | 12 | Elevation tiles turned into terrain, in its own thread |
| `src/ui.js` | 27 | The start page's look and feel |
| `src/under.js` | 19 | Under the ground: the hole at your feet and its rock column |
| `src/vsmap.js` | 6 | A LiDAR scan against the elevation map |
| `src/weather.js` | 7 | Weather alerts and the latest weather (US only) |
| `src/wmm.js` | 5 | The World Magnetic Model: magnetic against true north |
| `src/vendor/3d-tiles.js` | 200 | Made by `scripts/vendor-3d-tiles.cjs`. Do not edit or read it |

## Elsewhere

- `tests/quick.test.cjs`: the quick check's runner (about 15 s on a fast machine); its checks are in `tests/quick/`, one
  file a feature, run in number order (`ONLY=geology,quakes` runs just those, after the first three). `tests/corrections.test.cjs`: Brian's corrections (CORRECTIONS.md).
  `tests/walk.test.cjs`, `tests/checks.test.cjs`: the simulated wearer. `tests/tiff.test.cjs`: the TIFF reader.
  `tests/codemap.test.cjs`: this map names every file in `src/`.
- `scripts/`: one-off tools (report rows, demo film, icons, perf bench, source link check, vendor builds).
- `app/`: the iPhone app (Capacitor). `app/copy-web.cjs` copies `src/` whole, so new files there reach the app.
- `demo/`: the first terrain demo and the bundled places. `assets/`: pictures, fonts, the Earth pack.
- `rust/ground-snap` builds `wasm/ground_snap.wasm`. `wasm/portal_core.wasm` is VR Portal's own: change it there first.
- `PLAN.md` the plan, `REPORTS.md` phone reports (figures only), `CORRECTIONS.md` Brian's corrections, `docs/` notes.
