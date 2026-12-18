# The Pi microscope: set-up, step by step

GEO-VR can show a microscope's live picture in the headset, and the game controller can drive it: focus, moving the
slide, the light, zoom and snapshots. It was made for Brian's build (15 Dec 2026): a handheld "DM2" digital microscope
on a Raspberry Pi, with a motor on the focus and a motor moving the slide in Y. Any USB microscope camera or Raspberry Pi
camera works the same way.

**What has been checked so far:** on a computer, with the helper's made-up microscope (`--fake`), its simulator
(`--sim`) and a made-up controller (`tests/quick/39-microscope.cjs`, `pi/test_geo_pi.py`). On 16 Dec 2026, on Brian's
own Pi 4: the DM2's live picture, the Y stage motor and the focus servo, driven from the drive page on his PC over
Tailscale. Nothing has been tried on a phone or in the headset yet.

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
  where it was when the helper started, or from where you last pressed **Zero** on the Microscope page: that sets the
  step count to 0 where the motors are, without moving them, and the limit then counts from there).

## What you need

- A Raspberry Pi 4 or 5 (a Pi 3 works, more slowly), a microSD card of 16 GB or more, and the Pi's power supply.
- The DM2 and its USB cable.
- For the focus: Brian's **SG90 micro servo** (9 g, 3 wires), turning the DM2's focus wheel through a small gear or
  lever. It turns about 180 degrees to the angle it is told and needs no driver board. Power it from a separate 5 V
  supply (not the Pi's 5 V pin).
- For the Y rail: Brian's **StepperOnline 17HS19-2004S1**, a NEMA 17 (42 x 42 x 48 mm, 1.8 degrees a step, 2.0 A a coil, 4
  wires, 59 N·cm). Each needs a **step/dir driver board**: a **TMC2209** (or TMC2208) is quietest, which means less
  shake at high magnification; a DRV8825 or A4988 also works. The little ULN2003 boards cannot drive these motors.
- A **12 V supply** for the driver boards (2 A or more for two motors), and a 100 µF capacitor across each board's
  motor-power pins (most driver kits include one). The Pi only sends the step and direction signals; never power the
  motors from the Pi.
- Jumper wires. (Small 28BYJ-48 motors on ULN2003 boards, run from a separate 5 V supply, also work with the helper,
  but they are not what this build uses.)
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
sudo apt install -y python3-opencv python3-gpiozero ffmpeg qrencode
curl -O https://raw.githubusercontent.com/tbirdpower3000/GEO-VR/main/pi/geo_pi.py
```

## 4. Check the DM2 is seen as a camera

Plug the DM2 into the Pi's USB. If the DM2 asks on its screen, choose **PC camera** (some call it "PC Cam" or "USB
camera"). Then:

```
ls /dev/video*
```

You should see several. On a Pi most of them (`video10` and up) are the Pi's own picture parts, and `video0` and
`video1` are often its ribbon-camera socket. To see which one is the DM2:

```
sudo apt install -y v4l-utils
v4l2-ctl --list-devices
```

The DM2 is listed as **GENERAL - UVC** (on Brian's Pi 4 it was `/dev/video2`, with a `video3` beside it that carries no
picture). The helper finds USB cameras like this by itself on a Pi, so you don't need the number. If more than one USB
camera is plugged in and you want only the DM2, put `"usb_name": "GENERAL"` in the settings' `camera` part, or the
number itself: `"usb_index": [2]`. If nothing shows, the DM2 is in its "storage" mode: unplug it and choose PC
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

It should list the USB cameras it found (`/dev/video2 (GENERAL - UVC ...)`) and say `1 camera(s)`. If a Raspberry Pi camera is on the ribbon too (Brian has a Camera Module 3), it says `2 camera(s)`: the DM2 is
camera 0 (shown first) and the ribbon camera is camera 1 (D-pad left/right switches). Some USB microscopes (the DM2 is one) refuse OpenCV's
first question; the helper then reads them through `ffmpeg` instead and says so. The motors stay off until step 7.

## Try a new feature with the simulator (no Pi needed)

The simulator runs the helper on any computer with Python 3, with no Pi, camera or motors:

```
python3 geo_pi.py --sim
```

(On Windows, in Command Prompt, from the folder with `geo_pi.py` in it: `python geo_pi.py --sim`. To get the newest
copy first: `curl -O https://raw.githubusercontent.com/tbirdpower3000/GEO-VR/main/pi/geo_pi.py`.)

