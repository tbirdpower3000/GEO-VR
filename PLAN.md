# Plan

The headset is a phone in a Cardboard viewer, as in VR Portal. Each step is measured on the phone before the next starts.

| # | Step | Measured by |
|---|---|---|
| 1 | The terrain as a scene seen through the lenses, opened and moved with a pinch | Pictures a second, the share late and the worst gap on the phone |
| 2 | The phone as the sensor pack: GPS and compass place the terrain around where you stand; the camera picture of the room can blend with it | How far the terrain sits from where it should, outdoors |
| 3 | On demand: look at an area and pinch, and that patch is fetched and built live | Time from pinch to a finished patch |
| 4 | Phone report and a short demo | The report |

Decided along the way:
- Its own repository (the owner, 7 Dec 2026), borrowing from VR-Portal-WebGpu rather than living inside it.
- three.js r178 from jsDelivr, no build step, heavy work in background threads, as in VR-Portal-WebGpu.
- Step 1 (0.2.0): the place shows first as a model on a table (1.4 m across, heights 1.5 times), then at full size
  where you pinch. Moves are a short blink to black, not a glide: a glide over kilometres makes people sick.
- Step 1: each eye's picture keeps a 32-bit depth; the 16-bit one first used could not tell ground 2 m away from
  ground 20 km away, and the far hills showed through the near ground.
- Step 1: pinch or the viewer's button picks; a rest of the ring (VR Portal's third way) is not in yet.
- 0.2.1, after the first phone report (7 Dec 2026: 61.7 pictures a second, none late, but one gap of 399 ms): the view's
  thread starts with the page and draws everything once before Start, so its graphics-chip programs are made then; the
  report now says what the view had just started when its worst gap came. Your hand is drawn as joints and bones (the
  owner asked for it), 45 cm ahead where the camera sees it. In dim light the hand finder finds the hand less often.
