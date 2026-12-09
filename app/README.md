# GEO-VR as an iPhone app

This folder wraps the GEO-VR web page in a small iPhone app with [Capacitor](https://capacitorjs.com). The page is the
same one the site serves, copied in unchanged; the app adds what Safari cannot do: the phone's barometer, Apple's ARKit
tracking and hand finder, and LiDAR scanning.

Status: the app is built by GitHub on a Mac in the cloud. It has not yet been installed on a phone.

## What the app adds

- **The barometer.** Apple's altimeter gives the change in height since Start (to about 10 cm), the air pressure, and
  on newer iPhones a height above sea level. The page asks for a reading once a second and puts it in the report
  (a "Barometer (app)" line). On the web site there is no such line. The native part is
  `ios/App/App/CapacitorView.swift`; the page's side is `../src/barometer.js` (and `../src/arkit.js` for ARKit).
- **ARKit tracking (0.7.0, not yet tried on a phone).** Apple's ARKit follows the phone with the camera and the motion
  sensors together, so the view gets your position in metres as well as the turn of your head: lean in to the model on
  the table, crouch, or walk, and the view moves with you. Standing at Where I am, your steps move you at once and the
  GPS only corrects ARKit's slow drift. ARKit also sets north from the compass. A box on the start page, "Use ARKit",
  switches it off (the page then works as on the site).
- **The hand, from ARKit's camera.** ARKit holds the back camera while it runs, so the page cannot open it for its own
  hand finder. Instead Apple's hand finder (Vision) looks at ARKit's pictures, 30 a second, and on phones with LiDAR the
  hand is drawn at the distance the LiDAR measures. The pinch works as before. The report's "Hand (app)" line says how
  often the hand was found.
- **Scan with LiDAR (iPhone Pro models).** Among the choices at your feet. It shows ARKit's LiDAR mesh of what is round
  you at full size, growing as you look round, coloured from the camera where the camera saw it. A pinch ends the scan
  and puts it on the table as a model. The report's "Scan (app)" line gives its size.
- **Scan a rock: saved scans.** Each scan is kept on the phone at true size as a .glb file (metres, y up, -z toward
  true north), with a .json beside it holding the time, the GPS position, the size and a note. They show in the Files
  app under On My iPhone, GEO-VR, Scans, and on the start page under Saved scans, where each can take a note, be put
  back on the table in the viewer, shared (AirDrop, Mail, Save to Files) or deleted. Blender and most 3D tools open
  .glb files. Share sends the .glb alone, which holds no GPS position (from 0.7.8); the position stays in the .json on
  the phone. Nothing is sent anywhere by the app itself.
- The native part can also hand the page the LiDAR's raw distances and a camera picture, for later page features
  that then need no new install.
- **Scan a rock on a table (rock.html; Saved scans, "Scan a rock on a table, phone in hand").** Handheld, no viewer, no
  map and no GPS needed (a scan with no GPS fix is kept as "indoors"). Aim the ring at the rock from 20 to 40 cm and walk
  slowly round it. A few times a second the page takes the LiDAR's distances and a camera picture (the two methods
  above, so it needed no new install) and merges them into one closed, coloured shape in 2.5 mm cubes (6 mm for a
  bigger rock): the table is cut away and the unseen underside filled flat, so the size and volume are measured. The
  left bumper (or A) on a controller starts and finishes. Saved scans gain "Turn it round", which shows one turning.
  Limits: the iPhone's LiDAR measures to about 1 cm, and published tests found it poor below about 10 cm, so a
  pebble comes out as a smooth lump with the right colours; a fist-sized rock or larger shows its shape. Fine detail
  comes from Photo scan, below. Not yet tried on a phone.
- **Photo scan (app number 3; iOS 17 or newer on an iPhone with LiDAR).** On the Scan a rock page, "Photo scan: finer
  detail (Apple)" opens Apple's own guided Object Capture screen: point at the rock, fit the box, walk round it while it
  takes photos, then Finish. The phone builds a textured model from the photos in a few minutes (on an iPhone Apple
  offers only its "reduced" detail level; the finer levels need a Mac). It is kept as a .usdz (Apple's file, opens in
  Quick Look) and a .glb with its picture, with the .json beside them. Built only on GitHub's Mac; not yet tried on a
  phone.
