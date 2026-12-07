# GEO-VR

On-demand 3D models of the ground around you, built in a phone VR headset from cloud data and the phone's own sensors.

## Status

Early work in progress. Nothing here has been tried on a phone yet: so far it has been checked only in a desktop
browser, with a made-up head and hand.

Site: https://tbirdpower3000.github.io/GEO-VR/ (open it in Safari on the phone), or open `index.html` over HTTP (below).

**Step 1 (version 0.2.0)** puts the terrain in a Cardboard viewer. Press Start, put the phone in the viewer, and a
place (Mount St. Helens, the Grand Canyon or Yosemite Valley) lies as a model on a table in front of you. Look at a spot
on it and pinch, or press the viewer's button, to stand there at full size. Pinch on the ground to move again. Look down
at your feet for the other places and the way back to the table. When you are done, take the phone out and press Stop,
then Copy report.

It borrows from VR-Portal-WebGpu: the head tracking, the quarter turn for rotation lock, the fitting of each eye's
picture to the 2015 Cardboard's lenses (and its saved lens settings), and the hand finder with its Rust part
(`src/hand-worker.js` and `wasm/portal_core.wasm`, copied from VR-Portal-WebGpu at commit 73a32e8). The view is drawn in
a background thread of its own, as there.

**Step 2 (version 0.3.0)** adds Where I am: choose it at Start, or look at your feet in the viewer. The phone's GPS
finds you, the elevation around you is fetched, and you stand at your own spot at full size, with its north turned to
real north by the compass. Walk, and you move in it.

**Step 3 (version 0.4.0)** builds detail on demand: at your feet, pick "Pinch: moves you" to turn it to "Pinch: builds
detail". Then look at an area and pinch, and finer elevation for that patch is fetched and built in place.

**Easier controls (version 0.5.0)**, each switched on or off under "Easier ways to pick and move" on the start page:
rest the ring on a menu panel for a second to pick it (and, if chosen, on the ground for 1.5 seconds to go there); tip
your head to one side to turn the table model; spoken commands ("go there", "zoom in", "zoom out", "turn left", "turn right",
"show table", "reset view", "more detail", "where am I", or a place's name); and, on a plain screen (`?mono=1`), a stick to walk or
slide the model and two fingers to zoom and turn it. On a computer: drag to look, click or Space to pick, arrow keys or
W A S D to walk, + and - to zoom, Q and E to turn. The report says which were on and what each pick came from. These
have been checked in a desktop browser only, with a made-up head and with spoken words typed in by the check.

**Version 0.6.0** adds a game controller (an Xbox one paired with the phone over Bluetooth): left stick walks, right
stick turns the model, A picks, B goes back to the table, X builds detail, Y goes to Where I am, the triggers zoom, the
D-pad steps through the places and turns, Menu stops. It also takes in a review's first fixes: the report and the live
bar never hold your position; the compass is corrected from magnetic to true north with the World Magnetic Model
(Safari's compass heading is magnetic); standing still, a wandering GPS no longer slides you, and the GPS height and
the edge of a detail patch no longer make you jump; a tile download gives up after 10 seconds with "No signal"; a
north correction over 20 degrees happens inside a blink; spoken commands need two words ("go there", "zoom in"); and
the report lists the three worst gaps and whether the whole page stopped during each. Checked in a desktop browser,
with a made-up controller; not yet on a phone.

**Version 0.6.1** turns on VR Portal's head prediction (its Rust part, already shipped here for the hand): each picture
is drawn for where your head will be 25 ms on, when it reaches the screen. Add `?nopredict=1` to compare without it.

**Version 0.8.0** adds a geology layer: under Settings, Map layers, switch Geology on and the rock map is laid over the
ground, on the place and on each detail patch. At your feet, "Pinch: moves you" then "Pinch: builds detail" then (with
geology on) "Pinch: names the rock"; a pinch on the ground then shows the rock unit's name, its age and its main rock
kind, and saying "what rock" does the same where the ring is. Not yet tried on a phone; it has been checked in a desktop
browser only, with made-up map tiles and a made-up answer, because the map service could not be reached from where it
was built.

To show it on a screen without a viewer, add `?mono=1` to the address for one picture, and drag to look round.
`node scripts/demo-video.cjs` makes a short demo film the same way. Phone reports are kept in REPORTS.md.

At full size the ground close by is soft: the elevation tiles have one point every 40 metres or so, and every 10 to 14
metres inside a detail patch.

`demo/` is the first browser terrain demo: real elevation tiles turned into a 3D model in a background thread,
drawn with three.js (WebGPU, with WebGL 2 where WebGPU is missing). Open `demo/index.html` over HTTP:

```
python3 -m http.server 8000
# then visit http://localhost:8000/ for the headset, or http://localhost:8000/demo/ for the demo
```

## The iPhone app

`app/` wraps the same page in a small iPhone app, built by GitHub in the cloud and put on the phone from a Windows PC
with Sideloadly and a free Apple ID. The app can do things Safari cannot: read the phone's barometer, follow the head's
position in metres with Apple's ARKit (with Apple's hand finder on ARKit's camera), and on phones with LiDAR scan what is
round you into a coloured mesh. A finished scan is saved on the phone as a true-size .glb (smaller files: meshoptimizer
simplifies it to within 5 mm), and a pinch on a face of a scan on the table reads its strike and dip against true
north, kept with the scan. See [app/README.md](app/README.md). The barometer has been used on a phone; the ARKit and
LiDAR parts (0.7.0) have not yet: they are checked in a desktop browser with a made-up ARKit.

## Map data

- Elevation: Terrain Tiles on AWS (Mapzen, USGS, SRTM and others), https://registry.opendata.aws/terrain-tiles/
- Geology: Macrostrat (CC BY 4.0) and the maps it draws on, https://macrostrat.org
- Aerial photos: USDA, USGS The National Map (public domain), https://www.usgs.gov/programs/national-geospatial-program/national-map

## Related work

- [VR-Portal-WebGpu](https://github.com/tbirdpower3000/VR-Portal-WebGpu): the phone VR home this borrows its lens fitting,
  hand pinch and drawing thread from.
- [Waves-and-Particles](https://github.com/tbirdpower3000/Waves-and-Particles): a browser wave and radio lab, a later
  source of simulated sensors.

## Offline

Settings has an Offline section: pick a place on the start page, choose a detail size (1, 3 or 5 km round its middle) and
which layers to keep, and press Save for offline while you have signal. The terrain, photos and geology are then kept on
the phone and used with no signal; Delete takes a saved place off again. It works in the browser version (a service worker),
not yet in the iPhone app. A phone may clear a site's saved data if the site is not used for a while. Checked in a desktop
browser only, with made-up map tiles; not yet tried on a phone.