It prints a drive-page link with the key in it; open it in Chrome on the same computer. What it does:

- It runs the helper's **own** motor and light code, unchanged. Only the GPIO pins underneath are simulated. The
  simulated rig counts the step pulses, coil patterns and servo angles that reach those pins, so a fault in the motor
  code shows up as it would on the Pi.
- **Camera 0** is a simulated DM2 looking at a made-up stained slide. The slide slides as the Y stage moves (10 steps
  are 1 pixel; the ruler on the left changes colour every 100 pixels), goes soft and sharp with the focus (sharpest a
  quarter of the way to the focus limit, 1,000 steps for the 28BYJ-48, or 15 degrees off a servo's middle, so it takes
  a little finding), dims with the light and enlarges with zoom.
- **Camera 1** is a side view of the rig: the stage sliding on its rail between its ends, the microscope going up and
  down with the focus.
- **Speeds, limits and the 0.5 s stop** are the real ones from the settings. The rig has hard ends a little past each
  limit. If a setting ever lets a motor reach one, the status line says `SKIPPED`, as a real motor would skip.
- **The pin map** (`/pins`, or `python3 geo_pi.py --sim --pins`) reads the simulated pins the same way it reads the
  Pi's.
- It uses Brian's wiring (17 Dec 2026: Y on an A4988, STEP 19, DIR 26; focus a 28BYJ-48 on its ULN2003 board, IN1 to
  IN4 on GPIO 5, 6, 16, 20; light on 13) for any part that the settings file leaves out. The Zero button and moves of
  both motors at once work in it as on the Pi, so a run of moves can be tried here first. To try other settings, give it another file: `python3 geo_pi.py --sim --config my-test.json`.
- It never updates itself and never touches real pins. The status line starts with the usual figures and adds
  `SIMULATOR: focus NN% sharp`.

`python3 pi/test_geo_pi.py` runs the same simulator in GitHub's checks.

## What the helper's window tells you

At the start it prints one line for each camera: its number, name, where it is plugged in, picture size, how it is read,
and OK, or FAILED with the reason in plain words and what to do:

```
Cameras:
  Camera 0  GENERAL - UVC                /dev/video2  1280x720  via V4L2        OK
  Camera -  imx708 (Pi camera)           ribbon                 via libcamera   FAILED: out of camera memory: another copy of the helper is probably running (pkill -f geo_pi.py), or reboot
```

Then a status line every 5 seconds:

```
16:59:40  cam0 29 fps  cam1 20 fps  phone: watching (12 pictures/s)  CPU 34%  52°C  power OK  Y 1200 steps  focus 9°  light 60%  helper up to date (checked 16:58)
```

- **cam0 29 fps**: pictures a second each camera is giving. "NO PICTURE" means a camera stopped.
- **phone**: whether GEO-VR is connected, and how many pictures a second go to it.
- **CPU, °C**: how busy and how hot the Pi is (HOT from 80 °C).
- **power**: the Pi's own low-power warning. "LOW NOW" or "dipped earlier" means the power supply is too weak; that is a
  common cause of a USB camera giving "Input/output error". Use the official 5.1 V 3 A supply.
- **Y, focus, light**: where the motors are (steps, or degrees for the servo) and the light level.
- **helper**: whether it is up to date with GitHub.