- Step 2 (0.3.0): "Where I am (uses the GPS)" fetches the nine elevation tiles round you (Terrain Tiles on AWS, zoom 12,
  about 20 to 30 km across) and stands you at your spot; walking moves you in it. The iPhone's compass heading plus the
  motion sensor's turn says where north is, and the terrain is turned to match (slowly, 3 degrees a second, once close).
  Height (the owner asked, 7 Dec 2026): you stand on the ground unless the GPS puts you well above it, by more than its
  own error. The phone's barometer would be better, but Safari does not let a web page read it (checked 7 Dec 2026: no
  Generic Sensor API on iOS); an app wrapped round this page (Capacitor's barometer plugin, for one) could, later.
  Not done in step 2: the camera picture of the room behind the table.
- Step 3 (0.4.0): at your feet, "Pinch: moves you" turns to "Pinch: builds detail". Then a pinch on the ground fetches
  the nine zoom-15 elevation tiles round that spot (about 2.5 to 3.5 km across, one height every 5 m or so in the
  tiles, built as a grid every 10 to 14 m) and lays them over the place; the coarse ground under it is let down out of
  sight. Up to three patches are kept. Measured by: time from the pinch to the finished patch, in the report.
- Step 4: phone reports are logged in REPORTS.md, a row for each. A demo film for showing people on a screen is made by
  `node scripts/demo-video.cjs` (one picture, `?mono=1`, a made-up head, in a desktop browser: what the viewer shows, not
  how it feels in one). The high, flat ground no longer shows as snow: grey-white only above 2700 m.
- 0.4.3, after the first Where I am report (7 Dec 2026: 55.1 pictures a second, 7% late, one gap of 5 s): the tiles are
  now fetched, read and coloured in a thread of their own (src/tile-worker.js), and a patch's graphics-chip program is
  made before it shows, so the view's thread does not wait for either. The 5 s gap was put down to nothing the view
  had started; a gap while the page is out of sight (another app, a notice, the lock screen) is now named as that.
- 0.5.0, easier controls (the owner asked, 7 Dec 2026, for easier ways to use the maps, to try side by side): rest to
  pick with a filling ring (panels 1 s; the ground 1.5 s if chosen; once per look), head tilt turns the table, voice
  commands (the browser's own speech recogniser), and on a plain screen a stick, two-finger zoom and turn, and keys.
  The table model can now be zoomed (0.5x to 8x, round the spot under the ring), turned and slid. Measured by: picks by
  each way, in the report, and which the owner finds easiest in the viewer.
- 0.6.0, after a code review (7 Dec 2026) and the owner's ask for an Xbox controller: the position is never written
  into the report or the bar; north is made true (WMM2025 in src/wmm.js; WebKit passes Core Location's magneticHeading
  as webkitCompassHeading); the GPS is steadied (each fix weighed by its error; you move only when the estimate leaves
  a circle of about half the error); the GPS lift switches with a 2 m margin and eases at 1 m a second; a patch's
  edge blends into the coarse ground; tile downloads give up after 10 s; rest still picks panels while detail builds;
  the GPS stops at Stop; a big north correction happens in a blink; tile pixels are read with no colour change; the
  report keeps the three worst gaps and whether the page's thread stopped too (a tick from the page five times a
  second), and names lost focus. Still to check on the phone: north outdoors against a landmark, with the phone level
  and looking down (the review asks whether heading plus alpha holds with the phone on its side).
- 0.6.1, the review's Rust advice: VR Portal's head prediction (head_push and head_at in wasm/portal_core.wasm, the
  copy the hand thread already loads) now guesses the head 25 ms ahead in the view, as VR Portal does; the report's
  Head line says in how many pictures, and ?nopredict=1 turns it off to compare. The tile colouring was tidied in plain
  JavaScript (a colour table, a square root for Math.hypot): 49 ms to 11 ms for a 768 by 768 place on the cloud
  desktop, the same colours to within one step. No new Rust and no build step. Measured by: the phone's feel when
  turning, and the late pictures in the report, with and without ?nopredict=1.
- 0.6.2, the look (the owner, 7 Dec 2026: make the app look professional): a design direction was shown first, then
  built. The start page is a card for each place (shaded relief made from the place's own elevation tile by
  `scripts/place-pictures.py`), a settings sheet for the lens settings, three short first-run steps instead of the
  paragraphs, and a problem box that names what went wrong and offers a way on (src/ui.js, which only watches what
  src/main.js writes). In the viewer the ring is chalk with a soft dark edge and a dot, amber while a hand is seen and
  glacier blue on a pinch; the panels at your feet use the same colours. Headings use Space Grotesk (OFL, in
  assets/fonts). Then a design review against industry practice (Apple's guidelines; the owner asked for one, and to
  keep the slate): buttons at least 44 points, the iPhone's own type steps, a tick on the chosen place, the report folded
  to one line, the location problem as one line with the steps behind "How to turn it on", sheets in slate with their
  title fixed, first-run steps with Back and one picture style. In the viewer the panels at your feet are in rows of
  three on one board square to your look 56 degrees down (about 20 degrees each side at most, words level), their
  words larger (54 and 38 pixels on a 512 one), the floating line wraps instead of squeezing and sits where you look,
  the ring is thicker, the hand is glacier blue and flashes amber on a pinch, and the speed figures show only when
  Settings asks. Not yet tried on the phone.
- 0.6.4, after the first report from the iPhone app (0.6.0, 7 Dec 2026: 60.7 pictures a second, 0% late, one gap of
  455 ms while moving): the fog was taken away on the table and put back at full size, and each change rebuilt the
  terrain's graphics-chip program. Now the fog stays and is only pushed out of reach on the table. On the cloud
  desktop the moves' gaps (130 to 200 ms each) went, and the slowest picture after a move fell from 45 to 17 ms. A
  move's own work, if over 30 ms, is now named in the report's gaps.
- 0.6.5, glass and blue (the owner, 7 Dec 2026: "more professional", then "I don't like that yellow", "gradients and
  shading", "a liquid glass look"): a second design pass, written as a spec against Apple's guidelines and map apps,
  with a before-and-after mockup first. The action colour is glacier blue (the owner picked it from four) in place of
  amber, in the page, the viewer, the hand, the ring and the icon's summit. The start page is "Places": the chosen
  place as a large picture with its size and relief, Where I am as a row, the rest two across, and the last run as a
  card. Tapping a place opens a sheet with its size, lowest and highest point and relief (from sites.json). Start, the
  hand and lens status and any problem sit in a floating glass dock that never scrolls away. Settings is an
  iPhone-style list with an icon on each row, the full controls folded behind one row. One icon set (Lucide, ISC
  licence). Glass: the chosen place's picture, blurred, lies under the page; cards, sheets, the dock and buttons are
  frosted over it, lit along the top edge and shaded below; none of it is drawn while the viewer runs. Sheets rise on a
  spring and can be pulled down to close; loading shows the shapes to come; reduced motion gets fades only. The app's
  icon and splash were redrawn but reach the phone only with a reinstall (iPhone builds are on hold). Not yet tried on
  the phone. Then ("make the ui like the tiles in the vr portal") places and settings became tiles drawn as VR
  Portal's Glass style draws its home tiles: tinted glass, lit rim, sheen, the tile's colour pooling at its foot, and
  its sign on a raised plate with a bevel and gloss; a chosen place or a setting that is on gets a blue outline and a
  tick. In the viewer the panels became glass too, with an icon each, a blue outline when aimed at, a blue flash on a
  pick, and a tick on the place you are at.
- 0.7.0, the iPhone app (the owner has an iPhone 15 Pro, with LiDAR): Apple's ARKit gives the head's position in metres
  as well as its turn. On the table and in a scan the view moves with you; standing on the terrain, steps move your
  spot and crouching lowers your eyes; at Where I am the GPS only corrects ARKit's drift (about 12 s to close a gap,
  at once if more than 50 m off). North comes from ARKit's world, which it sets from the compass. ARKit holds the back
  camera, so in the app the hand is found by Apple's hand finder (Vision) on ARKit's own pictures, placed at the
  LiDAR's distance, and the pinch is read from the 21 points (thumb and index tips within 30% of the hand's size).
  Scan with LiDAR, at your feet, shows ARKit's LiDAR mesh round you as it grows, coloured from the camera, and a pinch
  puts it on the table as a model: the first piece of on-demand modelling from the phone's own sensors. Safari is
  unchanged. Measured by: the report's Tracking, Hand and Scan lines on the phone.
  Scan a rock (the owner asked, 7 Dec 2026): each finished scan is saved on the phone as a true-size .glb, with the
  time, GPS position, size and a note in a .json beside it; listed on the start page, viewable on the table again, and
  shown in the Files app. Coordinates stay on the phone. After a review: the scan's colouring and packing run on a
  queue of their own in the app, and its unpacking in a thread of its own on the page, so the head's turn never waits
  behind a scan; the report says north from ARKit has no known accuracy, and how long each pose took over the bridge.
  LiDAR build steps (the owner: "lets start on 1 through 4" and "and 5", 7 Dec 2026): (1) the stutter fixes above;
  (4) saved scans are welded and simplified by meshoptimizer (1.3.0, pinned) to within 5 mm, colours kept, so a flat
  floor of thousands of triangles becomes a few hundred; (2) strike and dip: on a scan on the table, a pinch on a face
  fits a plane to the scan's points within 15 cm (least squares) and shows the dip, the dip direction and the strike
  against true north, with a disc on the face (glacier blue, or red when the patch is too rough to be a face); the figures go
  into the scan's .json under "measures" and the report; (3) the LiDAR ground lined up with the elevation map: standing
  at Where I am, about once a second the LiDAR's ground points (to about 5 m) are slid and turned a little until they
  sit best on the map (the terrain demo's snap, now in Rust: rust/ground-snap, wasm/ground_snap.wasm, run in the scan's
  thread); the height found is eased in (your eyes at their true height over the map), sideways only where the ground's
  shape clearly decides it, and nothing when you are far above the map (a roof, a bridge). (5, 0.8.0) a scan begun standing on
  the terrain is measured against the map round you (src/vsmap.js, in the scan's thread): on the table its colours can
  be switched (at your feet) to warm above the map, cool below and grey on it, and bumps rising more than 20 cm above it
  are marked, glacier blue for a rock and green for a plant (guesses from shape and the camera's green, called "rock?" and
  "plant?" everywhere). The saved .glb keeps each point's height above the map (_MAPDIFF), and the .json a summary.
  Measured by: a strike and dip on a known face (a ramp, a roof) against a compass-clinometer or a phone level app;
  the report's Ground line standing on a slope; a scan of a known boulder or bush against the map.
- 0.7.1, the looks (the owner asked, 7 Dec 2026, to bring VR Portal's styles across and improve the picture):
  src/looks.js holds one terrain shader and one sky shader, set by numbers per look (Plain, Clear day, Dusk, Survey
  lines), so no new graphics-chip program is built on a change; both ways of smoothing edges are drawn once before
  Start. The fog is now the terrain shader's own (real air's 1 - e^-d/L, or Plain's straight line
  from 4 to 40 km), and scene.fog is never set, so 0.6.4's aim (no program rebuilt on a move) holds.
  Dusk's sky is VR Portal's Sky colours, painted by the same code; its stars are drawn by the shader instead (painted
  into a 1024-wide picture they spread to soft blobs), and the land is greyed and cooled to moonlight (the owner asked
  for a better dark look). Edge smoothing is 4 samples a pixel on each eye's picture;
  with it the depth is the chip's 24-bit kind, since a 32-bit depth picture with 4 samples drew nothing in a desktop
  browser. Plain keeps the 32-bit one. Measured by: pictures a second, late share and worst gap with each look, and
  whether far ground ever shows through near ground with smoothing on (the reason for the 32-bit depth in step 1).
- 0.7.2, weather alerts (the owner asked, 7 Dec 2026; plan requirements R17 and R19): the alerts in force and the latest
  station reading from the US National Weather Service, for the GPS spot (or the middle of the place in view), at Start
  and every 10 minutes; a banner in the viewer when they come or change, a word on the top bar, a Weather line in the
  report (no station, area or position), and the last answer kept on the phone for when there is no signal. Measured
  by: the report's Weather line, and whether the banner is easy to read in the viewer.
- 0.7.3, sharper detail (the owner asked for more detailed open data, 7 Dec 2026): a detail patch now asks the USGS 3DEP elevation service (1 m lidar where it
  exists in the US) for one 1024 x 1024 picture of heights over the same nine zoom-15 tiles' area, read by src/tiff.js.
  The colour picture shows about 2.5 m detail while the mesh stays 257 x 257 (smooth before sharp). Where 3DEP does not
  answer, is not a TIFF, has over 1% of heights missing or takes over 15 s, the nine standard tiles are used as before;
  ?detail=tiles forces them. The report says how many patches came from each and the last fallback reason. Measured by:
  the report's "Detail on demand" line on the phone and how the ground looks close by; not yet tried on a phone.
- 0.7.4, an earthquake layer (the owner's geology sketch: "on-demand EQ epicenter and focus"): the earthquakes of the
  last 30 days inside the place, magnitude 1.5 and up, from USGS's catalogue (src/quakes.js, on the page), drawn by the
  view's thread as a ring on the ground at the epicentre, a dot at the true depth of the focus (seen through the
  ground; on the table the depths are drawn 1.5 times, like the heights), and a line between. Size by magnitude, colour by
  age. Rest or pinch on one for its magnitude, time and depth, and USGS's aftershock forecast for those of magnitude 5
  or more. Asked for at each place and every 10 minutes while running; the last answer kept for no signal. Switched in
  Settings under Map layers (one saved object, geoLayers, shared with the geology and photo layers). Magnitude 1.5, not
  2.5: a place is only 20 to 30 km across, and at 2.5 most places show nothing in a month. Measured by: whether the
  dots and their details can be picked in the viewer, and the frame figures with the layer on and off.
- 0.7.5, geology layer (the owner asked, 7 Dec 2026, to go ahead on the planned open data): Settings has a Map layers
  section; Geology draws Macrostrat's rock map over the ground, on the place (one map zoom finer than its relief) and on
  each detail patch, all fetched and drawn in the tile thread (src/layers.js lists the layers, so an aerial photo is one
  more entry). A layer that does not load is skipped and counted, never a failed build. Switching a layer redoes the
  picture of the place and of each patch where you stand; nothing else moves. At your feet the pinch cycles moves you,
  builds detail, names the rock (only with geology on): the pick asks Macrostrat's API for the unit at that spot and shows
  its name, age and main rock kind, and the same is shown after a move; "what rock" does it by voice. The credit shows in
  the Settings row and once as a hint. Unverified: Macrostrat's hosts were unreachable from the cloud, so the tiles' finest
  zoom (14 is a guess, a setting in the entry), whether faults show in the carto tiles, CORS, and the API's answer shape
  (field names, the rock-kind text) are unchecked, and the checks use made-up tiles and a made-up answer. Not tried on a
  phone.
- 0.7.6, aerial photo layer: one more entry in src/layers.js (USGS National Map imagery; ArcGIS tile order zoom/row/column),
  switchable in Settings under Map layers (geoLayers key `imagery`), draped on the place and on each detail patch by the same
  path as geology, and it works together with geology (photos first, geology over them). In the tile thread the photo is drawn
  solid and then the relief's own light and shade is multiplied in at 35% over each photo tile that came, so hills still read;
  a tile that fails (outside the US, no tiles) leaves the relief showing and is counted, never a failed build. The report has
  a Photos line after the Geology line; the credit shows in the Settings row and once as a hint. Unverified: the host was
  unreachable from the cloud, so the finest zoom (16 is a guess, a setting in the entry), CORS and coverage are unchecked,
  and the checks use a made-up photo tile. Not tried on a phone.
- 0.7.7, the owner's ask to rank the hand control games' moves and use the easiest: a short pinch picks as the
  fingers open; pinch, hold and move turns and zooms the table; an open hand held still 0.6 s goes back; a hand lost
  under 0.25 s keeps the pinch (src/gestures.js). Measured by: the report's Hand moves line (picks, drags, backs,
  pinches kept) and whether the owner finds turning and zooming by hand easier than tilt or voice.
