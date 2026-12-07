# Send to a computer (version 0.7.7)

Optional. GEO-VR works the same with no computer and no network. When a computer is linked, the phone sends what its
sensors and the viewer see, as it happens, and the computer shows it live and can record it to a file. If the link
drops, the phone carries on alone and tries again.

Checked in a desktop browser only: the phone page and the computer's page in two tabs of one browser, with a made-up
head, hand and GPS (`node tests/quick.test.cjs`). It has not yet been tried between a real phone and a computer.

## How to use it

1. On the computer (Chrome or Edge on Windows), open https://tbirdpower3000.github.io/GEO-VR/pc.html. It shows a
   6-letter code and a QR code.
2. On the phone, either scan the QR code with the iPhone's camera (it opens GEO-VR in Safari and asks "Send this
   phone's position and sensors to the computer showing code ...?"; say yes only for your own computer's page), or
   open GEO-VR (Safari or the app), go to Settings, "Send to a computer", type the code and press Link. The QR code is
   the safer way: it also carries a long secret that a typed code does not.
3. The computer's page says "Linked" and shows a 4-letter match word; the phone's Settings shows the same word.
   If the two words differ, press "Make a new code" and link again. Press Start on the phone as usual. The computer shows where you are (in metres
   from the first GPS fix) and where you look, pictures a second, worst gaps, GPS, compass, barometer (in the app),
   hand and the link's round trip. At Stop the phone's report appears there too.
4. "Start recording" on the computer keeps everything in a `.jsonl` file in Downloads. "Open a recording" plays one
   back on the page.

Phone and computer should be on the same Wi-Fi. The report gets a "Computer link:" line when the link was used.

## Privacy

- The two sides find each other through a public message relay (ntfy.sh by default). Each side sends one short note
  (the network details needed to connect), locked (AES-GCM) with a key made slowly (PBKDF2, 200,000 rounds) from the
  code and, with the QR code, a long random secret. The relay sees when and how big the notes are, not what they say.
  With the QR code's secret it cannot work the key out; with a typed 6-letter code alone, someone running the relay
  could in principle guess the code with a lot of computing, which is why both screens show a match word: if the words
  agree, nobody is in the middle. To use a relay of your own, add `?relay=https://your-ntfy-server` to both
  addresses; a link that names another relay says so before anything is sent.
- A code that arrives in a link (`?link=`) never starts sending on its own: the phone asks first.
- After that the phone and the computer talk directly (WebRTC), also scrambled. No server sees or keeps the readings.
  Google's STUN server is asked for the network's public address, as video calls do; it sees no readings.
- The computer's page shows positions only as metres from the first fix. A recording holds the exact GPS positions,
  so keep recordings out of this repository and to yourself.

## The recording format (geo-vr-stream, v1)

JSON Lines: one JSON object a line. The first line describes the file:

```
{"k":"file","format":"geo-vr-stream","v":1,"made":"<ISO time>","by":"GEO-VR pc.html 0.7.7"}
```

Each next line is one reading, as the phone sent it: `t` is the phone's clock in milliseconds since 1970 (to 0.1 ms),
`k` says what it is. A reading's own time (a GPS fix's timestamp) is kept as `tSensor`.

| k | When | Fields |
|---|---|---|
| info | once, on linking | version, app (true in the iPhone app), screen [w, h, pixel ratio], agent (browser name, no device model) |
| run | Start and Stop | on (true/false); at Start site, mono; at Stop report (the report text, no position) |
| head | up to 30 a second | q: the head's turn as a quaternion [x, y, z, w], in the viewer's frame (straight ahead at Start, y up, looking down -z); with ARKit (the app) also p, the position in metres in the same frame, and track (ARKit's tracking state) |
| north | 2 a second | rad: where north lies in the viewer's frame (the turn about y the map is given); acc: compass accuracy in degrees (-1 when from ARKit, from: "ARKit") |
| heading | up to 5 a second | deg: compass heading, made true when a GPS fix is known (decl: the correction, or null); acc |
| geo | each GPS fix | lat, lon, acc (m), alt, altAcc (m), speed (m/s or null), tSensor |
| baro | 1 a second, in the app | rise (m since Start), kPa, sea (m above sea level, newer phones), seaAcc |
| stats | 1 a second | the viewer's figures for that second: pictures, late, worst (ms), drawMs, mode, picks, detail, gps, pickedBy and more (as src/draw-worker.js sends them) |
| hand | about 1 a second | the hand finder's counts: looks, found, ms, pinches |

Head readings are dropped, not queued, when the link is slow, so the viewer never waits for it. A replay tool should
read `t` as the clock and treat missing kinds as "not available" (the barometer is in the app only).

Messages from the computer to the phone are JSON objects with `type`: `ping`/`rtt` (round trip time), `note` (text
shown in the viewer's bottom bar), and `patch`, kept for phase 2 below (counted, not used yet). A patch follows the
data pipeline's grid (agreed with that work, 7 Dec 2026): `{type:"patch", t, lat0, lon0 (south-west corner), cell (m),
w, h (cells), base (m), h16 (base64 Int16: decimetres above base), n8 (base64 Uint8: readings behind each cell, 0 for
cloud data only), src ("fused" or "cloud")}`.

## Phase 2: the computer's graphics card helps (optional, not built yet)

The link already goes both ways, so the computer can do heavy work and send results back. The phone must never need
it: with no computer, or if it drops mid-walk, the phone keeps its own terrain and its own results.

1. **Better ground from the walk, in the browser (WebGPU on the computer, nothing to install).** pc.html fetches the
   same elevation tiles at finer zoom (and USGS 3DEP lidar where it exists) around the recorded path, and fits the
   GPS and barometer heights to it over the whole walk, not just the last few seconds. It sends back corrected height
   and north offsets, and finer patches as `patch` messages (a small height grid with its corner and spacing), which
   the phone's tile thread can drop in where it would have built its own.
2. **LiDAR and camera (after the ARKit work, PR 12, is in).** The phone sends its LiDAR mesh pieces and some camera
   pictures with their pose. The computer joins them into one denser mesh (a TSDF fusion in WebGPU compute) lined up
   with the elevation map, and sends back a lighter, cleaned mesh for the viewer.
3. **A native helper, later and optional.** Some jobs are far better on the RTX 3060 with CUDA than in a browser:
   COLMAP (camera positions and dense depth from many photos), gsplat or Nerfstudio (Gaussian splats: photo-real 3D
   from the camera pictures), Open3D (fast mesh fusion and cleaning). A small Windows program (Python) could read the
   same `.jsonl` recordings and photos, run these, and hand the results to pc.html to send to the phone. It would be a
   download and an install, so it waits until the browser version shows what is worth it.
