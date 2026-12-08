# The GEO-VR mesh standard (version 1)

One way to save every 3D scan, so a room or a rock scanned on the iPhone opens the same way on a computer, in a
headset (Android XR, Vision Pro, Quest) and in Scan and compare. The code is `src/mesh-std.js`; `src/scans.js` applies it
to every file it writes; `tests/mesh.test.cjs` checks it in the "checks" job.

## The rules

| Rule | What it means |
|---|---|
| File | glTF 2.0 binary (`.glb`). Blender, Windows' 3D Viewer, three.js and the headsets' browsers open it; Unity opens it with its free glTF package. |
| Units | Metres. |
| Which way is which | y is up, -z points to true north, x points east. glTF, ARKit and WebXR all use y up in metres, so nothing needs turning or scaling between the phone and a headset. |
| Where 0 is | The scan's middle is at x = z = 0, and its lowest point (the floor, the ground or the table under a rock) is at y = 0. |
| Colour | Each point's colour (COLOR_0); a photo scan has a picture instead. |
| Smaller files | Simplified with meshoptimizer to within 5 mm for a room or ground scan, 0.4 to 1 mm for a rock. |
| What it is | `asset.extras.geovr` in the file: `standard`, `v` (1), `kind` (`scan`, `rock`, `photo-scan` or `model`), the frame above, the time it was made. |
| Source and accuracy (rule C8) | `asset.extras.geovr.source`: the entry in `src/sources.js` it came from, and how accurate it is (for a LiDAR scan: 1 to 2 cm close up, worse past about 5 m). |
| No place in the file | The `.glb` holds no GPS position, ever, so sharing it never gives away where someone was. `toGlb` removes it even if it is passed in. |
| Where it was made | Only in the `.json` beside it, kept on the phone: the GPS reading, and the same place as an OGC GeoPose 1.0 Basic-Quaternion (`geopose`), an open standard for placing a thing on the Earth. |

Kinds today:

| Kind | Made by | Largest allowed |
|---|---|---|
| `scan` | Tools: LiDAR scan (a room, or a patch of ground round you) | 300 m |
| `rock` | Scan a rock (rock.html) | 3 m |
| `photo-scan` | Apple's Object Capture in the iPhone app | 3 m |
| `model` | Made by hand or from code (Blender) at true size: the F-104 in `assets/models`, made by `scripts/blender/f104.py`; its flight figures are in the `.json` beside it (docs/AIRCRAFT.md) | 100 m |

## Checking a file

    node scripts/check-mesh.cjs scan-20261208-101500.glb

It prints PASS or FAIL for each file and one line a problem: not a `.glb`, no `geovr` block, the wrong frame, no source
or accuracy, a GPS position inside, bigger than its kind allows (drawn in centimetres?), off the floor, or not in the
middle.

## What is not done yet

- Photo scans: Apple writes that `.glb` itself, so it has no `geovr` block yet (the `.json` beside it is the page's).
- Terrain, detail patches, the globe and the rock column are built in the view and not saved as files, so they are
  not covered. If they are saved later, they get kinds of their own here.
- Streaming big scans as OGC 3D Tiles (what Cesium and Google 3D use) is a later step: a `.glb` in this frame plus its
  GeoPose is what a 3D Tiles tile needs, so nothing here has to change for it.
- No headset has opened one of these files yet; the rules follow glTF's own frame, which the headsets use.
- The GeoPose height is the phone's GPS height above sea level, not above the WGS 84 ellipsoid as GeoPose asks (up to
  about 100 m apart); its note says so.