- **Native view (app number 6, trial).** "Try the native view (Swift, trial)" on the start page opens the picked
  place as the page's table, drawn by the app's own Swift code (`ios/App/App/NativeView.swift`, Apple's Metal) rather
  than the web page, with the head's turn from the motion sensors and the Xbox controller. Its figures (pictures a
  second, worst gap, chip time, heat, battery) show on the start page when it closes, to compare with the page's own
  report. Terrain only for now. Built only on GitHub's Mac; not yet tried on a phone.
  App 7 added ARKit (with the gyro mixed in; D-pad up steps through the head modes) and the orientation lock. App 8
  adds jet flight (LB; the page's own `src/flight.js` run by JavaScriptCore), the plane from the page's model in third
  person (right stick press in flight), see-through with ARKit's camera picture (D-pad down), and the 120 pictures a
  second setting (`CADisableMinimumFrameDurationOnPhone`), which X now really reaches.
  App 9 adds the ways in listed below, so later features come from the page.
- **No status bar or home bar**, and the screen stays awake while the app is open (the phone is in a viewer).
- The permission prompts for the camera (ARKit, the hand finder and the scan), location (placing the terrain where you stand) and Motion &
  Fitness (head turning and the barometer) carry
  their own words, set in `ios/App/App/Info.plist`.

Everything else (the head tracking, the lens fitting, the hand finder, three.js) is the web page itself.

## Native view: the ways in (app 9)

App 9 (page 0.11.21) adds these to the native view, for features still to come (the Sextant's stars, the Moon, drones,
a cockpit, reaction timing). The page side is in `src/native-view.js`; the app side in `NativeView.swift`.

- **What the app can do.** `NativeView.available()` gives `{ metal, api: 9, features: [...] }`; on the page,
  `nativeCan()`. Before app 9 there is no `api`, so a page can tell an old app and leave a feature out.
- **Scene ops**, sent when the view opens (`addNativeScene(fn)`), while it is open (`nativeScene(ops)`), or by a
  hook. Each is `{ op, ... }`:
  - `add` `{ id, kind: 'mesh' | 'points' | 'lines', pos, nrm?, col? or rgb?, uv?, idx?, tex?, space?, m?, size?,
    unlit?, show? }`. pos, nrm and uv are Float32Array as base64 (`nativeArray`), col RGBA bytes, idx Uint32Array, tex a
    PNG or JPEG as base64. space: `world` (the ground's metres, x east, y up, z south, centre 0), `table` (metres on
    the table) or `head` (fixed to the eyes). m: 16 numbers, column by column, as three.js's `Matrix4.elements`.
    face: `true` keeps it turned to the eyes (labels, cards: a picture on a flat square).
  - `set` `{ id, m?, show?, space?, size?, unlit?, tex? }`, `remove` `{ id }`, `clear`.
  - `ground` `{ name, n, size, heights, tex? }`: an n by n grid of heights in metres (Float32Array, row by row from the
    north-west corner) over `size` metres, with a picture over it if given.
  - `sky` `{ rgb }` (none: back to the usual), `hud` `{ text }` (empty: back to the usual), `claim` `{ buttons }`
    (the hook takes those buttons from the view: a b x y lb menu du dd dl dr, and `sticks`; `[]` gives them back).
  - `rumble` `{ strength, secs }` (the controller's motors), `tap` `{ style: light | medium | heavy }` (the phone),
    `say` `{ text }` (spoken; callouts only, never sound effects: CORRECTIONS.md C10), `post` `{ data }` (to the page's
    `onNativeMessage`), `tell` `{ data }` (to the hooks' `message`), `count` `{ key }` (counted in the result).
- **Hooks.** `addNativeHook(text)`: a script the app runs in JavaScriptCore (no imports, no page, no network). It
  calls `nativeHook({ step(dt, s, emit) { ... }, message(data) { ... } })`. step runs every picture and returns (or
  emits) ops. `s` has `t`, `now` (the clock the presses use), `dt`, `mode` (table, stand, fly), `place`, `head` (the
  eyes' right, up and back, 9 numbers), `headPos`, `stand`, `table`, `ground` `{ size, low, high }`, `flight` (in
  flight), `pad` `{ lx, ly, rx, ry, lt, rt, down: [...], presses: [[name, time], ...] }` (each press since the last
  picture, with the controller's own time for it), `alt` (the barometer's height change since opening, metres),
  `kPa` and `fps`. A hook can also call `nativeGround(x, z)` for the ground's height at a spot (NaN off it), for
  the ring where you look, a drone's floor or a lander's height. The page adds one hook of its own that only counts its seconds, so each app 9 result shows the
  hooks ran.
- **The lenses.** The native view now fits each eye to the 2015 Cardboard's lenses with the page's own figures and sums
  (`src/view/lenses.js`): each eye drawn flat with the field the lens shows (90 by 90 degrees on a 6.1-inch iPhone),
  then put on the screen through the opposite of the lens's stretch, centred on each lens. It follows the start page's
  lens switch and size. Brian, 8 Dec: "can we fix the lenses in Swift".
- **The start page's tiles.** In app 9 the start page has "Draw with" tiles: Web page or Swift view (kept on the phone).
  With Swift view, Start opens the picked place in the Swift view (Where I am: three height tiles round the spot; the
  See-through tile: with the camera's picture), and the page sends each place's aerial photo for its ground
  (`src/native-photos.js`, op `placePic`). The place's own index is told to the page and the hooks as a `place` message.
- **Quakes, peak names and rings** (page 0.11.24, `src/native-geo.js`). For each place the page sends the peaks' name
  labels (pictures, hidden at first) and a `tell` with where the quakes and peaks are, as fractions of the ground. One
  hook places them with `nativeGround`: quake dots in every mode, names and the 1, 2, 5 and 10 km rings when standing.
- **The camera to the page.** `ARTracking.camera({ on, fps, width })` (on the page, `nativeCamera`): while ARKit
  runs, a `camera` event for each picture with an upright JPEG, ARKit's time, the camera's turn and place, and the
  lens. For the web See-through with ARKit on.

Built on GitHub's Mac; none of this has been tried on a phone.

## Updates

When the phone is online, the app opens the page from the site (tbirdpower3000.github.io/GEO-VR), so every change
to the site reaches the app by itself: close the app (swipe it away) and open it again. A change can take a few
minutes to reach the site after it is merged. The app drops the site's stored files whenever it is put away, so it
never mixes an old file with a new one.

When the phone is offline, or the site cannot be reached, the app opens the copy of the page built into it. That copy
carries three.js and the hand finder with it, so it starts with no signal at all; the three built-in places work, but
"Where I am" and detail on demand need a connection for the map tiles. The first line of the report says which ran,
for example "GEO-VR 0.5.0 (iPhone app 1, the page from the site)". The 1 is the number of the app's native part.

The app needs putting on the phone again (Sideloadly, below) only:
- every 7 days, because of the free Apple ID, and
- when the app's own native part changes (the Swift code, the permission prompts, the app's settings). Such a change
  raises the native part's number. If the site's page needs a newer native part than the app on the phone has, the
  app opens its own built-in copy instead, which always matches it, and says at the top of the start screen to put the
  newest app on.

## Getting it onto the iPhone from a Windows PC (no Mac, no paid Apple account)

A free Apple ID can sign an app for your own phone. The catch: the app stops opening after **7 days**, and has to be
put on again (about a minute, steps 5 to 7). A free Apple ID can have at most 3 such apps at a time.

One-time setup:

1. On the PC, install **iTunes** and **iCloud** from Apple's website (apple.com/itunes and the iCloud for Windows
   download), not the Microsoft Store versions, which Sideloadly cannot use. Then install **Sideloadly** from
   sideloadly.io.
2. Plug the iPhone into the PC with a cable. On the phone, tap **Trust** and enter the passcode.
3. On the phone: Settings, Privacy & Security, **Developer Mode**, switch it on. The phone restarts; confirm
   "Turn On" afterwards. (The switch shows up only after a computer has tried to install an app, so if it is
   missing, do step 6 once and come back.)

Each time (first install, and every 7 days):

4. Download **GEO-VR.ipa** from the repository's releases page, the "GEO-VR iPhone app" release:
   https://github.com/tbirdpower3000/GEO-VR/releases/tag/iphone-app
5. Open Sideloadly. Pick the iPhone in the iDevice box, and type your Apple ID email in the Apple account box.
6. Drag **GEO-VR.ipa** onto the IPA icon and press **Start**. Enter your Apple ID password (and the code Apple sends,
   the first time). Wait for "Done".
7. First time only: on the phone, Settings, General, **VPN & Device Management**, tap your Apple ID under Developer
   App, and tap **Trust**.

Then open GEO-VR from the home screen. It asks for Motion & Fitness, the camera and your location on the first
Start; allow all three.
Use it as the site: Start, phone in the viewer, Stop, Copy report.

AltStore (altstore.io) does the same job and can refresh the 7 days over Wi-Fi while the PC runs AltServer;
Sideloadly is the simpler start.

## How the app is built

When a GitHub Mac builds the app (from 0.11.6):

| When | Why | Goes on the iphone-app release |
|---|---|---|
| A pull request changes the native part (`ios/`, `capacitor.config.json`, `package*.json`, `copy-web.cjs`, the workflow) | Proves the Swift compiles before it is merged | No (the .ipa is under the run's Artifacts) |
| `main` after such a change is merged | The app to put on the phone | Yes |
| `main` every Monday, 10:00 UTC | Fresh built-in page for offline use, and a new .ipa for the 7-day Sideloadly refresh | Yes |
| By hand (Actions, iPhone app, Run workflow) | When wanted | Yes, if run on `main` |

A change to the page alone needs no new app: the installed app opens the site's page, so it gets the change the next
time it starts. Such a change is checked on Linux (`app-copy.yml`), not on a Mac. Each Mac build keeps Xcode's build
cache from the one before (irgaly/xcode-cache), so a small Swift change is not compiled from scratch.

`.github/workflows/ios-app.yml` does the build. It copies the page in,
packs three.js and the hand finder in beside it, builds the app with Xcode without signing it, and packs
`GEO-VR.ipa`. Each run keeps the file for 30 days under the
run's Artifacts; a run on `main` also replaces the file on the "iphone-app" release. Only `main`'s build goes on the
release, so it always matches the site.

With a Mac, the same can be done by hand:

```
cd app
npm ci
npm run sync        # copies the page into www/ and into the Xcode project
npx cap open ios    # opens Xcode: pick your Apple ID under Signing, then Run on the plugged-in phone
```

Capacitor 9 needs Node 24 or later.

## Later, with a paid Apple developer account ($99 a year)

The same workflow can sign the app and send it to TestFlight, which installs it on the phone without a PC and keeps it
for 90 days. That needs an App Store Connect key stored as the repository's secrets; it is not set up.
