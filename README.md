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
From version 0.7.3 the patch asks the USGS 3DEP elevation service first (lidar, down to 1 m where it exists in the US) and
uses the standard tiles where it has nothing or cannot be reached; the report says which built each patch, and
`?detail=tiles` on the address skips 3DEP. This has been checked in a desktop browser against a made-up stand-in for the service only.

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

**Version 0.7.1** adds looks, chosen at your feet (the "Look" panel: each pick, the next; not in a LiDAR scan, which keeps its dark room) or with the L key: **Clear day**
(the first look: a daylight sky, blue haze that thickens with distance, smoothed edges, a fine grain on the ground near
you), **Dusk** (VR Portal's Sky colours round the table and over the land, with sharp stars, the land in cool moonlight),
**Survey lines** (Clear day with height lines every 100 m, heavier every 500 m) and **Plain** (as before). Every look
but Plain draws each eye with 4 samples a pixel. All four share one terrain shader and one sky shader (src/looks.js),
so changing look does not pause the view. Screenshots in a desktop browser only; the cost on the phone is not yet measured.
**Weather alerts (version 0.7.2)**: at Start, and every 10 minutes after, the app asks the US National Weather Service
(api.weather.gov, free) for the alerts in force and the latest reading at the nearest weather station. It asks for the
spot the GPS gives, or, with no GPS fix, the middle of the place in view. An alert shows as a red banner ahead of you in
the viewer, and the bar at the top names it; with none, the banner gives the temperature and the sky. The last answer is
kept on the phone, so with no signal the saved one is shown with its age. Outside the US the banner says the service
covers the US only. The report gets a Weather line with only the number and kind of alerts, the temperature and how old
the reading is (no station, no area name, no position). Checked in a desktop browser only, with the weather service made
up by the check.

**Version 0.7.4** adds an earthquake layer, switched on or off under Settings, Map layers. The earthquakes of the
last 30 days inside the place in view, magnitude 1.5 and up, come from the US Geological Survey's earthquake catalogue
(public domain, free, no key). Each is drawn where it started: a ring on the ground above it (the epicentre), a dot at
its true depth below (the focus), seen through the ground, and a line between them. Size goes with magnitude; colour
with age (ember for the past day, glacier blue for the past week, grey before that). Rest the ring on one, or pinch, for its
magnitude, time and depth, and, for one of magnitude 5 or more in the US, USGS's aftershock forecast for the next week.
The list is asked for again every 10 minutes while the viewer runs, and the last one is kept on the phone for use with
no signal. The report's Quakes line says how many were shown and the largest, never where. Checked in a desktop
browser against a made-up USGS answer (the cloud test machine cannot reach USGS); not yet on a phone, and the
aftershock forecast's layout has not been checked against a real one.

**Version 0.7.5** adds a geology layer: under Settings, Map layers, switch Geology on and the rock map is laid over the
ground, on the place and on each detail patch. At your feet, "Pinch: moves you" then "Pinch: builds detail" then (with
geology on) "Pinch: names the rock"; a pinch on the ground then shows the rock unit's name, its age and its main rock
kind, and saying "what rock" does the same where the ring is. Not yet tried on a phone; it has been checked in a desktop
browser only, with made-up map tiles and a made-up answer, because the map service could not be reached from where it
was built.

**Version 0.7.7: hand moves**, chosen from a ranking of the moves in the hand control training games (a short pinch
was the most reliable: 85% of pinches hit in the bubble game). On by default, switched in Settings: a short pinch
picks, as the fingers open; pinch, hold and move turns the table model side to side (about 90 degrees for a
hand-length) and zooms it up and down; an open hand, fingers spread, held still for 0.6 s goes back to the table, or on
the table sets its turn and zoom back. A hand lost for under a quarter of a second does not end a pinch. The report
gets a "Hand moves" line. The moves are worked out in `src/gestures.js` from the hand finder's 21 points. Checked in a
desktop browser with made-up hands; not yet on a phone.

**Version 0.7.9** can send to a computer, as an option: open `pc.html` on the computer, type its 6-letter code into
the phone's Settings (or scan its QR code), and the computer shows the phone's head, position, compass, barometer,
hand and speed figures live, records them to a file, and plays recordings back. The phone works the same without it.
See [docs/STREAM.md](docs/STREAM.md) for how it works, what is private, the file format, and the plan for the
computer's graphics card to help build better models. Checked with the two pages in one desktop browser only.

**Version 0.8.1** adds a wake word for the voice: commands run only after you say **Geo** ("Geo, zoom in", or "Geo",
then the command while a blue Listening sign shows in the viewer), so talk near you no longer moves the map. Change the
word, or clear it to turn it off, in Settings under Pick and move. The phone's own speech recogniser does the hearing;
in Safari, what it hears may be sent to Apple to turn it into words. Checked in a desktop browser with typed-in words;
not yet on a phone.
**Version 0.8.21** makes the 1 m USGS lidar map work for detail: the service sends it in a packed form (LZW) the page
could not read before. As the map is a large download, standard detail is shown within about 1.5 s of the pinch, and
the lidar map sharpens it when it arrives. This is downloaded map data, not the phone's own LiDAR. Checked in a desktop
browser with test files; not yet on a phone.

**Version 0.10.11** adds jet flight. In the headset, press LB for the Tools ring and pick Jet flight: you lift off
over the place and fly it like a jet. The right trigger speeds you up (to 400 m/s), the left trigger slows you down, and
the speed holds when you let go of both. The left stick banks and turns you, and climbs or dives. You are never flown
into the ground, and at the edge of the map you are turned back. B lands you where you are. Only the view moves; there
is no cockpit and no sound. Checked in a desktop browser with a made-up controller; not yet on a phone.

**Version 0.10.10** makes new ground come in smoothly instead of popping. A detail patch, the USGS lidar map that
sharpens it, and a map layer switched on or off now glide in over about 0.7 s: the picture cross-fades and the ground
eases into its new shape, and where you stand you ease up or down with it. Before this, a patch sharpened by the late
lidar map was drawn black, and its finer heights were put back to the standard ones a moment later; both are fixed. The
new picture is sent to the graphics chip a frame or two before it shows, and the place you change to is sent while the
view is still dark. Map tiles fetched once are kept for the run (up to 32 MB), so a redone picture does not fetch them
again; a tile that had no answer is asked once more, and a picture with tiles still missing is quietly redone up to
twice, 20 s apart. Tiles the photo service does not have (outside the US) are not asked for again, and the report says
so. The ground round a spot you rest the ring on at the table is fetched ahead, and the place round you when you look
down at the places. The report's new Loading line counts these. Checked in a desktop browser with test tiles; not yet
on a phone.

**Version 0.11.25** adds the Microscope: a Raspberry Pi microscope's live picture on a screen in the headset, with
the controller driving it (left stick: the slide in Y; right stick: focus; triggers: zoom; A: a snapshot saved on the Pi;
D-pad and X: the light; B: close). The Pi runs `pi/geo_pi.py`, reached privately through Tailscale with a key; motors stop
half a second after the last command. Set-up, step by step: `docs/PI-MICROSCOPE.md`. Checked only on a computer with the
helper's made-up microscope and a made-up controller: not yet with a real Pi, camera, motors or phone.

It also has a Microscope page (`scope.html`, from Settings, Microscope, "Drive it here"): the
microscope's live picture on the phone or a computer, with hold-to-move buttons and keys for the focus and the stage,
zoom, the light and snapshots, for when the headset is off. The Pi helper also drives a hobby servo (an SG90) for the
focus, and NEMA 17 motors on step/dir driver boards.

**Version 0.11.22** shows the jet's OVER G warning only at the very limit: the airframe's top g held for more than
2 seconds. A short hard pull no longer warns (it came up 7 times in one flight before). Checked in a desktop browser;
not yet tried on a phone.

**Version 0.11.20** keeps the controller's other buttons from ending a flight. While flying, A, X, Y and the D-pad's
down, left and right now do nothing (before, D-pad down jumped to the next place and A picked the ground, each ending
the flight). B still lands, LB opens the Tools, D-pad up swaps the view. Found by the controller test on the PC; checked
in a desktop browser.

**Version 0.11.19** splits the Tools wheel into pages, since one ring of 15 tools was too crowded. LB now shows four
groups: Fly, Field, Look, and Sky and Earth, each with a small count of its tools. A opens a group's own smaller wheel;
A there uses the tool, and B goes back to the groups (B again closes). Point the D-pad or either stick at a spot on the
wheel to pick it (up is the top one). The left stick does not walk you while the wheel is open. Fly is the first group
and Jet flight its first tool, so LB, A, A still takes off. Spoken commands ("Geo, take off" and the rest) are as they
were. Checked in a desktop browser with a made-up controller; not yet on a phone.

**Version 0.11.16** eases jet flight on a hot phone: while flying with the phone hot, the ground below is drawn with
every 2nd point (82 thousand to 33 thousand triangles in the desktop test), and high up the ground is drawn coarser
with your height, as it looks from there. Checked in a desktop browser; not yet on a phone.

**Version 0.11.14** fixes the long freezes in jet flight. The plane's lights were added to the scene as a flight began
and hidden as it ended, and that made the graphics chip rebuild the program for everything drawn (2.6 s frozen on the
phone). The lights now stay in the scene from the start, and the plane is made ready as the Tools ring opens. No detail patches are
built while flying. Stalls and warnings are less touchy: a full pull at speed is a hard turn, not a stall (only a full
pull when slow stalls), SPEED is for slow flight only, and a warning stays up at least 1.5 s instead of flickering on
and off. Checked in a desktop browser; not yet on a phone.

**Version 0.11.10** (app number 8) brings the newer features into the Swift view in the iPhone app. Jet flight
(LB) runs the page's own flight sums inside the app, so both views fly alike, with the warnings shown under the
picture. When the page has the plane's 3D model, pressing the right stick in flight shows the plane ahead of you.
D-pad down puts ARKit's camera picture behind the ground (see-through). X now really reaches 120 pictures a second:
app 7 lacked the iPhone setting for it, so a run aimed at 120 counted nearly every picture as late, and the report now
says so when that happens. Built on GitHub's Mac; not yet tried on a phone.

**Version 0.11.21** (app number 9) is groundwork in the iPhone app, so that later features can arrive as changes to
the web page with no new app to install. The app can now say what it can do; take things to draw from the page (3D
models with colours or pictures, points such as stars, lines, and any ground as a grid of heights, such as the Moon's);
run small scripts from the page every picture, with the controller's exact press times for reaction timing, the
barometer and the head; rumble the controller, tap the phone and speak short callouts; and pass ARKit's camera
picture to the page. The Swift view is now fitted to the 2015 Cardboard's lenses as the page is, and see-through's
colours are finished like a camera's. On the start page, "Draw with" tiles choose the web page or the Swift view: with
the Swift view chosen, Start, the place tiles, Where I am and See-through open in the Swift view, with the page's
aerial photos over the ground. Built on GitHub's Mac; not
yet tried on a phone.

**Version 0.11.27** brings earthquakes, peak names and distance rings into the Swift view, as a page change with no
new app (app 9 is enough). Earthquakes from USGS show as dots over where they started, sized by magnitude and coloured
by age as on the web page, and follow the Map layers switch. Standing at full size (A), the names of the highest peaks
stand over them, and rings at 1, 2, 5 and 10 km circle where you stand. The run report says what was sent and where it
comes from. Checked in a desktop browser with a made-up app; not yet tried on a phone.

**Version 0.11.9** makes jet flight fly like a real jet. Speed comes from lift, drag and thrust: a hard turn pulls up
to about 7 g and bleeds speed, and pulling too hard while slow stalls the jet (the nose drops and the wings rock until you
ease off). The jet warns STALL, SPEED, PULL UP, OVER G and OVERSPEED on a small card in the headset, with one controller
rumble and no sound. Pull the left stick back to climb; the wings level when you let go; the triggers move a throttle
that stays where you leave it. Checked in a desktop browser with a made-up head and controller; not yet on a phone.

**Version 0.11.8** checks the native view's battery at the end: once the view closes, the page asks iOS again and
adds what it says, and whether the phone was on charge, to the Heat line. iOS gives apps the battery in 5% steps and
can lag the icon at the top of the screen, so for a fair test the icon's figure before and after is the one to note.
The Swift view also reads its end figure as it closes (in the next app build). Checked in a desktop browser; not yet
on a phone.

**Version 0.11.7** makes jet flight start in the iPhone app: each small head movement ARKit reported used to land the
jet at once. Jet flight is now first in the Tools ring (LB, then A), and "Geo, take off" starts it too.

**Version 0.11.6** (app number 7) times the native view's late pictures by when each one reached the screen, not by
when its drawing started, which wobbles by a millisecond or two; pictures never shown are counted too. The native view now
follows the head with ARKit (turn and position in metres, as the page's view does), and it stays the way round it opened, so looking down cannot turn the picture upside down. By
default it mixes the two: ARKit for where the head is, the gyro's newest reading for which way it faces, guessed 25 ms
ahead (D-pad up steps through ARKit and gyro, ARKit alone, the motion sensors alone). GitHub's Mac now builds the app
only when its native part changes, every Monday, or by hand, and keeps Xcode's build cache between builds
(see app/README.md).

**Version 0.11.5** fixes a freeze of about half a second when a detail patch went in as you walked (528 ms on the
phone in 0.11.4). Two shader programs were being built in the middle of a picture: the coloured edge that marks a new
patch made a fresh material each time, and the patch's own programs made at Start did not match a real patch. Both are
now made at Start, for both eyes and both looks. A check in the quick test makes sure placing a patch builds no new
program. Checked in a desktop browser; not yet on a phone.

**Version 0.11.4** adds a trial of the headset view written in Swift, inside the iPhone app (app number 6), to compare
with the web page's view on the same phone. On the start page, "Try the native view (Swift, trial)" opens the picked
place as the same table: the same height tiles, size, eyes and side-by-side picture, drawn with Apple's Metal, the
head's turn from the motion sensors, and the Xbox controller (left stick moves, right stick turns and zooms, A stands at
full size, B goes back and then closes, D-pad left and right change place, X switches 60 and 120 pictures a second, Y
switches full and two-thirds sharpness, Menu closes). When it closes, the start page shows its pictures a second, late
pictures, worst gap, chip and processor time, heat and battery, with a button to copy them. It has no photos, layers,
cards, hands or Tools yet. Built only on GitHub's Mac; not yet tried on a phone.

**Version 0.11.2** adds deep time: the same spot millions of years ago. Open Tools (LB) and pick Deep time, or say "Geo,
deep time": each use goes one step further back (66, 150, 252, 310, 400 and 500 million years ago), then back to today;
B closes it. A card says whether the spot was under the sea or dry land then, from the rock laid down at that time
(Macrostrat's rock column, mostly North America), names that rock, and shows where on Earth the spot was then with that
time's coastlines (the GPlates Web Service and the PALEOMAP plate model). Where no rock of that age is left, it says so
rather than guess. Where the spot was under the sea, the sea is drawn over today's ground, and standing under it the view
turns to water. That sea is a sketch: today's ground is under it, not the ground of then, and its depth is a round
figure. Only the spot rounded to about 10 km is sent to GPlates. Checked in a desktop browser with made-up answers from
both services; the real services have not been reached from this setup, and it has not been tried on a phone.

**Version 0.11.1** names the rock you are looking at. Open Tools (LB) and pick What rock, or say "Geo, what rock": a
card under the ring gives the rock's name, its age (the geological periods and millions of years), what it is made of
and what kind of rock that is (sedimentary, igneous, metamorphic or loose sediment), with a short description where the
map has one. Rest the ring on another spot for a moment and the card changes; answers are kept for the run, so looking
back costs nothing. It comes from Macrostrat's geological map (the spot is sent rounded to about 100 m), works with the
Geology layer on or off, and names the map it is from and how far off that map's edges can be. Pick What rock again,
or say "rocks off", to close it. Checked in a desktop browser with made-up answers; not yet on a phone.

**Version 0.9.9** lets you see into the ground. Open Tools (LB) and pick Under the ground, or say "Geo, underground": standing, the
ground opens just ahead of your feet; on the table, it opens under the ring. The walls of the hole show the rock layers
under that spot from Macrostrat's rock column (macrostrat.org, CC BY 4.0), sea level and every kilometre below it, and
the earthquakes inside it at their true depth. The hole goes at least 3 km down, and past the deepest quake near it.
Layers are drawn level unless you measured a strike and dip with a LiDAR scan in this run, in which case they lean that
way and the wall says that it is a guess. Where no column is available the walls say so. Pick it again, or say it again, to close it.
Checked in a desktop browser with a made-up rock column; not yet on a phone, and not yet against Macrostrat's live answer.

**Version 0.9.8** gives the controller a **Tools** ring, so new functions no longer fight over buttons. The core moves
keep a button each: A picks, B goes back, X builds detail, **Y goes to Where I am** (as it did before 0.9.7), the
sticks walk and turn, the triggers zoom, the D-pad steps through places and turns, View shows the button card and Menu
stops. **LB** opens the ring in front of you: Field note (hold A for a voice memo), LiDAR scan (iPhone app) and Look.
Aim with the D-pad or the right stick, press A to use the tool, B or LB to close. The last tool used comes up first.
Nothing uses the right bumper or the Share button. What each button does is kept in one place (src/padmap.js), and the
button card in the viewer is drawn from it. Checked in a desktop browser with a made-up controller; not yet on a phone.

**Version 0.9.0** makes the full-size view worth standing in. Aerial photos (USGS, US only) are on by default; switch
them off under Map layers. When you stand somewhere, sharper ground is built round you by itself, and again as you walk
off it. A compass band runs round you just above the horizon, the peaks in sight are named with their height and
distance (from OpenStreetMap; the three bundled places carry their own list, so they work offline), and rings on the
ground mark 1, 2, 5 and 10 km. The Clear day look has a sun where the ground's shading says it is, slightly warmer light
on sunlit slopes, and air that is thicker low down. Far ground is drawn with fewer triangles (?lod=0 turns that off).
The ground's edge is carried out toward the horizon so no sky shows below it (?skirt=0 turns that off), labels that
would cover another are left out, the map and peak-name credits sit in the compass band rather than over the view, and
the distance rings show only on ground that faces you (seen edge-on they looked like cracks along ridges).
Checked in a desktop browser; not yet on a phone.

**Version 0.8.7** asks less of the phone's graphics chip. The hand finder looks at every camera picture only while a
hand is in view; with none it looks ten times a second (five after 30 s), so a raised hand is still found within a
fraction of a second. If pictures keep coming late, for example when the phone is hot after a long time outdoors, each
eye's picture is made a little smaller until the phone catches up, then given back. The report has a new Graphics chip
line, and `node scripts/perf-bench.cjs` measures the same figures in a desktop browser. Checked in a desktop browser
only; not yet on a phone.

**Version 0.8.4** makes the game controller the main control. The start page and Settings have a **Control with**
choice: **Controller** (the default) or **Hands**. With the controller, the hand finder and the camera stay off, which
saves the phone's graphics chip and battery. A card in the viewer shows what each button does for 12 seconds at Start,
and the controller's View button shows or hides it: A picks, B goes back to the table, the left stick walks (or slides
the table), the right stick turns, the triggers zoom, X builds detail, Y goes to where you are, the D-pad steps through
the places and turns, Menu stops. Where the browser can rumble the controller, a pick is felt in it. Hands keeps the
pinch moves of 0.7.7. Checked in a desktop browser with a made-up controller; not yet on a phone, and whether Safari
on the iPhone can rumble an Xbox controller is not yet known.

To show it on a screen without a viewer, add `?mono=1` to the address for one picture, and drag to look round.
`node scripts/demo-video.cjs` makes a short demo film the same way. Phone reports are kept in REPORTS.md.

At full size the ground close by is soft: the elevation tiles have one point every 40 metres or so, and every 10 to 14
metres inside a detail patch (the picture's shading is finer where US lidar was used).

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
north, kept with the scan. A scan begun standing on the terrain can be coloured by how far it stands above or below
the elevation map, with the bumps marked as likely rocks or plants (guesses from shape and colour). **Scan and compare**
(0.10.6): in the US, a scan begun standing at your spot is also lined up on the USGS lidar map of a 40 m square round
you, and what changed since that lidar was flown is coloured in: browns where the ground is now higher (a rockfall, a
fill), blues where it is lower (worn, slid or dug away), grey where no change can be measured. A card gives the areas
and volumes, the year the lidar was flown where the USGS index says, and how big a change has to be to show (worked out
each time from the phone's LiDAR, the lidar map and how well the scan lined up; usually 20 to 30 cm). Plants are left
out, since the lidar map is the bare ground under them. Tools (LB), Compare shows or hides it. See [app/README.md](app/README.md). The barometer has been used on a phone; the ARKit and
LiDAR parts (0.7.0) and Scan and compare (0.10.6) have not yet: they are checked in a desktop browser with a made-up
ARKit and made-up lidar heights.

**Version 0.9.1: buildings and city 3D**, optional and off by default. Under Settings, Map layers, switch on
Buildings and city 3D, pick where it comes from, and paste your own key: Cesium OSM Buildings (a free Cesium ion
account, for personal use), Google's photo-mesh of cities (a Google Maps Platform key with the Map Tiles API; Google
bills past its free allowance), or Google's photo-mesh through Cesium ion. In the iPhone app, "My scans" places your
own saved LiDAR scans where they were made, built into 3D Tiles on the phone with nothing sent anywhere. It shows only
when you stand at full size, only inside the place, set on GEO-VR's own ground. The 3D Tiles are drawn by NASA JPL's
3d-tiles-renderer (Apache-2.0), kept in src/vendor/ so it uses the same three.js as the view. Each key stays on the
device and goes only to its own service, which sees which area you look at. It needs a signal: nothing of it is saved
for offline. Checked in a desktop browser only, with a made-up Cesium answer and made-up blocks; not yet against the
real services or on a phone.

## Meta Quest (0.11.33)

On a Meta Quest, open the site in the headset's own browser and choose Enter VR. The app works out which device it is on
and uses that device's main controls; on a Quest it also watches what is in your hands and switches as you change.

- **Touch controllers.** Point with either one: a short beam shows the way and a ring sits where it lands. The trigger
  picks there. The grip grabs the table: one hand turns it (or slides it when it is zoomed in), both hands zoom and turn
  it. The left stick walks. The right stick turns, 45 degrees at a push when you stand on the ground; at the table it also
  zooms. A picks, B goes back, X or the menu button opens Tools (point at one and pull the trigger), Y is Where I am.
  Press the left stick for a card of every button, the right stick to build detail. In flight the triggers are the
  throttle.
- **Bare hands.** A pinch picks where the hand points. Pinch and move to grab the table, pinch with both hands to zoom.
  Look at your feet for Tools, places and the way back.
- **An Xbox controller.** Press any button and it takes over with its own controls and the ring in the middle of the view,
  as on the phone. Press a Touch button to switch back.

Settings, Controls has a Comfort switch, on to begin with: turning in steps, and a darker rim while you walk or bank. The
view is drawn with WebGL 2. See-through, the LiDAR scan and the lens settings are for the phone only. Checked in a desktop
browser only, with Meta's headset emulator; not yet tried on a Quest.

## Map data

- Elevation: Terrain Tiles on AWS (Mapzen, USGS, SRTM and others), https://registry.opendata.aws/terrain-tiles/
- Geology: Macrostrat (CC BY 4.0) and the maps it draws on, https://macrostrat.org
- Aerial photos: USDA, USGS The National Map (public domain), https://www.usgs.gov/programs/national-geospatial-program/national-map
- The Earth globe: the Planetary Modeling Atlas's Earth (github.com/tbirdpower3000/planetary-atlas-v15mk2): NASA Blue Marble
  and Celestia pictures, ETOPO1 relief, EIGEN-6C4 gravity and geoid, the Earth Impact Database; every source is listed in
  `assets/earth/SOURCES.md`. Zoomed in, the globe's close-up pictures are NASA's Blue Marble Shaded Relief and Bathymetry
  map tiles from NASA GIBS (no copyright restrictions), https://nasa-gibs.github.io/gibs-api-docs/
  Past their finest zoom, the globe's hill shading and slight lift come from the same AWS Terrain Tiles the terrain uses.
- Buildings and city 3D (optional, your own key): Cesium OSM Buildings (OpenStreetMap contributors, ODbL, via Cesium ion), or
  Google Photorealistic 3D Tiles (Google and its data providers, shown as the service gives them)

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