- 0.7.8, after a security scan (7 Dec 2026): a shared scan's .glb no longer carries the GPS position (it stays in the
  .json on the phone); the location prompt's words say what is really sent (a rough area to the map services, the exact
  position only to a computer you link); recordings and scans can no longer be committed by accident (.gitignore); the
  iPhone build runs read-only, with a separate release step on main the only part that may write; Playwright pinned.
- 0.7.9, send to a computer (the owner, 7 Dec 2026: "stream my phone data to a computer", then "so my RTX 3060 could
  help build better maps", "an option but not a requirement"): pc.html on the computer shows a 6-letter code; the
  phone links from Settings (or by the QR code) and sends its head, GPS, compass, barometer, hand and speed figures
  straight to the computer (WebRTC; the relay sees only scrambled notes). The computer shows them live, records a
  .jsonl file and plays it back; it can send to the phone (a note now). The phone never waits for the link and
  carries on alone if it drops. docs/STREAM.md has the file format and phase 2 (the computer's graphics card builds
  finer ground, then fuses LiDAR, then an optional native helper). Measured by: on the phone, linked to the computer
  on home Wi-Fi, the report's pictures a second and late share against an unlinked run, and the Computer link line
  (readings sent, dropped, round trip).
- 0.8.1, a wake word for the voice (the owner asked, 7 Dec 2026): commands run only after "Geo" (changed in Settings,
  blank for none), in the same breath ("Geo, zoom in") or within 6 seconds, while a blue "Listening" sign shows a little
  below the ring. The phone's own speech recogniser still does the hearing, now with words as they come so the sign
  shows early; the wake word is matched in what it writes (with the spellings "Gio", "Jio", "G O" for Geo). A keyword
  spotter on the phone (a small wasm model) would keep sound off Apple's servers, but the ready-made ones need a
  developer account key or an unproven Safari port, so it waits; native iPhone speech waits for the app builds.
  Measured by: how often "Geo" is heard when said (the report's "heard N times" against the times said), commands
  run by talk that did not start with Geo (should be none), and pictures a second and worst gap with Voice on.
- 0.8.2, the picture's look in Settings: a "Picture" group of four tiles (Clear day, the default; Dusk; Survey lines;
  Plain) that calls the same setLook as the L key and keeps the choice as geoLook; the chosen one has the blue rim and
  tick, and it is marked again whenever Settings opens, in case the viewer or the L key changed it. The sticky
  Settings title is now solid enough that tiles scrolling under it do not show through. Not tried on a phone.
- 0.8.3, offline map packs (the owner asked, 7 Dec 2026): Settings has an Offline section. For the place chosen on the start
  page it saves the place's terrain, the ticked layers (photos, geology; the ones on in Settings to begin with) at the zoom
  the viewer uses, and "detail round the middle": zoom-15 elevation tiles over a square of 1, 3 or 5 km (round you for Where
  I am), with each ticked layer at the detail zoom over the same square, so a detail patch built anywhere in the square
  works with no signal. The size is estimated first ("about N MB"); saving runs 6 tiles at a time on the start page, never
  in the viewer, retries a failed tile once and counts it, and can be stopped (taking back what that run added). Saved
  places are listed with size, date and any tiles that did not save, each with Delete. The tile thread reads saved tiles
  straight from Cache Storage before the network, so packs work with no service worker too (the iPhone app most likely
  cannot run one without a native change), and counts tiles from saved packs and from the network for the report's Offline
  line. A service worker (sw.js, scope the page's folder; not in the iPhone app, not with ?nosw=1) keeps every page file and
  the pinned three.js and hand finder for opening with no signal after one visit (network first, so updates still arrive). The list of packs is in the phone's own storage; no place or
  position goes into the repository or the report. Unverified: how much storage an iPhone gives a site and whether
  Safari clears it for a site not used for a while unless it is added to the Home Screen (the page asks for lasting storage
  once, the answer is not shown); the hand finder works offline only after it has run once with signal; the tile hosts'
  terms for bulk saving of imagery. The checks use made-up tiles, cut the network by routes and check the cache's contents
  and the page's own report. Not tried on a phone.
- 0.8.4, the controller first (the owner asked, 7 Dec 2026: "the option between a controller or hand control", then
  "focus on the controller now"): a Control with choice, Controller by default or Hands, kept between visits. With the
  controller the hand thread is not started, the camera is not opened, and ARKit is asked for no hand (its Swift part
  already had the switch), so the phone does less. A button card in the viewer (12 s at Start, View button to show or
  hide), rumble on picks where the browser offers it (Chrome does; Safari is not known), and a Control with line in the
  report. Settings shows the hand moves switch only with Hands. Measured by: on the phone with the controller, the
  report's pictures a second and late share against a run with Hands, and whether the card and the rumble are there.
- 0.8.5, offline fixes after a code review: the site's folder address (as people open it) opens with no connection; a
  full phone stops a save, takes back what it added and says there is no room; the app, if it has no tile storage, says
  saving works in Safari; one page load takes all its files from one source (network or saved copy), never a mix.
  Measured by: opening the site from the Home Screen in airplane mode after one visit, and the report's Offline line.
- 0.8.7, better use of the graphics chip and the processor (the owner, 7 Dec 2026: "look into better gpu and cpu
  usage"): the hand finder, which costs the graphics chip 10 to 16 ms a look on the phone, now looks at every camera
  picture only while a hand has been seen in the last 2 s; with none it looks ten times a second, and five after 30 s
  (a raised hand is still found within a tenth or a fifth of a second, then followed at full speed; ?handpace=full looks
  at every picture, to compare). Smooth before sharp: when pictures keep coming late (over 5% two seconds running, with
  nothing just built or moved, at 15 or more pictures a second), each eye's picture is made smaller a step (85%, then 70% across) and given back after
  20 s with none late, so a phone that grows hot on a long walk keeps the head smooth (?eyes=full holds them full size).
  The report gets a Graphics chip line (draws and triangles a picture, each eye's size, any easing; with ?gputime=1 the
  chip's own time a picture where the browser offers it) and the hand finder's looks a second.
  `node scripts/perf-bench.cjs` measures these in a desktop browser. Measured by: on the phone, the Hand line's looks a
  second with no hand up (about 10 or 5, from about 30), the same pictures a second and late share as before, and, on a
  long outdoor run, whether the Graphics chip line says the eyes were eased.
- 0.8.11, a clearer run report (the owner, 7 Dec 2026: "how we can better this reporting structure", and "not just look
  into the data we are reporting; I like the copying and pasting"). Copy report stays the way to send it. The report now
  opens with one "In short" line (smooth or not, what worked, and any failure or fallback found further down), then its
  lines under headings (Speed, View, Place and map layers, Controls, Sensors), and ends with a "For the log" line that
  `node scripts/report-row.cjs` turns into a draft REPORTS.md row. Repeats are gone (the controller's presses are said
  once; no Hand or Hand moves lines on a controller run; each eye's size is on the Lens line unless eased; layers that
  were off share one "Off:" line). New figures: the time from Start to the first picture, the slowest second's draw time,
  why a pick found nothing (at the sky, past the map's edge, or no face to measure), and each layer's slowest load. Cut:
  the lens's degrees when they are the usual 90 by 90, the weather's temperature and sky, "4 samples a pixel". A Share
  button beside Copy opens the phone's share sheet where the browser has one. Measured by: the next phone report, read
  for whether the "In short" line matches what the owner saw, and whether the row script fills the log without edits.
- 0.8.18, memory (7 Dec 2026): each detail patch's picture is sent to the graphics chip at once and the page's own copy
  is let go (up to 9 MB a patch with photos on); the tile thread's drawing surfaces are made 0 by 0 as soon as their
  pixels are read (Safari counts all surfaces against a limit of its own); the saved weather keeps the last 12 spots,
  as the earthquakes do. The report has a Memory line: the map pictures, shapes, LiDAR scan and eye pictures, worked out
  from their sizes (not read from the phone), and the most held at once. In a desktop browser (Playwright's Chromium,
  WebGL, photos and geology on) three detail patches took about 58 MB less of the page's memory, in two runs each way;
  no growth over nine patches, six place changes and four layer switches, before or after. Measured by: the Memory line
  and whether the app is ever closed by iOS (a reload back to the start page) after many patches or a long scan.
- 0.8.19, WebGPU start in desktop Chrome (found on the PC bench, 7 Dec 2026): the page stayed at "Starting" because
  Start came while WebGPU was still starting (about half a second on a desktop), and the size it carries was set on a
  camera not yet made; the error was caught and the view never began. The size is now kept until the scene exists. On
  the RTX 3060 in Chrome: WebGPU, 75 pictures a second, none late. A quick check sends Start before the graphics are
  ready. Measured by: the phone report's pictures a second and late share, unchanged.
- 0.8.21, the USGS lidar map (3DEP, about 1 m heights) on the phone: the 0.8.7 phone report showed it never used, because
  the service sends its heights LZW-packed (TIFF compression 5) whatever is asked for, and the page read only zlib. The
  page now reads LZW too (checked exactly against files written by another program). The map is a 2 to 4 MB download, so
  if it has not come within 1.5 s the standard detail is built at once and the map sharpens the same patch when it lands.
  Wording says "USGS lidar map" (downloaded height data), so it is not mistaken for the phone's own LiDAR.
  Measured by: the report's Detail line after three pinches in the US (patches from the USGS lidar map, time from the
  pinch to the first patch, and "USGS lidar map sharpened one in N s").
- 0.9.1, buildings and city 3D (the owner asked, 7 Dec 2026: "can we use cesium to help with the modeling", then "lets
  use nasa 3-d tile scanner"): NASA JPL's 3D Tiles loader (3d-tiles-renderer 0.5.4, Apache-2.0) bundled once into
  src/vendor/3d-tiles.js by scripts/vendor-3d-tiles.cjs so it shares the view's pinned r178 WebGPU three.js, loaded only
  when the layer is switched on. Sources: Cesium OSM Buildings or Google 3D through Cesium ion, or Google 3D direct, each
  with the owner's own key kept on the device; in the app, the saved LiDAR scans made into a 3D Tiles set on the phone.
  Drawn at full size only, clipped to the place, set down on GEO-VR's ground by measuring the gap under each piece (the
  geoid). Measured by: on the phone, standing in a town with Buildings on, pictures a second and late share against a
  run with it off, the time to the first piece, and whether buildings stand on the ground. Unverified: the real Cesium
  and Google services (the cloud cannot reach them), Google's logo rule (only its name is shown as text), memory on the
  phone (the loader is held to about 160 MB), WebGPU on a real graphics chip.
- 0.10.0, the Earth globe (the owner asked, 7 Dec 2026: "can we add in the earth model to work with the already existing
  code", "can we load mt st helens from the atlas in this version" and "can we add the data from it too"): the Earth
  from his Planetary Modeling Atlas (planetary-atlas-v15mk2, earth.json) stands on the pedestal as a globe 80 cm across
  (src/globe.js; assets/earth/ made by scripts/earth-pack.py). Opened by Earth at your feet, Earth in the controller's
  Tools ring (LB), the voice ("Earth"), or Earth on the start page. The sticks spin and tip it, the triggers make it bigger,
  X steps through the atlas's maps (colour, clouds, night lights, relief, gravity, geoid); the ring names the place
  under it (GEO-VR's own places, launch sites, 189 impact craters, features) with the height, gravity or geoid there.
  A pick inside a GEO-VR place opens it (Mount St. Helens opens GEO-VR's St. Helens); anywhere else it builds the
  place from the nine elevation tiles round the spot, as Where I am does, with every map layer. The report says how
  often it was opened and picked, never where. Measured by: on the phone, pictures a second and the worst gap while
  spinning the globe and on opening it (its pictures are made then, in the dark), and whether the ring lands where
  you aim. Not yet tried on the phone. Not offline: the globe's files (about 3 MB) are not in the saved copy.
- 0.10.3, zoom and movement fixed (the owner, 8 Dec: "the zoom and movement seem to be messed up"): the triggers and the right stick go by
  time, not by picture (they zoomed 4.4 times a second at 60 Hz, faster on a 120 or 144 Hz screen; now about twice a
  second, and 60 degrees a second); zoomed in on the table the model is cut at the table's edges and its heights stop
  growing past twice, so it no longer reaches round you; the globe zooms to six times, standing back so the spot under
  the ring stays there. tests/controls.test.cjs drives every control with a made-up controller (CHROME=1 for the
  installed Chrome).
  On the PC (Chrome, RTX 3060, 75 Hz
  screen) the bot passed 30 of 30 with the fix and failed 17 of 30 on 0.10.1.
- 0.10.4, the atlas's gravity and geoid on the ground (the owner, 8 Dec, chose "drape the atlas's gravity and relief
  maps over the 3D terrain"): two Map layers, Gravity (atlas) and Geoid (atlas), drawn in the tile thread from the Earth
  globe's own numbers (assets/earth/grids.bin; nothing fetched or saved) as a colour wash (blue below, warm brown above,
  no yellow) with a contour line every 5 mGal or half metre. In the viewer: Tools (LB), Gravity map steps gravity,
  geoid, off; the voice says "gravity map", "geoid map", "gravity off". Turned on, a card says the range across the
  place ("+12 to +48 mGal across this place") and that one value every half degree (about 55 km) shows only the broad
  trend. The atlas's relief is not draped: the place's own terrain is far finer (10 to 30 m). Both have Sources entries
  (C8). Measured by: the drape time in the report's layer line, and whether the trend reads on the phone. Not yet
  tried on the phone.
- 0.10.5, a more detailed atlas, step 1 (the owner, 8 Dec: "can we make a more detailed version of atlas in this app"):
  the Earth globe zooms in to 800 times (it was 6), standing back as it grows so the spot under the ring stays put; at
  800 a metre in front of you is about 30 km of the Earth, the size of a GEO-VR place, so a pick hands over to the 3D
  terrain. From about 1.5 times, NASA's Blue Marble map tiles (GIBS, web mercator, zoom 4 to 8, about 610 m a pixel at
  8) are laid on the patch in front of you (src/globe.js: 5 by 5 at the finest zoom the size wants, 3 by 3 at each
  coarser one, 6 asked at once, 90 kept), on the Colour and Relief maps. The dots and rings shrink as it grows; the
  triggers zoom twice as fast on the globe. Sources entry globe-tiles (C8). Checked: the address answers to zoom 8 from
  the PC, with cross-origin allowed; the checks use one stand-in tile. Next steps: the elevation tiles' hill shading
  and a slight bump on the near patch; finer gravity and geoid (EGM2008 or WGM2012), prepared on the PC. Measured by:
  pictures a second and the worst gap while zooming in on the phone, and how long the close-up tiles take to come.
  Not yet tried on the phone.
- 0.10.6, scan and compare (the owner picked it, 8 Dec 2026: "your LiDAR scan of the ground sits on top of the USGS lidar
  map, and whatever changed (a rockfall, erosion, a new cut) is coloured in"): a scan begun standing at your spot asks
  the USGS 3DEP service for the lidar heights of a 40 m square round you (81 by 81, 0.5 m apart), and the USGS lidar
  index for when and how well it was flown. When the scan ends, src/compare.js (in the scan's thread) lines it up on
  them: slid up to 3.5 m and turned up to 6 degrees (GPS and compass error) to the smallest middle spread, then raised
  or lowered; only raised or lowered on flat ground. Each point's height above the lidar ground is a change when it is
  over the level of detection (95%: phone 2 cm, lidar 10 cm or its quality level's figure, and this scan's own spread);
  green above the ground is a plant and left out. 50 cm squares give areas and volumes higher and lower. Browns higher,
  blues lower, grey no measurable change (no yellow, C1). On the table: the colours and a card at once; Tools, Compare
  shows or hides them; the saved .glb keeps each point's change (_MAPDIFF) and the .json the summary (no place). Sources
  has a "Scan and compare" entry (C8). The report's "Scan and compare" line has counts only (C3). Measured by: on the
  phone, a scan of ground that has not changed (a paved lot, a lawn) should come out almost all grey with a level of
  detection near 20 cm, and a scan of a fresh pile or a dug hole should show it at its measured size; plus how long the
  lidar takes to come. Unverified: the real USGS lidar index fields (the cloud cannot reach it; the page finds the layer
  by its collect_end field and says "not known" otherwise), and anything on a phone.
- 0.10.7, a more detailed atlas, step 2: past NASA's finest picture (zoom 8, about 610 m a pixel; from about 45 times
  on) the globe goes on to zoom 12 with the AWS elevation tiles the terrain uses (src/globe.js): the zoom-8 colour
  stretched over each finer tile, hill shading from the north-west worked out from the heights (no trig per pixel; the
  sea left as NASA drew it), and the tile lifted by three times the ground's height (sea flat; at 800 times a 4 km
  mountain stands about 60 cm). The PC run (real tiles, 75 pictures a second, worst gap 13.4 ms while zooming) found the
  first shading too faint and the lift unseen at 175 times, so the slopes are steepened (about 4 times at zoom 9, 1.5 at
  12) and the shading made stronger. The second PC run read well (clear shading, raised ridges, 0 late pictures) but
  showed a square edge where the shaded zoom-9 tiles met the plain zoom-8 ones, so every tile from zoom 6 is now shaded
  and lifted the same way. Coarser layers kept: 4 below the finest, not all the way to 4. Sources entry globe-shading (C8).
  Checked on the PC's run of step 1: NASA's tiles line up (Greenland, 113 of 113 tiles, 75 pictures a second), but
  coasts look blocky at 174 times; this step is for that. Measured by: the worst gap while zooming in on the phone (the
  shading runs in the view's thread; its cost a tile is not measured yet), and whether the shading reads.
  Not yet tried on the phone.
- 0.10.8, a more detailed atlas, step 3: the gravity and geoid on the ground now come from grids three times finer,
  one value every sixth of a degree (about 18 km apart, was 55 km): assets/earth/gravity10.bin and geoid10.bin (2161
  by 1081, Int16, 4.7 MB each, loaded only when the layer is on), made on the PC with a small script from
  Fatiando a Terra's EIGEN-6C4 grids (CC BY 4.0). Gravity is the disturbance at 10 km up (gravity less WGS84 normal
  gravity), the same quantity as the globe's; the geoid is kept to 10 cm. If they cannot load, the half-degree grids
  are used (the card then says so). Checked on the PC: Mount St. Helens +16.2 mGal (was +6.6 at half a degree), Hawaii
  436 (was 418), the Mariana Trench -236 (was -178). Sources entries updated (C8); .gitattributes keeps *.bin binary
  so Windows checkouts do not change them. Not yet tried on the phone. Next: the same grids for the globe's ring
  values when zoomed in.
- 0.10.9, a more detailed atlas, step 4: on the Earth globe's Gravity and Geoid maps the value under the ring comes from
  the same finer grids the ground uses (every sixth of a degree, about 18 km; src/globe.js asks for the one file it needs
  only when that map is shown, and shows the half-degree value until it comes). The globe's own map pictures stay at
  half a degree. Sources entries say so (C8). Not yet tried on the phone.
- 0.10.10, seamless loading (the owner asked, 8 Dec 2026: "I want the views to load in seemlessly"): new ground glides in
  over 0.7 s (picture cross-faded, heights eased from what was shown, src/looks.js terrainMaterial with shape) for a
  detail patch, the late USGS lidar map and a layer switch; your eye height eases with the ground. Found on the way, in a
  desktop browser: the late lidar map turned the patch black (its picture was set as .map, which a node material does not
  read, and the shown picture was let go) and the next far-ground step put the standard heights back. Work spread over
  pictures (picture upload, then program, then shown; only changed patches rewritten; four patch materials made before
  Start and used again; each patch's program made ahead just as it is drawn, under the table's clipping, which removed an 80 ms pause on the PC); the new place's picture uploaded
  in the dark. Tile thread: tiles kept for the run (32 MB), a second try for tiles with no answer, "not offered here"
  remembered, a picture with missing tiles redone up to twice; detail fetched ahead where the ring rests on the table
  and the place round you when the places at your feet show. scripts/load-bench.cjs measures a patch and its sharpening.
  Measured by: on the phone, the worst gaps while detail builds and sharpens (the 0.10.0 run had 124 to 134 ms), the
  Photos line's tiles that did not come, and whether any patch pops or goes dark. Not yet tried on the phone.
- 0.10.11, jet flight (the owner, 8 Dec 2026: feel like a fighter jet or a spaceship from the future when moving; then "it
  doesn't need a cockpit or sound effects just the movement of the camera", CORRECTIONS.md C10): Tools ring (LB), Jet
  flight lifts you about 120 m over the ground at 70 m/s, nose the way you look. Right trigger faster (to 400 m/s), left
  trigger slower, both let go and the speed holds; left stick left and right banks and turns (up to 40 degrees a second,
  the view leaning at most 10 degrees into the turn), up and down climbs and dives. You are lifted over the ground ahead
  (looked at 1.5 s ahead, at least 25 m up), and at the place's edge the nose is turned home. B, or the tool again,
  lands you where you are. Close-up detail is not built while flying fast or high. Only the camera moves: nothing is
  drawn round you and nothing is played. scripts/fly-bench.cjs measures a flat-out flight on a computer.
  Measured by: on the phone, the run report's pictures a second, late share and worst gaps during a flight (the Jet
  flight line gives the top speed and distance), and whether it feels smooth or sickening. Not yet tried on the phone.
- 0.11.1, what rock (the owner, 8 Dec 2026, from the list of what Rockd and other field apps do: "1 and 2", 1 being
  "look at a spot to see what rock it is"): Tools, What rock (or "what rock" said) puts a card under the ring with the
  rock's name, age, make-up and kind, from Macrostrat's /geologic_units/map (the finest map's unit when several answer)
  and the map it is from (/defs/sources: name, year, scale). The ring must rest 0.4 s on a new spot (about 100 m from
  the last); one question at a time, answers kept for the run. src/view/rock-lens.js. The edge figure is a rule of thumb
  (half a millimetre at the map's scale), not measured. Not yet tried on the phone: to measure, the card's wait after
  the ring rests, and whether the card under the ring is easy to read in the Cardboard viewer.
- 0.11.5, no freeze as detail goes in (the owner's phone run, 8 Dec 2026: a 528 ms gap "while placing the detail", "it
  froze when I started walking"): the new patch's edge flash now uses one material made at Start (a new one each time
  had its programs built in the middle of a picture, for both eyes and both faces), and the detail patches' materials
  are drawn at Start with an index and two pictures, as a real patch is, for both looks (before, the program made then
  did not match). The quick test checks that placing a patch builds no new program. Measured by: the worst gap while
  walking with detail building by itself. Not yet tried on the phone.
- 0.11.7 and 0.11.9, jet flight that starts and flies like a jet (the owner, 8 Dec 2026: "the flight mode sucks", "it
  doesn't start, we are still stuck walking", then "I want it to bleed in turns, stall and have cockpit warnings",
  CORRECTIONS.md C11). 0.11.7: ARKit's small head steps no longer land the jet; Jet flight first in the Tools ring.
  0.11.9: a point-mass flight model in src/flight.js (the load the wing can give grows with speed squared and air
  density; induced drag bleeds speed in hard turns; a stall past the wing's limit; throttle held where left; wings
  level by themselves), warnings STALL, SPEED, PULL UP, OVER G, OVERSPEED (src/view/flight-warn.js, a card and a
  rumble, no sound). The plane model and 1st/3rd person views are the F-104 work. Measured by: on the phone, whether
  turns, stalls and warnings feel right, the report's Jet flight line (stalls, speed bled, warnings) and the late share.
  0.11.14, after the owner's 0.11.9 run (586 s, 135 km flown, worst gap 2664 ms, 77 stalls, 106 SPEED warnings): the
  plane's lights stay in the scene (three.js keys every object's program on the scene's lights, so showing or hiding
  them rebuilt everything), the plane is made ready as the Tools ring opens, no detail patches while flying; a full pull stalls
  only when slow, SPEED only when slow, warnings held 1.5 s. Measured by: no gap over 100 ms as a flight starts or
  lands, and far fewer stalls and warnings for the same flying.
  Not yet tried on the phone.
- 0.11.12, reaction time (the owner, 8 Dec 2026: "add in code to measure reaction time", "maybe create a small game for
  the plane"). Two measures in the run report. How fast the app answers: a controller press, and each head reading, to
  the picture drawn after it (middle and worst ms; the screen shows it a little later, which a web page cannot see).
  Your reactions: Ring run in the Tools ring, a round of ten rings over the real ground in jet flight, each timed from
  when it shows to your first stick move toward it; and each flight warning (STALL, PULL UP...) to your first stick
  or trigger move. Measured by: the report's "How fast the app answers" and "Your reactions" lines from a phone run with
  the controller and one round of Ring run. Not yet tried on the phone.
- 0.11.17, after the owner's first Ring run on the phone (0.11.12, 8 Dec 2026: 0 of 5 rings through, a reaction of
  1.7 s, press to picture 2000 ms, warnings answered in 0.02 s). A press is timed when the page reads it (the iPhone's
  controller time is on another clock); a warning is timed only from a stick or trigger move begun after it; rings are
  80 m round (was 60), drawn thicker, about 10 s ahead, with a beacon in the middle that stays about 3 degrees across.
  Measured by: the report's "How fast the app answers" (press figure under 100 ms) and "Your reactions" (rings through,
  reaction time) from a phone run. Not yet tried on the phone.
- 0.11.19, the Tools wheel in pages (the owner, 8 Dec 2026: the wheel was too crowded; picked "category pages";
  "the wheel allows move with the controller"). LB shows four groups (Fly, Field, Look, Sky and Earth) with a count each;
  A opens a group's wheel, B goes back. The D-pad or either stick points at a spot on the wheel. Measured by: the report's
  "Tools opened ... groups opened" line from a phone run, and whether the owner finds tools quicker. Not yet tried on the phone.
- 0.11.32, a first version for Meta Quest (the owner, 24 Dec 2026: "can we make a version I could try in a meta quest").
  The same page opens a WebXR session in the headset's browser; the Touch controllers are read as the one controller.
  Measured by: the report's "Headset (WebXR)", pictures a second and late share from a run on a Quest (aim: its own rate,
  72 a second or more, under 2% late). Not yet tried on a Quest.
- 0.11.33, the Quest's own controls (the owner, 24 Dec 2026: "actually make it good for the meta quest", "so it knows what
  device it is running on and switch to its main controls"). After Meta's guidance: point with the controller or hand,
  trigger to pick, grip to grab, A and B, the menu button, turning in 45 degree steps, a darker rim while moving. What is in
  your hands is watched, not guessed (src/xr.js); the device itself is named in src/device.js. The Xbox controls are
  unchanged. Measured by: the report's "Device" and "controls" lines, and pictures a second as for 0.11.32. Not yet tried
  on a Quest.
