# GEO-VR as an iPhone app

This folder wraps the GEO-VR web page in a small iPhone app with [Capacitor](https://capacitorjs.com). The page is the
same one the site serves, copied in unchanged; the app adds one thing Safari cannot do, reading the phone's barometer.

Status: the app is built by GitHub on a Mac in the cloud. It has not yet been installed on a phone.

## What the app adds

- **The barometer.** Apple's altimeter gives the change in height since Start (to about 10 cm), the air pressure, and
  on newer iPhones a height above sea level. The page asks for a reading once a second and puts it in the report
  (a "Barometer (app)" line). On the web site there is no such line. The native part is
  `ios/App/App/CapacitorView.swift`; the page's side is `../src/barometer.js`.
- **No status bar or home bar**, and the screen stays awake while the app is open (the phone is in a viewer).
- The permission prompts for the camera (the hand finder), location (placing the terrain where you stand) and Motion &
  Fitness (head turning and the barometer) carry
  their own words, set in `ios/App/App/Info.plist`.

Everything else (the head tracking, the lens fitting, the hand finder, three.js) is the web page itself. It still
loads three.js and the hand finder's model from the internet, so the app needs a connection, as the site does.

## Updates

When the phone is online, the app opens the page from the site (tbirdpower3000.github.io/GEO-VR), so every change
to the site reaches the app by itself: close the app (swipe it away) and open it again. The site can take up to about
10 minutes to show a change after it is merged. When the phone is offline, the app opens the copy of the page built
into it instead. The first line of the report says which one ran: "the page from the site" or "its built-in copy".

The app needs putting on the phone again (Sideloadly, below) only:
- every 7 days, because of the free Apple ID, and
- when the app's own native part changes (the barometer code, the permission prompts, the app's settings). The
  merge that makes such a change will say so.

## WebGPU in the app

The app shows the page in Apple's web view (WKWebView), not in Safari. Apple ships WebGPU in Safari 26 on iOS 26, and
Apple's engineers have said on their developer forums that WKWebView gets WebGPU when it is on by default, which it is
from iOS 26. On an older iOS, or if WebGPU fails, the page already falls back to WebGL 2 by itself. The report's
"Drawn with" line says which one the phone used.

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

`.github/workflows/ios-app.yml` runs on a GitHub Mac whenever the page or this folder changes. It copies the page in,
builds the app with Xcode without signing it, and packs `GEO-VR.ipa`. Each run keeps the file for 30 days under the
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