The camera libraries' own notes (INFO and WARN lines) are hidden; `--verbose` shows them and every step. `--status 0`
turns the status line off, `--status 2` makes it every 2 seconds. The same figures are at `/health` (key needed).

Once Tailscale is on, the helper also prints a link for the phone and one for a computer's drive page, each with the
address and key built in (after the #, so they never reach a web server), and draws the phone link as a QR code (needs
`qrencode`): point the iPhone camera at it and GEO-VR is set up, with no key to type.

If a copy of the helper is already running, a second one stops at once and says so, before it can take a camera from
the first. To start fresh: `pkill -f geo_pi.py`, then start it again.

## It keeps itself up to date

Every 5 minutes the helper checks GitHub for a newer `pi/geo_pi.py` (on `main`, or the branch given with
`--branch NAME`). A newer one that compiles replaces the file (the old one is kept as `geo_pi.py.old`), and the helper
restarts itself once no motor is moving. `--no-update` turns this off, as does `"update": {"every_s": 0}` in the settings.
Whatever lands on that branch runs on the Pi, so keep it to your own repository.

## Which pins are in use, high or low

On the Pi, `python3 geo_pi.py --pins` prints all 40 header pins: power and ground pins, and for each GPIO its mode
(input, output, alt), its pull, whether it reads high (about 3.3 V) or low (0 V), and which microscope setting uses it.
It reads them with `pinctrl` (Raspberry Pi OS Bookworm; `raspi-gpio` on older systems). The Microscope page (Drive it
here) shows the same as a map of the header under **Pins on the Pi**, read every 2 seconds while it is open.

The Pi's pins are digital, so they only read high or low. To measure real voltages (a battery, a motor supply, a
sensor), add an ADC chip such as an **ADS1115** (4 inputs, on the I2C pins 3 and 5); the helper does not read one yet.

## A status screen on the rig (16×2 LCD)

