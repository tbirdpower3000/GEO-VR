# The Pi microscope: set-up, step by step

GEO-VR can show a microscope's live picture in the headset, and the game controller can drive it: focus, moving the
slide, the light, zoom and snapshots. It was made for Brian's build (15 Dec 2026): a handheld "DM2" digital microscope
on a Raspberry Pi, with a motor on the focus and a motor moving the slide in Y. Any USB microscope camera or Raspberry Pi
camera works the same way.

**What has been checked so far:** only on a computer, with the helper's made-up microscope (`--fake`) and a made-up
controller (`tests/quick/39-microscope.cjs`, `pi/test_geo_pi.py`). Nothing has been tried yet on a real Pi, with the
DM2, with motors, over Tailscale or on a phone.

## How it fits together

```
 DM2 (USB) ──> Raspberry Pi: geo_pi.py ──> Tailscale (private, https) ──> phone: GEO-VR, Tools, Look, Microscope
 focus motor, Y motor, light <── the Pi's pins <── the controller's sticks and buttons
```

- The helper (`pi/geo_pi.py`) runs on the Pi. It listens on the Pi itself only, never on the internet.
- **Tailscale** joins your Pi and your phone in a private network of your own. Its `tailscale serve` gives the Pi a
  private https address (like `https://microscope.your-tailnet.ts.net`) that only your own devices can open. No router
  port is opened. (GEO-VR's page is https, so it can only talk to an https address.)
- Every request needs a **key** that the Pi makes the first time it runs. The phone keeps it. Without it, the Pi
  answers nothing.
- The motors move only while the controller keeps sending. **0.5 s after the last command, every motor stops**, so a
  dropped link or a closed app stops the stage. Each motor also keeps within a limit you set (counted in steps from
  where it was when the helper started).

## What you need

- A Raspberry Pi 4 or 5 (a Pi 3 works, more slowly), a microSD card of 16 GB or more, and the Pi's power supply.
- The DM2 and its USB cable.
- Two stepper motors with their driver boards. The simplest: **28BYJ-48 motors with ULN2003 boards** (sold together,
  cheap, 5 V). For more force, NEMA 17 motors with A4988, DRV8825 or TMC2208 drivers (12 V supply) also work.
- A separate 5 V supply for the motors (do not run motors from the Pi's own 5 V pin), and jumper wires.
- Optional: an LED light wired through a transistor or LED driver, if you want the controller to dim it.
- On Windows: nothing to install beyond Raspberry Pi Imager. Windows already has `ssh` in PowerShell.

## The stand

The DM2 sits in the square hole at the tip of the arm on Brian's printed stand (VR Portal's "Microscope, assembled
(approx.)": the forked foot, two columns, the bridge and crown, and the rail block riding the linear rail with the arm
on it). It focuses by its distance to the object, so the **focus motor moves the rail block, and with it the whole
microscope, up and down**. Keep the USB cable slack enough for the full focus travel.

A 3D model of the stand with the DM2 in it, at true size, is in `assets/models/dm2-rig.glb` (made by
`scripts/blender/dm2-rig.py` from VR Portal's own print files; the DM2's sizes are at the top of that script, from
photos: change them once measured and run it again).

## 1. Put Raspberry Pi OS on the card (on Windows)

1. Download **Raspberry Pi Imager** from raspberrypi.com/software and open it.
2. Choose your Pi model, then **Raspberry Pi OS (64-bit)**, then the microSD card.
3. When it asks about OS customisation, choose **Edit settings** and set:
   - hostname: `microscope`
   - a user name and password (write them down)
   - your Wi-Fi name and password, and your country
   - on the Services tab: **Enable SSH** (with password)
4. Write the card, put it in the Pi and power it on. Give it two minutes the first time.

## 2. Connect to the Pi from Windows

Open **PowerShell** and type (with your user name):

```
ssh yourname@microscope.local
```

Answer `yes` the first time and type your password. Everything below is typed in this window.

## 3. Install what the helper needs

```
sudo apt update
sudo apt install -y python3-opencv python3-gpiozero
curl -O https://raw.githubusercontent.com/tbirdpower3000/GEO-VR/main/pi/geo_pi.py
```

(Until this change is merged into GEO-VR's main branch, use its branch's address instead of `main` in that line.)

## 4. Check the DM2 is seen as a camera

Plug the DM2 into the Pi's USB. If the DM2 asks on its screen, choose **PC camera** (some call it "PC Cam" or "USB
camera"). Then:

```
ls /dev/video*
```

You should see `/dev/video0` (maybe more). If nothing shows, the DM2 is in its "storage" mode: unplug it and choose PC
camera when you plug it in again. Not every handheld microscope offers PC camera mode: if yours does not, the Pi cannot
see its picture over USB.

A quick test from Windows first can save time: plug the DM2 into the PC, choose PC camera, and open the Windows
**Camera** app. If its picture shows there, the Pi should see it too.
It shows up there as **GENERAL - UVC**. On a PC with its own webcam the DM2 may be camera 1, not 0: the helper
opens cameras 0 and 1 unless the settings file says which (`"camera": {"usb": true, "usb_index": [1]}`), and it says
why if one does not open. If the picture is black, the DM2's lights are off or nothing is under the lens.

## 5. Try it with the made-up microscope, then the real one

```
python3 geo_pi.py --fake
```

It prints a line with the **key**. Press Ctrl+C to stop it. Then run it with the DM2:

```
python3 geo_pi.py
```

It should say `1 camera(s)`. The motors stay off until step 7.

## 6. Tailscale: reach the Pi privately from the phone

1. Make a free account at tailscale.com (sign in with Google, Microsoft or Apple).
2. On the Pi:
   ```
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up
   ```
   It prints a link: open it on any computer and sign in to add the Pi.
3. In the Tailscale admin page (login.tailscale.com), open **DNS** and turn on **MagicDNS** and **HTTPS
   Certificates** (both are free).
4. On the Pi, once:
   ```
   sudo tailscale serve --bg 8765
   ```
   It prints the Pi's https address, like `https://microscope.your-tailnet.ts.net`. It keeps working after a restart.
5. On the iPhone: install the **Tailscale** app from the App Store, sign in with the same account and switch it on.

## 7. Wire and switch on the motors (focus and Y)

Turn the Pi off before wiring. The pin numbers below are the Pi's **GPIO numbers** (not the pin positions): look up
"Raspberry Pi GPIO pinout" for where each one is.

With two 28BYJ-48 motors on ULN2003 boards:

| Board | IN1 | IN2 | IN3 | IN4 | + and - |
|---|---|---|---|---|---|
| Focus | GPIO 5 | GPIO 6 | GPIO 13 | GPIO 19 | the separate 5 V supply |
| Y stage | GPIO 12 | GPIO 16 | GPIO 20 | GPIO 21 | the separate 5 V supply |

Join the motor supply's `-` to one of the Pi's GND pins, so they share a ground.

Then make the settings file:

```
mkdir -p ~/.geo-pi
nano ~/.geo-pi/config.json
```

and put in:

```json
{
  "name": "DM2 microscope",
  "focus": { "driver": "uln2003", "pins": [5, 6, 13, 19], "max_rate": 300, "limit": 1000 },
  "y":     { "driver": "uln2003", "pins": [12, 16, 20, 21], "max_rate": 600, "limit": 8000 }
}
```

Save with Ctrl+O, Enter, Ctrl+X. Then:

- `max_rate` is the top speed in steps a second (a 28BYJ-48 takes about 4,096 of these steps for one turn).
- `limit` is how far each motor may go either way from where it was when the helper started. **Start the focus limit
  small** (1000 is about a quarter turn) so the lens cannot be driven into the slide. Before each start, set the focus
  by hand to the middle of its travel; raise the limit once you know how far is safe.
- With step/dir drivers (A4988, DRV8825, TMC2208), use `{ "driver": "stepdir", "step": 17, "dir": 27, "enable": 22,
  "max_rate": 800, "limit": 20000 }` (your own pin numbers; `enable` can be left out).
- A light on a PWM pin: add `"light": { "pin": 18, "start": 0.6 }`.
- An X motor, if you add one later: `"x": { ... }`, the same shape as `y`.

Run `python3 geo_pi.py` again. It should say `focus on, stage on`.

## 8. Start it when the Pi starts

```
curl -O https://raw.githubusercontent.com/tbirdpower3000/GEO-VR/main/pi/geo-pi.service
nano geo-pi.service
```

Change the two places that say `pi` to your user name, save, then:

```
sudo cp geo-pi.service /etc/systemd/system/
sudo systemctl enable --now geo-pi
```

`systemctl status geo-pi` shows that it runs. `cat ~/.geo-pi/key` shows the key again.

## 9. Link GEO-VR to it

On the phone, in GEO-VR: **Settings, Microscope**. Type the Pi's https address (step 6) and the key, then **Save and
test**. It should say `Reached: DM2 microscope, 1 camera, focus, Y`. (When Tailscale is on, the helper also prints a
link that fills these in when opened in Safari.)

## 10. Use it in the headset

**LB, Look, Microscope.** The live picture shows on a screen in front of you.

| Control | What it does |
|---|---|
| Left stick, up and down | Moves the slide in Y |
| Right stick, up and down | Focus (fine) |
| Right stick press | Fine or coarse moves |
| Triggers | Zoom in and out |
| A | A snapshot, saved on the Pi in `~/.geo-pi/snaps` |
| D-pad up and down | Light brighter or dimmer (if a light is set up) |
| X | Light on or off |
| D-pad left and right | The other camera (if there are two) |
| B | Close; every motor stops |

The run report (Stop, then Copy report) has a Microscope line: pictures shown, their size, how long each took to
fetch, commands sent, snapshots.

## Keeping it safe

- Do not add `--lan` except for a first look on your home network; it opens a plain http page to everyone on it.
- Do not use `tailscale funnel` for this: funnel puts it on the public internet.
- Keep the key private. If it leaks, delete `~/.geo-pi/key`, restart the helper and type the new key into GEO-VR.
- Only GEO-VR's own site may use the helper from a browser (`allow_origins` in the settings file).