A 16×2 character screen with an I2C board on its back (Brian's has a blue knob on that board) shows, about once a
second:

```
Y  1234 F 14.3°
cam ok 55C ph on
```

Top line: where the Y stage is (steps) and the focus (degrees for the servo). Bottom line: pictures coming (`cam ok`,
or `NO PIC`), the Pi's temperature, and whether a phone or computer is watching (`ph on`).

1. Wire the board's 4 pins: GND to GND (pin 9), VCC to 5V (pin 4), SDA to GPIO 2 (pin 3), SCL to GPIO 3 (pin 5).
2. Switch the Pi's I2C on: `sudo raspi-config nonint do_i2c 0`
3. Find its address: `sudo apt install -y i2c-tools && i2cdetect -y 1`. A number shows in the grid, usually `27` or `3f`.
4. Tell the helper (with your number after the `0x`):

```
python3 -c "import json,os;p=os.path.expanduser('~/.geo-pi/config.json');c=json.load(open(p));c['lcd']={'address':'0x27'};json.dump(c,open(p,'w'),indent=2);print('screen on')"
```

Start the helper again. Its start-up lines say `Status screen: on (0x27)`, or why not in plain words. If the screen
lights up but shows no letters, turn the blue knob slowly (the contrast). No extra library is needed. The simulator
(`--sim`) has the screen too: its two lines are in `/health`.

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

The focus servo (SG90): brown to GND (of the 5 V supply, joined to a Pi GND), red to the 5 V supply's +, orange
(signal) to **GPIO 18**. When the focus is not moving, the helper lets go of the signal so the servo stops buzzing (it
holds by its gears); if the picture still shakes while it moves, see "Servo jitter" below.

The Y motor (a NEMA 17, 17HS19-2004S1) on a TMC2209 or DRV8825 board (the focus row is for a second NEMA 17, if you
ever use one instead of the servo):

| Board | STEP | DIR | EN | Motor power | Logic power (VDD/VIO) and GND |
|---|---|---|---|---|---|
| Focus | GPIO 23 | GPIO 24 | GPIO 25 | the 12 V supply (VM, GND) | the Pi's 3.3 V pin and a GND pin |
| Y stage | GPIO 17 | GPIO 27 | GPIO 22 | the 12 V supply (VM, GND) | the Pi's 3.3 V pin and a GND pin |

- The motor's 4 wires go to the board's 2B 2A 1A 1B (or B2 B1 A1 A2) pins, one coil to each pair. For this motor one
  coil is black and green and the other red and blue (check the label on your cable). If a motor only buzzes, swap
  the two wires of one coil.
- **Turn the current down before the first run.** Each board has a small screw (a potentiometer) that sets the motor
  current; about 0.6 to 1 A is plenty for focus and a light stage, and keeps the motor and board cool and quiet. How
  to set it differs by board: look up "TMC2209 Vref" (or "DRV8825 Vref") for yours.
- **Microsteps:** on an A4988 or DRV8825, the MS1, MS2 and MS3 pins left loose mean full steps (200 a turn: jerky,
  more shake). Join all three to the Pi's 3.3 V for 1/16 steps (A4988: 3,200 a turn, smoother); the settings below
  assume that. (On a DRV8825, M0, M1 and M2 all high is 1/32.) A TMC2209 left as it comes does 1/8 (1,600 a turn).
- **A4988 and DRV8825 boards:** join RESET to SLEEP (the two pins next to each other), or the motor will not move.
- Never plug or unplug a motor while the 12 V is on: it can burn out the driver board.

Join the 12 V supply's `-` to one of the Pi's GND pins, so they share a ground.

Then make the settings file:

```
mkdir -p ~/.geo-pi
nano ~/.geo-pi/config.json
```

and put in:

```json
{
  "name": "DM2 microscope",
  "focus": { "driver": "servo", "pin": 18, "max_rate": 300, "limit": 600 },
  "y":     { "driver": "stepdir", "step": 17, "dir": 27, "enable": 22, "max_rate": 1600, "limit": 16000 }
}
```

Save with Ctrl+O, Enter, Ctrl+X. Then:

- For the servo a step is a tenth of a degree: `max_rate` 300 is 30 degrees a second, and `limit` 600 lets it turn 60
  degrees either way from the middle (900, the most, is its full 90). The servo goes to its middle when the helper
  starts, so fit the gear or lever with the servo at its middle and the DM2's focus wheel in the middle of its range.
- For the stepper, `max_rate` is the top speed in steps a second (1600 is half a turn a second at 1/16 microstepping),
  and `limit` is how far it may go either way from where it was when the helper started: start the rail block near
  the middle of the rail, and raise the limit once you know how far is safe.
- A second NEMA 17 for the focus instead of the servo: `"focus": { "driver": "stepdir", "step": 23, "dir": 24,
  "enable": 25, "max_rate": 800, "limit": 800 }` (800 is a quarter turn: start small, so the lens cannot hit the slide).
- With `enable` set, the helper switches the board on as it starts, so the motor holds its place (and stays slightly
  warm). Leave `enable` out, and tie the board's EN pin to GND, if you prefer.
- If a motor goes the wrong way, swap the two wires of one coil (with the 12 V off).
- Small 28BYJ-48 motors on ULN2003 boards instead: `{ "driver": "uln2003", "pins": [5, 6, 13, 19], "max_rate": 300,
  "limit": 1000 }` (about 4,096 steps a turn).
- A light on a PWM pin: add `"light": { "pin": 13, "start": 0.6 }`.
- **Servo jitter:** a servo's signal from an ordinary Pi pin can wobble slightly. If the picture shakes while focusing,
  run `sudo apt install python3-pigpio pigpio` and `sudo systemctl enable --now pigpiod` (Raspberry Pi 4 and older),
  then start the helper with `GPIOZERO_PIN_FACTORY=pigpio python3 geo_pi.py`, which times the signal in hardware.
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
