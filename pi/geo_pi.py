#!/usr/bin/env python3
"""GEO-VR microscope helper for a Raspberry Pi.

Brian, 15 Dec 2026: "can we add a way you can remote into a raspberry pi and view its cameras and maybe even remote
control it" ... "it's for my microscope build actually".

This runs on the Pi. It hands the camera's live picture to GEO-VR (Tools, Look, Microscope) and takes the controller's
commands back: focus, moving the slide (X and Y stage), the light, zoom, and snapshots saved on the Pi. Setup, step by
step: docs/PI-MICROSCOPE.md.

Safety, by design:
- It listens on 127.0.0.1 only (this Pi itself). Other machines reach it through Tailscale's `tailscale serve`, which
  gives it a private https address inside your own tailnet; nothing is opened to the internet and no router port is
  forwarded. (--lan listens on the home network too, for a first try with a plain browser; GEO-VR's page cannot use
  that address, as a https page may not fetch from plain http.)
- Every request needs the key (made at the first start, kept in ~/.geo-pi/key, readable by you only). A wrong key waits
  a second before the answer, so it cannot be guessed quickly.
- Only the pages named in "allow_origins" (GEO-VR's own site) may use it from a browser.
- It runs a fixed list of commands. It never runs a shell command or anything sent to it.
- Motors move only while commands keep coming: 0.5 s after the last one, they stop (a dropped link stops the stage).
  Each axis keeps within its own limits (the settings file), counted from where it was at the start.
- A part does nothing unless the settings file switches it on (all off by default, except the camera).

Needs: Python 3.9 or newer (Raspberry Pi OS has it). For the camera: picamera2 (installed with Raspberry Pi OS); a USB
camera needs OpenCV (python3-opencv). Motors and light: gpiozero (installed with Raspberry Pi OS).
--fake runs a made-up microscope with no camera or motors at all (a test picture that moves as you focus and move the
stage), so it can be tried on any computer. --sim is the simulator: the helper's own motor code on simulated pins, a
simulated rig and a simulated DM2 looking at a made-up slide (docs/PI-MICROSCOPE.md, "Try a new feature with the simulator").
"""
import argparse
import hmac
import io
import json
import os
import re
import secrets
import struct
import subprocess
import sys
import threading
import time
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

VERSION = '1.0'
DEADMAN_S = 0.5  # motors stop this long after the last command
HOME = os.path.join(os.path.expanduser('~'), '.geo-pi')
DEFAULTS = {
    'name': 'Microscope',
    'port': 8765,
    'allow_origins': ['https://tbirdpower3000.github.io'],
    # Brian's build (15 Dec 2026) is a handheld "DM2" digital microscope with its own screen: it should show up on the Pi as a
    # USB camera ("PC camera" mode), so "usb" is on by default; a Raspberry Pi camera on the ribbon is used too if fitted.
    'camera': {'size': [1280, 720], 'fps': 20, 'usb': True},
    # stepper motors: "driver" is "stepdir" (a NEMA 17 such as Brian's 17HS19-2004S1 on an A4988, DRV8825 or TMC2208/2209
    # board: step, dir and optional enable pins) or "uln2003" (a small 28BYJ-48 on its little board: 4 pins). Speeds in
    # steps a second (a NEMA 17 is 200 full steps a turn: 3,200 at the boards' usual 1/16 microstepping).
    # or "servo" (a hobby servo such as an SG90: one signal pin; steps are tenths of a degree, the limit at most 900).
    'focus': None,  # e.g. {"driver": "servo", "pin": 18, "max_rate": 300, "limit": 900}, or a "stepdir" motor
    'y': None,      # e.g. {"driver": "stepdir", "step": 17, "dir": 27, "enable": 22, "max_rate": 800, "limit": 20000}
    'x': None,      # (Brian's build has no X motor; the same shape as y, if one is added)
    'light': None,  # e.g. {"pin": 18, "start": 0.6}  (an LED through a transistor or LED driver, dimmed by PWM)
    'lcd': None,    # a 16x2 status screen with an I2C board: {"address": "0x27"} (i2cdetect -y 1 shows it; often 0x27 or 0x3f)
    'snap_dir': os.path.join(HOME, 'snaps'),
    # keep itself up to date from GitHub (Brian, 16 Dec 2026: "a loop ... that automatically checks my github"): every
    # every_s seconds it fetches pi/geo_pi.py from this branch; a newer one that compiles replaces this file, and the
    # helper restarts itself once no motor is moving. every_s 0 turns it off.
    'update': {'branch': 'main', 'every_s': 300},
    # a plain status line in the helper's window this often, in seconds (Brian, 16 Dec 2026: "better telemetry I can
    # actually read and would be relevant"); 0 turns it off
    'status_every_s': 5,
}


# ---------- settings and key ----------
def load_config(path):
    cfg = json.loads(json.dumps(DEFAULTS))
    if path and os.path.exists(path):
        with open(path) as f:
            mine = json.load(f)
        for k, v in mine.items():
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k].update(v)
            else:
                cfg[k] = v
    return cfg


def load_key(path, given=None):
    if given:
        return given
    if os.path.exists(path):
        with open(path) as f:
            k = f.read().strip()
        if len(k) >= 16:
            return k
    os.makedirs(os.path.dirname(path), exist_ok=True)
    k = secrets.token_urlsafe(24)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(k + '\n')
    return k


# ---------- pictures ----------
def png(w, h, rows):
    """A PNG from rows of RGB bytes (no libraries needed: the made-up microscope uses it)."""
    raw = b''.join(b'\x00' + bytes(r) for r in rows)
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 1)) + chunk(b'IEND', b''))


class Camera:
    """One camera: the newest picture, numbered, and a way to wait for the next one."""
    kind = 'image/jpeg'

    def __init__(self, name):
        self.name, self.seq, self.frame, self.w, self.h = name, 0, None, 0, 0
        self.cond = threading.Condition()
        self.zoom = 1.0
        self.t_last = 0.0  # when the newest picture came (time.monotonic())

    def put(self, data):
        with self.cond:
            self.frame, self.seq, self.t_last = data, self.seq + 1, time.monotonic()
            self.cond.notify_all()

    def after(self, seq, timeout=2.0):
        """The first picture newer than seq (waits up to timeout), as (seq, bytes); (seq, None) if none came."""
        end = time.monotonic() + timeout
        with self.cond:
            while self.seq <= seq or self.frame is None:
                left = end - time.monotonic()
                if left <= 0:
                    return self.seq, self.frame
                self.cond.wait(left)
            return self.seq, self.frame

    def set_zoom(self, z):
        self.zoom = max(1.0, min(8.0, float(z)))
        return self.zoom

    def snap(self, path):
        _, data = self.after(-1, 1.0)
        if data is None:
            raise RuntimeError('no picture yet')
        with open(path, 'wb') as f:
            f.write(data)
        return path

    def close(self):
        pass


class PiCamera(Camera):
    """A Raspberry Pi camera (CSI ribbon), through picamera2: its JPEG pictures, made on the Pi."""

    def __init__(self, index, info, size, fps):
        super().__init__(info.get('Model', 'camera %d' % index))
        from picamera2 import Picamera2
        self.cam = Picamera2(index)
        try:
            conf = self.cam.create_video_configuration(main={'size': tuple(size)}, controls={'FrameRate': fps})
            self.cam.configure(conf)
            self._start(size)
        except Exception:
            try:
                self.cam.close()  # let go of it, so nothing else is kept from the camera
            except Exception:
                pass
            raise

    def _start(self, size):
        from picamera2.encoders import JpegEncoder
        from picamera2.outputs import FileOutput
        self.w, self.h = size
        me = self

        class Out(io.BufferedIOBase):  # newer picamera2 takes only a real file-like object ("Must pass io.BufferedIOBase")
            def writable(self):
                return True

            def write(self, buf):
                me.put(bytes(buf))
                return len(buf)

            def flush(self):
                pass
        self.cam.start_recording(JpegEncoder(), FileOutput(Out()))
        try:
            self.full = self.cam.camera_controls['ScalerCrop'][1]  # (x, y, w, h): the widest crop the sensor gives
        except Exception:
            self.full = None

    def set_zoom(self, z):
        z = super().set_zoom(z)
        if self.full:  # a crop of the sensor's own pixels: sharper than enlarging the picture afterwards
            x, y, w, h = self.full
            cw, ch = int(w / z), int(h / z)
            self.cam.set_controls({'ScalerCrop': (x + (w - cw) // 2, y + (h - ch) // 2, cw, ch)})
        return z

    def close(self):
        try:
            self.cam.stop_recording()
        except Exception:
            pass


class UsbCamera(Camera):
    """A USB camera (a USB microscope camera or webcam), through OpenCV."""

    def __init__(self, index, size, fps):
        import cv2
        self.cv2 = cv2
        super().__init__('USB camera %d' % index)
        # on Windows (trying the helper on a PC) DirectShow opens a camera at once; the default there took about 27 s for two
        # ways to open it, best first: on Linux by number and by its /dev path through V4L2, then OpenCV's own choice
        if sys.platform == 'win32':
            tries = [(index, cv2.CAP_DSHOW), (index, cv2.CAP_ANY)]
        elif sys.platform.startswith('linux'):
            tries = [(index, cv2.CAP_V4L2), ('/dev/video%d' % index, cv2.CAP_V4L2), (index, cv2.CAP_ANY)]
        else:
            tries = [(index, cv2.CAP_ANY)]
        self.cap = None
        for what, api in tries:
            cap = cv2.VideoCapture(what, api)
            if cap.isOpened():
                self.cap = cap
                break
            cap.release()
        if self.cap is None:
            busy = ''
            if sys.platform.startswith('linux'):
                try:
                    busy = subprocess.run(['fuser', '/dev/video%d' % index], capture_output=True, text=True, timeout=3).stdout.strip()
                except (OSError, subprocess.SubprocessError):
                    pass
            raise RuntimeError('USB camera %d did not open%s' % (index, (' (in use by process %s: stop it, or unplug and replug the camera)' % busy) if busy else ''))
        self.cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*'MJPG'))  # most USB microscopes send JPEG themselves: faster
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, size[0])
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, size[1])
        self.gap, self.on = 1.0 / fps, True
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        cv2 = self.cv2
        while self.on:
            t = time.monotonic()
            ok, img = self.cap.read()
            if ok:
                if self.zoom > 1:
                    h, w = img.shape[:2]
                    cw, ch = int(w / self.zoom), int(h / self.zoom)
                    img = cv2.resize(img[(h - ch) // 2:(h + ch) // 2, (w - cw) // 2:(w + cw) // 2], (w, h))
                self.h, self.w = img.shape[:2]
                ok, buf = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 80])
                if ok:
                    self.put(buf.tobytes())
            time.sleep(max(0, self.gap - (time.monotonic() - t)))

    def close(self):
        self.on = False
        self.cap.release()


class FfmpegCamera(Camera):
    """A USB camera read through ffmpeg, for cameras OpenCV cannot open: Brian's DM2 on his Pi (16 Dec 2026) offers only
    MJPEG 1280x720 at 30 a second and answers OpenCV's format check with an error. ffmpeg asks for that mode outright
    and passes the camera's own JPEG pictures through untouched (no decoding, so little work for the Pi)."""

    def __init__(self, index, size, fps):
        import shutil
        super().__init__('USB camera %d' % index)
        if not shutil.which('ffmpeg'):
            raise RuntimeError('ffmpeg is not installed (sudo apt install -y ffmpeg)')
        self.w, self.h = size
        self.proc = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'v4l2', '-input_format', 'mjpeg',
                                      '-video_size', '%dx%d' % tuple(size), '-i', '/dev/video%d' % index,
                                      '-c:v', 'copy', '-f', 'mjpeg', 'pipe:1'], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.on = True
        threading.Thread(target=self.run, daemon=True).start()
        end = time.monotonic() + 5
        while self.frame is None and self.proc.poll() is None and time.monotonic() < end:
            time.sleep(0.05)
        if self.frame is None:
            err = b''
            if self.proc.poll() is not None:
                err = self.proc.stderr.read()[-300:]
            self.close()
            raise RuntimeError('no picture through ffmpeg either%s' % ((': ' + err.decode('utf-8', 'replace').strip()) if err else ''))

    def run(self):
        buf = b''
        while self.on:
            chunk = self.proc.stdout.read1(65536) if hasattr(self.proc.stdout, 'read1') else self.proc.stdout.read(65536)
            if not chunk:
                break
            buf += chunk
            while True:  # one picture runs from its start mark (FF D8 FF) to the next picture's
                a = buf.find(b'\xff\xd8\xff')
                b = buf.find(b'\xff\xd8\xff', a + 3) if a >= 0 else -1
                if b < 0:
                    if a > 0:
                        buf = buf[a:]
                    break
                self.put(self.zoomed(buf[a:b]))
                buf = buf[b:]
            if len(buf) > 8 << 20:
                buf = b''

    def zoomed(self, jpg):
        if self.zoom <= 1:
            return jpg
        try:
            import cv2
            import numpy as np
            img = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
            h, w = img.shape[:2]
            cw, ch = int(w / self.zoom), int(h / self.zoom)
            img = cv2.resize(img[(h - ch) // 2:(h + ch) // 2, (w - cw) // 2:(w + cw) // 2], (w, h))
            ok, out = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 80])
            return out.tobytes() if ok else jpg
        except Exception:
            return jpg

    def close(self):
        self.on = False
        try:
            self.proc.terminate()
            self.proc.wait(2)
        except Exception:
            pass


class V4l2Camera(Camera):
    """A USB camera read straight from Linux (V4L2), without asking it to change its picture mode: Brian's DM2 (16 Dec
    2026) answers every mode change (OpenCV's and ffmpeg's) with an input/output error, yet streams in the mode it is
    already in (MJPEG 1280x720, its only one). Its own JPEG pictures are passed through, as with ffmpeg."""
    BUF_SIZE = 88 if struct.calcsize('P') == 8 else 68  # struct v4l2_buffer

    @staticmethod
    def _iowr(nr, size, rw=3):
        return (rw << 30) | (size << 16) | (ord('V') << 8) | nr

    def __init__(self, index, size, fps):
        import fcntl
        import mmap
        super().__init__('USB camera %d' % index)
        self.fcntl, self.w, self.h = fcntl, size[0], size[1]
        self.fd = os.open('/dev/video%d' % index, os.O_RDWR | os.O_NONBLOCK)
        self.maps, self.on = [], False
        try:
            req = bytearray(struct.pack('IIII4B', 4, 1, 1, 0, 0, 0, 0, 0))  # 4 buffers, video capture, mmap
            fcntl.ioctl(self.fd, self._iowr(8, len(req)), req)               # VIDIOC_REQBUFS
            for i in range(struct.unpack_from('I', req, 0)[0]):
                b = self._buf(i)
                fcntl.ioctl(self.fd, self._iowr(9, self.BUF_SIZE), b)         # VIDIOC_QUERYBUF
                off = struct.unpack_from('I', b, 64 if self.BUF_SIZE == 88 else 52)[0]
                ln = struct.unpack_from('I', b, 72 if self.BUF_SIZE == 88 else 56)[0]
                self.maps.append(mmap.mmap(self.fd, ln, mmap.MAP_SHARED, mmap.PROT_READ, offset=off))
                fcntl.ioctl(self.fd, self._iowr(15, self.BUF_SIZE), b)        # VIDIOC_QBUF
            fcntl.ioctl(self.fd, self._iowr(18, 4, 1), struct.pack('i', 1))   # VIDIOC_STREAMON
        except Exception:
            self.close()
            raise
        self.on = True
        threading.Thread(target=self.run, daemon=True).start()
        end = time.monotonic() + 5
        while self.frame is None and time.monotonic() < end:
            time.sleep(0.05)
        if self.frame is None:
            self.close()
            raise RuntimeError('no picture straight from V4L2 either')

    def _buf(self, i):
        b = bytearray(self.BUF_SIZE)
        struct.pack_into('III', b, 0, i, 1, 0)                              # index, type: video capture
        struct.pack_into('I', b, 60 if self.BUF_SIZE == 88 else 48, 1)    # memory: mmap
        return b

    def run(self):
        import select
        while self.on:
            r, _, _ = select.select([self.fd], [], [], 1.0)
            if not r:
                continue
            b = self._buf(0)
            try:
                self.fcntl.ioctl(self.fd, self._iowr(17, self.BUF_SIZE), b)    # VIDIOC_DQBUF
            except OSError:
                continue
            i, used = struct.unpack_from('I', b, 0)[0], struct.unpack_from('I', b, 8)[0]
            data = self.maps[i][:used]
            try:
                self.fcntl.ioctl(self.fd, self._iowr(15, self.BUF_SIZE), b)    # VIDIOC_QBUF: give it back
            except OSError:
                pass
            if data[:2] == b'\xff\xd8':
                self.put(FfmpegCamera.zoomed(self, data))

    def close(self):
        self.on = False
        try:
            self.fcntl.ioctl(self.fd, self._iowr(19, 4, 1), struct.pack('i', 1))  # VIDIOC_STREAMOFF
        except Exception:
            pass
        for m in self.maps:
            try:
                m.close()
            except Exception:
                pass
        try:
            os.close(self.fd)
        except Exception:
            pass


class FakeCamera(Camera):
    """A made-up microscope camera: a grid of 'cells' that slides as the stage moves, blurs away from focus, brightens
    with the light and enlarges with zoom. For trying GEO-VR with no Pi (and for the checks)."""
    kind = 'image/png'
    W, H = 320, 240

    def __init__(self, name, scope, tint, fps=15):
        super().__init__(name)
        self.scope, self.tint, self.w, self.h, self.on = scope, tint, self.W, self.H, True
        self.gap = 1.0 / fps
        threading.Thread(target=self.run, daemon=True).start()

    def picture(self):
        s = self.scope.state()
        lit = s['light'] if s['light'] is not None else 0.7
        blur = min(1.0, abs(s['focus'] or 0) / 400.0)  # in focus at 0
        cell = max(4, int(24 * self.zoom))
        ox, oy = int((s['x'] or 0) / 10) % cell, int((s['y'] or 0) / 10) % cell
        bg = [int(c * (0.25 + 0.75 * lit)) for c in self.tint]
        dot = [int(c * (1 - 0.7 * blur) + b * 0.7 * blur) for c, b in zip((250, 240, 200), bg)]
        row_bg, rows = bytes(bg) * self.W, []
        on = bytearray(row_bg)
        r = max(1, cell // 3)
        for x0 in range(-ox, self.W, cell):
            a, b = max(0, x0 + cell // 2 - r), min(self.W, x0 + cell // 2 + r)
            if a < b:
                on[a * 3:b * 3] = bytes(dot) * (b - a)
        tick = int(time.monotonic() * 20) % self.W  # a moving mark along the top: the picture is live
        for y in range(self.H):
            yy = (y + oy) % cell
            row = bytearray(on if abs(yy - cell // 2) < r else row_bg)
            if y < 3:
                row[tick * 3:(tick + 4) * 3] = b'\xff' * 12
            rows.append(row)
        return png(self.W, self.H, rows)

    def run(self):
        while self.on:
            t = time.monotonic()
            self.put(self.picture())
            time.sleep(max(0, self.gap - (time.monotonic() - t)))

    def close(self):
        self.on = False


def usb_cameras_linux(name=None, root='/sys/class/video4linux'):
    """On Linux (the Pi): the /dev/videoN numbers that are USB cameras with a picture, as (N, name), lowest first; None
    where Linux does not list them. A USB camera makes two: the one with index 0 has the picture, the other carries only
    extra data. The Pi's own parts (ribbon-camera port, encoder, decoder) are not on USB, so they are left out. With a
    name (e.g. "GENERAL"), only cameras whose name holds it."""
    if not sys.platform.startswith('linux') or not os.path.isdir(root):
        return None
    out = []
    for d in os.listdir(root):
        m = re.match(r'video(\d+)$', d)
        if not m:
            continue
        here = os.path.join(root, d)
        try:
            if '/usb' not in os.path.realpath(os.path.join(here, 'device')):
                continue
            ix = os.path.join(here, 'index')
            if os.path.exists(ix) and open(ix).read().strip() != '0':
                continue
            nm = open(os.path.join(here, 'name')).read().strip() if os.path.exists(os.path.join(here, 'name')) else d
        except OSError:
            continue
        if name and name.lower() not in nm.lower():
            continue
        out.append((int(m.group(1)), nm))
    return sorted(out)


def plain_reason(errs):
    """Why a camera did not start, in plain words with what to do, from the errors of each way that was tried."""
    errs = [e for e in errs if e is not None]
    text = ' | '.join(str(e) for e in errs).lower()
    codes = {getattr(e, 'errno', None) for e in errs}
    if 16 in codes or 'busy' in text or 'in use by process' in text:
        return 'busy: another program has it (another copy of the helper? stop them all with: pkill -f geo_pi.py)'
    if 12 in codes or 'cannot allocate memory' in text:
        return 'out of camera memory: another copy of the helper is probably running (pkill -f geo_pi.py), or reboot'
    if 5 in codes or 'input/output error' in text:
        return 'USB error from the camera: unplug it and plug it back in; if it keeps happening, check "power" below'
    if 13 in codes or 'permission denied' in text:
        return 'no permission: run  sudo usermod -aG video $USER  then log out and back in'
    if 2 in codes or 'no such file' in text:
        return 'not found: is it plugged in?'
    if not errs:
        return 'did not start'
    return (str(errs[-1]) or type(errs[-1]).__name__).strip()[:160]


def open_cameras(cfg, fake, scope, report=None, verbose=False):
    """The cameras that started, in order (the USB microscope first). report, if a list, gets one entry a camera
    tried: {name, dev, how, ok, why} (the plain start-up summary)."""
    report = [] if report is None else report

    def say(msg):
        if verbose:
            print(msg, file=sys.stderr)
    if fake:
        cams = [FakeCamera('Made-up microscope', scope, (40, 120, 110)), FakeCamera('Made-up side camera', scope, (110, 60, 130))]
        for c in cams:
            c.how = 'made up'
            report.append({'name': c.name, 'dev': '', 'how': 'made up', 'ok': True, 'why': ''})
        return cams
    size, fps = cfg['camera']['size'], cfg['camera']['fps']
    pis, usbs = [], []
    # USB cameras are opened before the Pi camera library loads: libcamera lists them too and could hold them
    if cfg['camera'].get('usb', True):
        found = None if 'usb_index' in cfg['camera'] else usb_cameras_linux(cfg['camera'].get('usb_name'))
        if found is not None:
            say('USB cameras found: %s' % (', '.join('/dev/video%d (%s)' % f for f in found) or 'none'))
            if not found:
                report.append({'name': 'USB camera', 'dev': '', 'how': '', 'ok': False,
                               'why': 'none plugged in that Linux can see (try another USB port or cable)'})
        names = dict(found or [])
        # which USB cameras, by number: "usb_index" if set; on a Pi the ones Linux lists as USB cameras (the DM2 was
        # /dev/video2 on Brian's Pi 4, 16 Dec 2026: 0 and 1 are the Pi's ribbon-camera port); elsewhere 0 and 1
        # (a PC with a webcam: the DM2 is often 1)
        for i in cfg['camera'].get('usb_index', [n for n, _ in found] if found is not None else [0, 1]):
            label = names.get(i, 'USB camera %d' % i).split(' : ')[0]
            dev = '/dev/video%d' % i if sys.platform.startswith('linux') else 'USB %d' % i
            errs, cam = [], None
            for how, make in (('OpenCV', UsbCamera), ('ffmpeg', FfmpegCamera), ('V4L2', V4l2Camera)):
                if how == 'V4L2' and not sys.platform.startswith('linux'):
                    break
                try:
                    cam = make(i, size, fps)
                    cam.how = how
                    say('USB camera %d: reading it through %s' % (i, how))
                    break
                except Exception as e:
                    errs.append(e)
                    say('USB camera %d did not open through %s: %s' % (i, how, e))
            if cam:
                usbs.append(cam)
                report.append({'name': label, 'dev': dev, 'how': cam.how, 'ok': True, 'why': ''})
            else:
                report.append({'name': label, 'dev': dev, 'how': '', 'ok': False, 'why': plain_reason(errs)})
    try:
        from picamera2 import Picamera2
        for i, info in enumerate(Picamera2.global_camera_info()):
            if '/usb' in str(info.get('Id', '')):  # libcamera lists USB cameras too (the DM2 on Brian's Pi, 16 Dec): OpenCV opens those above
                continue
            label = '%s (Pi camera)' % info.get('Model', 'camera %d' % i)
            try:
                cam = PiCamera(i, info, size, fps)
                cam.how = 'libcamera'
                pis.append(cam)
                report.append({'name': label, 'dev': 'ribbon', 'how': 'libcamera', 'ok': True, 'why': ''})
            except Exception as e:
                say('Pi camera %d did not start: %s' % (i, e))
                report.append({'name': label, 'dev': 'ribbon', 'how': 'libcamera', 'ok': False, 'why': plain_reason([e])})
    except ImportError:
        say('picamera2 is not installed: only USB cameras')
    # the USB microscope first (it is camera 0, shown first); a ribbon camera (Brian's Camera Module 3) comes after it
    return usbs + pis


def camera_summary(report, cams, size):
    """The start-up lines, one a camera: its number, name, where it is, size, how it is read, OK or why not."""
    lines, n = ['Cameras:'], 0
    for r in report:
        num = 'Camera %d' % n if r['ok'] else 'Camera -'
        if r['ok']:
            c = cams[n]
            wh = '%dx%d' % (c.w or size[0], c.h or size[1])
            n += 1
        else:
            wh = ''
        end = 'OK' if r['ok'] else 'FAILED: ' + r['why']
        lines.append('  %-9s %-28s %-12s %-9s %-15s %s' % (num, r['name'][:28], r['dev'], wh, ('via ' + r['how']) if r['how'] else '', end))
    if len(lines) == 1:
        lines.append('  none started')
    return '\n'.join(lines)


# ---------- the GPIO pins: which are used, and high (3.3 V) or low (0 V) ----------
# the 40-pin header, by physical pin number: a GPIO number, or what the pin is (Brian, 16 Dec 2026: "read what pins are
# being utilized ... and can we get voltages"). The Pi's pins are digital: each reads only high (about 3.3 V) or low
# (0 V). Real in-between voltages need an ADC chip such as an ADS1115 on the I2C pins (3 and 5).
HEADER = ['3V3', '5V', 2, '5V', 3, 'GND', 4, 14, 'GND', 15, 17, 18, 27, 'GND', 22, 23, '3V3', 24, 10, 'GND', 9, 25, 11, 8,
          'GND', 7, 0, 1, 5, 'GND', 6, 12, 13, 'GND', 19, 16, 26, 20, 'GND', 21]
MODES = {'ip': 'input', 'op': 'output', 'no': 'off', 'a0': 'alt 0', 'a1': 'alt 1', 'a2': 'alt 2', 'a3': 'alt 3', 'a4': 'alt 4', 'a5': 'alt 5'}


def parse_pinctrl(text):
    """`pinctrl get` (Raspberry Pi OS Bookworm), e.g. "18: a5    pd | lo // GPIO18 = PWM0_0", or the older
    `raspi-gpio get` ("GPIO 18: level=0 fsel=2 alt=5 func=PWM0"): {gpio: {mode, pull, high, func}}."""
    out = {}
    for line in text.splitlines():
        m = re.match(r'\s*(\d+):\s*([a-z0-9]+)\s*(?:(dh|dl)\s*)?(pu|pd|pn)?\s*\|\s*(hi|lo|--)\s*//\s*(\S+)\s*=\s*(.*)$', line)
        if m:
            out[int(m.group(1))] = {'mode': MODES.get(m.group(2), m.group(2)), 'pull': {'pu': 'up', 'pd': 'down'}.get(m.group(4), 'none'),
                                    'high': None if m.group(5) == '--' else m.group(5) == 'hi', 'func': m.group(7).strip()}
            continue
        m = re.match(r'\s*GPIO (\d+): level=([01]) fsel=(\d+)(?: alt=(\d+))? func=(\S+)(?: pull=(\S+))?', line)
        if m:
            fsel = int(m.group(3))
            out[int(m.group(1))] = {'mode': 'input' if fsel == 0 else 'output' if fsel == 1 else 'alt ' + (m.group(4) or '?'),
                                    'pull': (m.group(6) or 'none').lower(), 'high': m.group(2) == '1', 'func': m.group(5)}
    return out


def pins_used(cfg):
    """{gpio: what the helper's settings put on it} (focus, Y, light)."""
    used = {}
    for axis in ('focus', 'x', 'y'):
        c = cfg.get(axis) or {}
        if c.get('driver') == 'servo' and c.get('pin') is not None:
            used[int(c['pin'])] = axis + ' servo'
        for k in ('step', 'dir', 'enable'):
            if c.get(k) is not None:
                used[int(c[k])] = '%s %s' % (axis, k)
        for n, p in enumerate(c.get('pins') or []):
            used[int(p)] = '%s coil %d' % (axis, n + 1)
    if (cfg.get('light') or {}).get('pin') is not None:
        used[int(cfg['light']['pin'])] = 'light'
    if cfg.get('lcd'):
        used[2], used[3] = 'screen SDA', 'screen SCL'
    return used


def read_pins(cfg, fake=False, run=None, sim=None):
    """Every header pin: what it is, and for a GPIO its mode, pull and level (with "used by" from the settings).
    sim: a SimBoard (--sim), read the way the Pi's own pins are read."""
    gp, source = {}, 'made-up' if fake else None
    if sim is not None:
        gp, source = parse_pinctrl(sim.pinctrl()), 'simulated pins'
    elif fake:
        gp = {n: {'mode': 'input', 'pull': 'down' if n > 8 else 'up', 'high': n <= 8, 'func': 'input'} for n in range(28)}
        for n in pins_used(cfg):
            gp[n] = {'mode': 'output', 'pull': 'none', 'high': n % 2 == 0, 'func': 'output'}
    else:
        run = run or (lambda cmd: subprocess.run(cmd, capture_output=True, text=True, timeout=5).stdout)
        for cmd in (['pinctrl', 'get'], ['raspi-gpio', 'get']):
            try:
                gp = parse_pinctrl(run(cmd))
            except (OSError, subprocess.SubprocessError):
                gp = {}
            if gp:
                source = cmd[0]
                break
    used = pins_used(cfg)
    rows = []
    for i, what in enumerate(HEADER):
        r = {'pin': i + 1}
        if isinstance(what, int):
            g = gp.get(what) or {}
            r.update({'gpio': what, 'used': used.get(what, ''), 'mode': g.get('mode'), 'pull': g.get('pull'), 'func': g.get('func'),
                      'high': g.get('high'), 'volts': None if g.get('high') is None else (3.3 if g['high'] else 0.0)})
        else:
            r.update({'power': what, 'volts': {'3V3': 3.3, '5V': 5.0, 'GND': 0.0}[what]})
        rows.append(r)
    return {'source': source, 'pins': rows,
            'note': 'GPIO pins are digital: high is about 3.3 V, low 0 V. In-between voltages need an ADC such as an ADS1115.'}


def print_pins(info):
    if not info['source']:
        print('Could not read the pins: "pinctrl" (or "raspi-gpio") is not on this computer. Run this on the Pi.')
        return
    print('Pin  GPIO    Mode     Pull  Level     Used by     Function   (read with %s)' % info['source'])
    for r in info['pins']:
        if 'power' in r:
            print('%3d  %-6s  %s' % (r['pin'], r['power'], '(power, %.1f V)' % r['volts'] if r['power'] != 'GND' else '(ground)'))
        else:
            lvl = '-' if r['high'] is None else ('HIGH 3.3V' if r['high'] else 'low 0V')
            print('%3d  GPIO%-2d  %-7s  %-4s  %-9s %-11s %s' % (r['pin'], r['gpio'], r['mode'] or '-', r['pull'] or '-', lvl, r['used'] or '', r['func'] or ''))
    print(info['note'])


# ---------- motors and light ----------
class Stepper:
    """One stepper motor, run at a rate (steps a second, + or -) by its own thread; stops on its own when the rate is
    not renewed (DEADMAN_S), and never goes past +/- limit steps from where it was at the start."""
    HALF = [(1, 0, 0, 0), (1, 1, 0, 0), (0, 1, 0, 0), (0, 1, 1, 0), (0, 0, 1, 0), (0, 0, 1, 1), (0, 0, 0, 1), (1, 0, 0, 1)]

    def __init__(self, name, conf, fake):
        self.name, self.conf = name, conf
        self.pos, self.rate, self.until, self.max_rate = 0, 0.0, 0.0, float(conf.get('max_rate', 400))
        self.limit, self.phase, self.lock = int(conf.get('limit', 20000)), 0, threading.Lock()
        self.pins = self.servo = None
        if conf.get('driver') == 'servo':
            self.limit = min(int(conf.get('limit', 900)), 900)
        if not fake:
            from gpiozero import OutputDevice
            if conf.get('driver', 'uln2003') == 'servo':
                # a hobby servo (an SG90, Brian's pick for the focus): one signal pin; a "step" is a tenth of a degree
                # from the middle, so the limit is in tenths too (900: the full 90 degrees each way)
                from gpiozero import AngularServo
                self.servo = AngularServo(conf['pin'], min_angle=-90, max_angle=90, min_pulse_width=conf.get('min_pulse', 0.0005),
                                          max_pulse_width=conf.get('max_pulse', 0.0025), initial_angle=0)
                self.step_pin = None
            elif conf.get('driver', 'uln2003') == 'stepdir':
                self.step_pin, self.dir_pin = OutputDevice(conf['step']), OutputDevice(conf['dir'])
                # EN is active low on A4988, DRV8825 and TMC2208/2209 boards: switched on here, so the motor holds its place
                self.en = OutputDevice(conf['enable'], active_high=False, initial_value=True) if conf.get('enable') is not None else None
            else:
                self.pins = [OutputDevice(p) for p in conf['pins']]
                self.step_pin = None
        self.fake = fake
        threading.Thread(target=self.run, daemon=True).start()

    def drive(self, rate):
        """rate from -1 to 1 (a stick), as a share of max_rate"""
        with self.lock:
            self.rate = max(-1.0, min(1.0, float(rate))) * self.max_rate
            self.until = time.monotonic() + DEADMAN_S

    def stop(self):
        with self.lock:
            self.rate = 0.0

    def zero(self):
        """Count from 0 where the motor is now, without moving it (Brian, 17 Dec 2026: "can we reset the counter to zero").
        The limit then counts from here too. Not for a servo: its count is its angle, so 0 has to stay the middle."""
        if self.servo is not None or (self.fake and self.conf.get('driver') == 'servo'):
            return False
        self.stop()
        time.sleep(0.03)  # (a step already under way lands first, so it is not counted after the reset)
        with self.lock:
            self.pos = 0
        return True

    def one(self, d):
        if self.fake:
            return
        if self.servo is not None:
            self.servo.angle = max(-90.0, min(90.0, (self.pos + d) / 10.0))
        elif self.step_pin is not None:
            self.dir_pin.value = 1 if d > 0 else 0
            self.step_pin.on()
            time.sleep(0.000005)
            self.step_pin.off()
        else:
            self.phase = (self.phase + d) % 8
            for p, v in zip(self.pins, self.HALF[self.phase]):
                p.value = v

    def idle(self):
        if self.fake:
            return
        if self.servo is not None:  # let go of the signal: an SG90 holds by its gears, and stops buzzing (less shake)
            self.servo.detach()
        if self.pins:  # a 28BYJ-48 holds well enough unpowered: let its coils cool
            for p in self.pins:
                p.off()

    def run(self):
        moving = False
        while True:
            with self.lock:
                if time.monotonic() > self.until:
                    self.rate = 0.0
                rate = self.rate
            d = 1 if rate > 0 else -1
            if abs(rate) < 1 or abs(self.pos + d) > self.limit:
                if moving:
                    self.idle()
                    moving = False
                time.sleep(0.01)
                continue
            moving = True
            self.one(d)
            self.pos += d
            time.sleep(1.0 / abs(rate))


class Light:
    def __init__(self, conf, fake):
        self.level = float(conf.get('start', 0.6))
        self.dev = None
        if not fake:
            from gpiozero import PWMLED
            self.dev = PWMLED(conf['pin'])
            self.dev.value = self.level

    def set(self, v):
        self.level = max(0.0, min(1.0, float(v)))
        if self.dev:
            self.dev.value = self.level
        return self.level


class Scope:
    """Everything the controller can move: focus, the X and Y stage, the light."""

    def __init__(self, cfg, fake):
        # the made-up microscope is Brian's build (15 Dec): a focus motor and a Y stage motor, no X
        on = (lambda k: cfg.get(k) or {'focus': {'max_rate': 400, 'limit': 4000}, 'y': {'max_rate': 800, 'limit': 20000}}.get(k)) if fake else cfg.get
        self.axes = {k: Stepper(k, on(k), fake) for k in ('focus', 'x', 'y') if on(k)}
        lc = cfg.get('light') or ({'start': 0.7} if fake else None)
        self.light = Light(lc, fake) if lc else None
        self.cmds, self.last = 0, 0.0

    def state(self):
        s = {k: (self.axes[k].pos if k in self.axes else None) for k in ('focus', 'x', 'y')}
        s['light'] = self.light.level if self.light else None
        s['moving'] = {k: a.rate for k, a in self.axes.items() if a.rate}
        return s

    def stop(self):
        for a in self.axes.values():
            a.stop()


# ---------- the simulator: Brian's rig with no Pi ----------
# (Brian, 16 Dec 2026: "can we make a simulator that can run the code of the microscope so we could test features")
# --sim runs the helper's own motor and light code (the Stepper, servo and Light classes above, unchanged) against
# simulated GPIO pins. The simulated rig counts the step pulses, coil changes and servo angles those pins receive, and
# the simulated microscope camera shows a made-up slide from where the rig really is: it slides with Y, goes soft and
# sharp with focus, dims with the light. So a fault in the motor code shows up here as it would on the Pi.
SIM_RIG = {  # Brian's wiring (17 Dec 2026), used for any part the settings file leaves out: the Y stage's NEMA 17 on an
    # A4988, the focus a 28BYJ-48 on its ULN2003 board (4096 half steps a turn; it took over from the SG90 servo that day)
    'y': {'driver': 'stepdir', 'step': 19, 'dir': 26, 'max_rate': 800, 'limit': 20000},
    'focus': {'driver': 'uln2003', 'pins': [5, 6, 16, 20], 'max_rate': 400, 'limit': 4000},
    'light': {'pin': 13, 'start': 0.7},
    'lcd': {'address': 0x27},
}


def sim_config(cfg):
    """The settings with Brian's rig filled in where a part is not set up (the simulator always has its motors)."""
    cfg = dict(cfg)
    for k, v in SIM_RIG.items():
        if not cfg.get(k):
            cfg[k] = dict(v)
    cfg['camera'] = dict(cfg.get('camera') or {}, size=[SimCamera.W, SimCamera.H])
    return cfg


class SimBoard:
    """The Pi's GPIO pins and the rig on them, simulated. Motors are counted from what reaches their pins: a step pulse
    with the direction pin's level, the 4 coils' pattern of a 28BYJ-48, a servo's angle. Each axis has hard ends a
    little past its limit in the settings (travel), where a real stage would stop and the motor would skip."""

    def __init__(self, cfg):
        self.lock = threading.Lock()
        self.level, self.mode, self.duty, self.angle = {}, {}, {}, {}
        self.pos = {k: 0 for k in ('focus', 'x', 'y') if cfg.get(k)}
        self.skipped = {k: 0 for k in self.pos}
        self.pulses = 0
        self.on_pin = {}  # gpio -> (axis, what)
        self.travel = {}
        for k in self.pos:
            c = cfg[k]
            self.travel[k] = int((c.get('sim_travel') or 1.1 * int(c.get('limit', 20000))))
            if c.get('driver') == 'servo':
                self.on_pin[int(c['pin'])] = (k, 'servo')
                self.travel[k] = 900
            for w in ('step', 'dir', 'enable'):
                if c.get(w) is not None:
                    self.on_pin[int(c[w])] = (k, w)
            for n, p in enumerate(c.get('pins') or []):
                self.on_pin[int(p)] = (k, n)
                setattr(self, '_ph_' + k, 0)  # the rotor starts where the helper's own count starts: the first pattern
        self.light_pin = int(cfg['light']['pin']) if (cfg.get('light') or {}).get('pin') is not None else None
        # where the focus is sharp: 15 degrees off the servo's middle (or the same share of a motor's limit), so finding it
        # takes a little turning, as on the real DM2
        f = cfg.get('focus') or {}
        self.sharp_at = 150 if f.get('driver') == 'servo' else int(int(f.get('limit', 4000)) / 4)
        self.focus_unit = max(10, (60 if f.get('driver') == 'servo' else int(f.get('limit', 4000)) / 10))

    def _move(self, k, d):
        if abs(self.pos[k] + d) > self.travel[k]:
            self.skipped[k] += 1  # at the end of its travel: the motor skips, the stage stays put
        else:
            self.pos[k] += d

    def set(self, pin, high):
        """A pin driven high or low by the helper's own code."""
        with self.lock:
            was = self.level.get(pin, 0)
            self.level[pin], self.mode[pin] = 1 if high else 0, 'output'
            k, what = self.on_pin.get(pin, (None, None))
            if k is None:
                return
            if what == 'step' and high and not was:
                en = [p for p, (a, w) in self.on_pin.items() if a == k and w == 'enable']
                if en and self.level.get(en[0], 1) == 1:
                    return  # EN is active low: high means the driver is off and the motor does not turn
                self.pulses += 1
                d = 1 if [self.level.get(p, 0) for p, (a, w) in self.on_pin.items() if a == k and w == 'dir'][:1] == [1] else -1
                self._move(k, d)
            elif what == 3:
                # the 4 coils of a 28BYJ-48 are set one by one, the 4th last: the pattern counts once all 4 are set
                # (a pattern in passing lasts microseconds, too short to turn the motor)
                coils = tuple(self.level.get(p, 0) for p, (a, w) in sorted(self.on_pin.items(), key=lambda t: str(t[1][1]))
                              if a == k and isinstance(w, int))
                if coils in Stepper.HALF:
                    ph = Stepper.HALF.index(coils)
                    last = getattr(self, '_ph_' + k, None)
                    if last is not None and (ph - last) % 8 in (1, 7):
                        self._move(k, 1 if (ph - last) % 8 == 1 else -1)
                    setattr(self, '_ph_' + k, ph)

    def set_duty(self, pin, v):
        with self.lock:
            self.duty[pin], self.mode[pin], self.level[pin] = float(v), 'pwm', 1 if v > 0 else 0

    def set_angle(self, pin, deg):
        """A servo told to go to an angle (None: let go of the signal: it stays where it is)."""
        with self.lock:
            self.mode[pin] = 'output'
            if deg is None:
                self.angle[pin], self.level[pin] = None, 0
                return
            self.angle[pin], self.level[pin] = float(deg), 1
            k, what = self.on_pin.get(pin, (None, None))
            if what == 'servo':
                self.pos[k] = int(round(deg * 10))

    def light(self):
        return self.duty.get(self.light_pin, 1.0) if self.light_pin is not None else 1.0

    def sharpness(self):
        """1 when the focus is where the picture is sharp, falling to 0 a few turns away."""
        if 'focus' not in self.pos:
            return 1.0
        return max(0.0, 1.0 - abs(self.pos['focus'] - self.sharp_at) / (5.0 * self.focus_unit))

    def summary(self):
        with self.lock:
            return {'rig': dict(self.pos), 'sharp': round(self.sharpness(), 2), 'pulses': self.pulses,
                    'skipped': dict(self.skipped), 'light': round(self.light(), 2)}

    def pinctrl(self):
        """The pins as `pinctrl get` prints them on the Pi, so the helper's own pin reader reads them."""
        with self.lock:
            out = []
            for g in range(28):
                if g in self.mode:
                    lvl = 'hi' if self.level.get(g) else 'lo'
                    out.append('%d: op dh pn | %s // GPIO%d = output' % (g, lvl, g) if self.mode[g] != 'pwm' else
                               '%d: op dh pn | %s // GPIO%d = output (PWM %d%%)' % (g, lvl, g, round(self.duty[g] * 100)))
                else:
                    pu = g <= 8
                    out.append('%d: ip    %s | %s // GPIO%d = input' % (g, 'pu' if pu else 'pd', 'hi' if pu else 'lo', g))
            return '\n'.join(out)

    def gpiozero(self):
        """A stand-in for the gpiozero library, with the 3 parts the helper uses, wired to these pins."""
        import types
        board, m = self, types.ModuleType('gpiozero')

        class OutputDevice:
            def __init__(self, pin, active_high=True, initial_value=False):
                self.pin, self.active_high, self._v = int(pin), active_high, 0
                self.value = initial_value

            @property
            def value(self):
                return self._v

            @value.setter
            def value(self, v):
                self._v = 1 if v else 0
                board.set(self.pin, self._v if self.active_high else 1 - self._v)

            def on(self):
                self.value = 1

            def off(self):
                self.value = 0

        class PWMLED:
            def __init__(self, pin):
                self.pin, self._v = int(pin), 0.0
                board.set_duty(self.pin, 0.0)

            @property
            def value(self):
                return self._v

            @value.setter
            def value(self, v):
                self._v = max(0.0, min(1.0, float(v)))
                board.set_duty(self.pin, self._v)

        class AngularServo:
            def __init__(self, pin, min_angle=-90, max_angle=90, min_pulse_width=0.001, max_pulse_width=0.002, initial_angle=0):
                self.pin, self.lo, self.hi, self._a = int(pin), min_angle, max_angle, None
                self.angle = initial_angle

            @property
            def angle(self):
                return self._a

            @angle.setter
            def angle(self, a):
                self._a = None if a is None else max(self.lo, min(self.hi, float(a)))
                board.set_angle(self.pin, self._a)

            def detach(self):
                board.set_angle(self.pin, None)
        m.OutputDevice, m.PWMLED, m.AngularServo = OutputDevice, PWMLED, AngularServo
        return m


class SimSlide:
    """A made-up stained slide (pink ground, purple cells) on a long strip that the Y stage moves along, with a ruler
    on the left whose colour changes every 100 pixels (so a move can be seen and measured). Made once, the same every
    time (no randomness), with softer copies for being out of focus."""
    W, H, LEVELS = 320, 1920, 6

    made = None  # made once a run (a few seconds), shared by every simulated camera

    def __init__(self):
        # made before the motors run: done alongside them, it held up their steps (Python runs one thread at a time)
        if SimSlide.made is None:
            base = self.make()
            SimSlide.made = {lv: (self.blur(base, 2 * lv) if lv else base) for lv in range(self.LEVELS)}
        self.levels = SimSlide.made

    def make(self):
        W, H = self.W, self.H
        img = bytearray(bytes((236, 206, 218)) * (W * H))
        seed = [12345]

        def rnd(n):
            seed[0] = (seed[0] * 1103515245 + 12345) & 0x7fffffff
            return seed[0] % n
        for _ in range(240):
            cx, cy, r = 30 + rnd(W - 30), rnd(H), 7 + rnd(14)
            body = (200 - rnd(40), 150 - rnd(50), 200 - rnd(30))
            nuc = (90 + rnd(40), 40 + rnd(30), 120 + rnd(40))
            rn = max(2, r // 3)
            for dy in range(-r, r + 1):
                y = (cy + dy) % H
                for dx in range(-r, r + 1):
                    x = cx + dx
                    if 26 <= x < W and dx * dx + dy * dy <= r * r:
                        i = (y * W + x) * 3
                        img[i:i + 3] = bytes(nuc if dx * dx + dy * dy <= rn * rn else body)
        bands = [(200, 70, 60), (220, 160, 40), (90, 170, 80), (60, 140, 200), (140, 90, 190)]
        for y in range(H):
            c = bands[(y // 100) % len(bands)]
            w = 22 if y % 100 == 0 else 14 if y % 20 == 0 else 8
            for x in range(26):
                i = (y * W + x) * 3
                img[i:i + 3] = bytes((30, 30, 30)) if (x < w and (y % 20 == 0 or y % 100 == 1)) else bytes(c) if x < 6 else bytes((245, 240, 235))
        return img

    def blur(self, img, r):
        """A box blur r pixels each way, across then down (the strip wraps top to bottom)."""
        W, H = self.W, self.H
        out = bytearray(len(img))
        n = 2 * r + 1
        for y in range(H):
            row = img[y * W * 3:(y + 1) * W * 3]
            for ch in range(3):
                vals = row[ch::3]
                s = vals[0] * (r + 1) + sum(vals[1:r + 1])
                for x in range(W):
                    out[(y * W + x) * 3 + ch] = s // n
                    s += vals[min(W - 1, x + r + 1)] - vals[max(0, x - r)]
        res = bytearray(len(img))
        for x in range(W):
            for ch in range(3):
                col = out[x * 3 + ch::W * 3]
                s = sum(col[i % H] for i in range(-r, r + 1))
                for y in range(H):
                    res[(y * W + x) * 3 + ch] = s // n
                    s += col[(y + r + 1) % H] - col[(y - r) % H]
        return res

    def get(self, level):
        """The slide at this softness (0 sharp)."""
        return self.levels[max(0, min(self.LEVELS - 1, level))]


class SimCamera(Camera):
    """The simulated DM2: a window onto the slide where the rig really is (from its pins), softened by the focus,
    dimmed by the light, enlarged by zoom. A white mark runs along the top to show the picture is live."""
    kind = 'image/png'
    W, H = 320, 240
    STEPS_PER_PIXEL = 10  # Y stage: 10 steps move the slide 1 pixel

    def __init__(self, board, slide, fps=15):
        super().__init__('Simulated DM2 microscope')
        self.board, self.slide, self.w, self.h, self.on, self.gap = board, slide, self.W, self.H, True, 1.0 / fps
        threading.Thread(target=self.run, daemon=True).start()

    def picture(self):
        return png(self.W, self.H, self.rows())

    def rows(self):
        b = self.board
        sharp, lit = b.sharpness(), b.light()
        img = self.slide.get(min(SimSlide.LEVELS - 1, int(round((1 - sharp) * (SimSlide.LEVELS - 1)))))
        W, H, SW, SH = self.W, self.H, SimSlide.W, SimSlide.H
        top = int(b.pos.get('y', 0) / self.STEPS_PER_PIXEL) % SH
        z = self.zoom
        xs = [int(SW / 2 + (x - W / 2) / z) for x in range(W)]
        idx = [3 * x + c for x in xs for c in range(3)]
        dim = bytes(int(v * (0.15 + 0.85 * lit)) for v in range(256))
        tick = int(time.monotonic() * 20) % W
        rows = []
        for y in range(H):
            sy = (top + H // 2 + int((y - H / 2) / z)) % SH
            src = img[sy * SW * 3:(sy + 1) * SW * 3]
            row = bytearray(src if z == 1.0 else bytes(src[i] for i in idx)).translate(dim)
            if y < 3:
                row[tick * 3:(tick + 4) * 3] = b'\xff' * 12
            rows.append(row)
        return rows

    def run(self):
        while self.on:
            t = time.monotonic()
            self.put(self.picture())
            time.sleep(max(0, self.gap - (time.monotonic() - t)))

    def close(self):
        self.on = False


class SimSideCamera(SimCamera):
    """A simulated side view of the rig: the Y stage block sliding along its rail between its ends, the microscope
    raised and lowered by the focus, and the servo's arm."""

    def __init__(self, board, fps=10):
        Camera.__init__(self, 'Simulated side view of the rig')
        self.board, self.w, self.h, self.on, self.gap = board, self.W, self.H, True, 1.0 / fps
        threading.Thread(target=self.run, daemon=True).start()

    def picture(self):
        W, H, b = self.W, self.H, self.board
        img = [bytearray(bytes((34, 30, 28)) * W) for _ in range(H)]

        def box(x0, y0, x1, y1, c):
            for y in range(max(0, int(y0)), min(H, int(y1))):
                a, e = max(0, int(x0)), min(W, int(x1))
                if a < e:
                    img[y][a * 3:e * 3] = bytes(c) * (e - a)
        box(20, 200, 300, 206, (120, 110, 100))  # the rail
        box(16, 186, 22, 206, (200, 80, 60))     # its ends
        box(298, 186, 304, 206, (200, 80, 60))
        ty, tf = b.travel.get('y', 1), b.travel.get('focus', 1)
        sx = 160 + 130 * b.pos.get('y', 0) / max(1, ty)
        box(sx - 26, 184, sx + 26, 200, (201, 133, 74))  # the stage, sandstone
        box(150, 20, 170, 200, (90, 84, 78))             # the column
        f = b.pos.get('focus', 0) / max(1, tf)
        my = 90 - 50 * f
        box(140, my, 200, my + 34, (200, 200, 205))      # the DM2
        box(160, my + 34, 172, my + 58, (160, 200, 230))  # its lens
        import math
        ang = math.radians(b.pos.get('focus', 0) / 10.0) if 'servo' in [w for _, w in b.on_pin.values()] else 0.0
        for t in range(24):
            x, y = 230 + t * math.cos(ang), 60 - t * math.sin(ang)
            box(x - 1, y - 1, x + 2, y + 2, (240, 240, 240))  # the servo arm
        box(222, 52, 238, 68, (60, 90, 160))
        return png(W, H, img)


# ---------- a status screen on the rig: a 16x2 character LCD with an I2C board on its back ----------
# (Brian, 16 Dec 2026, with a photo of one: "can we add this in"). The I2C board (a PCF8574) passes each byte to the
# screen's 4-bit connection: bit 0 RS, 1 RW, 2 E (the "take it" pulse), 3 backlight, 4-7 the 4 data bits. No library
# is needed: Linux's /dev/i2c-1 takes the bytes.
class I2cBus:
    """One device on the Pi's I2C pins (SDA GPIO 2, SCL GPIO 3)."""

    def __init__(self, bus, addr):
        import fcntl
        self.fd = os.open('/dev/i2c-%d' % bus, os.O_RDWR)
        fcntl.ioctl(self.fd, 0x0703, addr)  # I2C_SLAVE: talk to this address

    def write(self, b):
        os.write(self.fd, bytes([b]))


class Lcd:
    """A 16x2 HD44780 screen through its PCF8574 I2C board. show(line1, line2) rewrites only a line that changed."""
    RS, E, LIGHT = 0x01, 0x04, 0x08
    COLS = 16

    def __init__(self, conf, bus=None):
        a = conf.get('address', conf.get('addr', 0x27))
        self.addr = int(a, 16) if isinstance(a, str) else int(a)
        self.bus = bus or I2cBus(int(conf.get('bus', 1)), self.addr)
        self.shown = [None, None]
        time.sleep(0.05)
        for n in (0x30, 0x30, 0x30, 0x20):  # wake it in 8-bit mode three times, then switch it to 4-bit
            self.pulse(n)
            time.sleep(0.005)
        for c in (0x28, 0x0C, 0x06, 0x01):  # 2 lines; screen on, no cursor; left to right; clear
            self.send(c, 0)
        time.sleep(0.002)

    def pulse(self, b):
        b |= self.LIGHT
        self.bus.write(b | self.E)
        time.sleep(0.0005)
        self.bus.write(b & ~self.E)
        time.sleep(0.0001)

    def send(self, v, rs):
        self.pulse((v & 0xF0) | rs)
        self.pulse(((v << 4) & 0xF0) | rs)

    def show(self, *lines):
        for row, text in enumerate(lines[:2]):
            text = text[:self.COLS].ljust(self.COLS)
            if text == self.shown[row]:
                continue
            self.send(0x80 | (0x40 * row), 0)  # to the start of this line
            for ch in text:
                self.send(0xDF if ch == '\u00b0' else ord(ch) if ord(ch) < 128 else ord('?'), self.RS)
            self.shown[row] = text


def lcd_lines(app):
    """What the screen shows: where Y and the focus are; whether pictures come, the Pi's temperature, the phone."""
    s, now = app['scope'], time.monotonic()
    y, f = s.axes.get('y'), s.axes.get('focus')
    l1 = ('Y%6d' % y.pos if y else 'Y   off') + ' F' + (
        ('%5.1f\u00b0' % (f.pos / 10.0) if f.conf.get('driver') == 'servo' else '%6d' % f.pos) if f else '   off')
    fresh = any(c.t_last and now - c.t_last < 3 for c in app['cams'])
    t = None if app.get('sim') else read_temp()
    watching = bool(app.get('seen')) and now - app['seen'] < 5
    l2 = '%s %s %s' % ('cam ok' if fresh else 'NO PIC', 'SIM' if app.get('sim') else ('%2dC' % t if t is not None else '   '),
                       'ph on' if watching else 'ph --')
    return l1, l2


def lcd_error(e, addr):
    """Why the screen did not start, in plain words."""
    if getattr(e, 'errno', None) == 2:
        return 'I2C is off: run  sudo raspi-config nonint do_i2c 0  then start the helper again'
    if getattr(e, 'errno', None) in (121, 5, 6):
        return 'nothing answers at 0x%02x: check the 4 wires, and run  i2cdetect -y 1  to see its address' % addr
    return str(e)


def start_lcd(app, every_s=1.0):
    """Keeps the screen up to date in its own thread; a fault is told once, and the helper carries on without it."""
    def run():
        while app['running']:
            try:
                app['lcd'].show(*lcd_lines(app))
            except Exception as e:
                print('status screen stopped: %s' % e, file=sys.stderr)
                return
            time.sleep(every_s)
    threading.Thread(target=run, daemon=True).start()


class SimI2c:
    """The simulator's status screen: takes the bytes the Lcd class sends, as the real screen would (4-bit pairs on each
    fall of E, after the wake-up in 8-bit mode), and keeps its 2 lines of text, to read back."""

    def __init__(self):
        self.eight, self.half, self.rs, self.e, self.at = True, None, 0, 0, 0
        self.ram = [' '] * 0x50
        self.light = False

    def write(self, b):
        e = b & Lcd.E
        if self.e and not e:  # the fall of E: the screen takes the 4 data bits
            nib, rs = b & 0xF0, b & Lcd.RS
            if self.eight:
                if nib == 0x20:
                    self.eight = False
            elif self.half is None:
                self.half = nib
            else:
                self.take(self.half | (nib >> 4), rs)
                self.half = None
        self.e, self.light = e, bool(b & Lcd.LIGHT)

    def take(self, v, rs):
        if rs:
            if self.at < len(self.ram):
                self.ram[self.at] = '\u00b0' if v == 0xDF else chr(v)
            self.at += 1
        elif v & 0x80:
            self.at = v & 0x7F
        elif v == 0x01:
            self.ram, self.at = [' '] * 0x50, 0

    def lines(self):
        return ''.join(self.ram[0:16]), ''.join(self.ram[0x40:0x50])


# ---------- the web side ----------
PAGE = """<!doctype html><meta name=viewport content="width=device-width"><title>%s</title>
<body style="margin:0;background:#111;color:#ddd;font:15px system-ui"><p style="padding:8px">%s: %d camera(s). This page is
for a first look only; GEO-VR is the way to use it (Tools, Look, Microscope).</p>%s</body>"""


def make_handler(app):
    class H(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        server_version = 'geo-pi/' + VERSION

        def log_message(self, *a):
            if app['verbose']:
                BaseHTTPRequestHandler.log_message(self, *a)

        def origin_ok(self):
            o = self.headers.get('Origin')
            allow = app['cfg']['allow_origins']
            return o is None or '*' in allow or o in allow

        def cors(self):
            o = self.headers.get('Origin')
            if o and self.origin_ok():
                self.send_header('Access-Control-Allow-Origin', o)
                self.send_header('Vary', 'Origin')
                self.send_header('Access-Control-Expose-Headers', 'X-Seq, X-Size')

        def reply(self, code, body=b'', kind='application/json', extra=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body).encode()
            elif isinstance(body, str):
                body = body.encode()
            self.send_response(code)
            self.cors()
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def allowed(self, q):
            if not self.origin_ok():
                self.reply(403, {'error': 'this page may not use the microscope (allow_origins)'})
                return False
            k = self.headers.get('X-Geo-Key') or (q.get('k') or [''])[0]
            if not hmac.compare_digest(k.encode(), app['key'].encode()):
                time.sleep(1.0)
                self.reply(401, {'error': 'wrong or missing key'})
                return False
            return True

        def do_OPTIONS(self):
            self.send_response(204 if self.origin_ok() else 403)
            self.cors()
            self.send_header('Access-Control-Allow-Methods', 'GET, POST')
            self.send_header('Access-Control-Allow-Headers', 'X-Geo-Key, Content-Type')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Access-Control-Max-Age', '600')
            self.send_header('Content-Length', '0')
            self.end_headers()

        def cam(self, parts):
            try:
                return app['cams'][int(parts[1])]
            except (ValueError, IndexError):
                return None

        def do_GET(self):
            u = urlparse(self.path)
            q, parts = parse_qs(u.query), [p for p in u.path.split('/') if p]
            if not self.allowed(q):
                return
            app['seen'] = time.monotonic()
            scope = app['scope']
            if parts in ([], ['index.html']):
                k = (q.get('k') or [''])[0]
                imgs = ''.join('<img style="max-width:100%%;display:block" src="/cam/%d/stream?k=%s">' % (i, k) for i in range(len(app['cams'])))
                return self.reply(200, PAGE % (app['cfg']['name'], app['cfg']['name'], len(app['cams']), imgs), 'text/html')
            if parts == ['info']:
                return self.reply(200, {'name': app['cfg']['name'], 'version': VERSION, 'fake': app['fake'],
                                        'cams': [{'name': c.name, 'w': c.w, 'h': c.h, 'kind': c.kind} for c in app['cams']],
                                        'focus': 'focus' in scope.axes, 'x': 'x' in scope.axes, 'y': 'y' in scope.axes,
                                        'light': scope.light is not None, 'zoom': True, 'snap': True, 'deadman_s': DEADMAN_S})
            if parts == ['health']:
                return self.reply(200, app.get('health') or health(app, {}))
            if parts == ['pins']:
                return self.reply(200, read_pins(app['cfg'], app['fake'], sim=app.get('sim')))
            if parts == ['state']:
                s = scope.state()
                s.update({'cmds': scope.cmds, 'snaps': app['snaps'], 'zoom': [c.zoom for c in app['cams']]})
                return self.reply(200, s)
            if len(parts) == 3 and parts[0] == 'cam' and parts[2] == 'frame':
                c = self.cam(parts)
                if not c:
                    return self.reply(404, {'error': 'no such camera'})
                try:
                    after = int((q.get('after') or ['-1'])[0])
                except ValueError:
                    after = -1
                seq, data = c.after(after, 2.0)
                if data is None:
                    return self.reply(503, {'error': 'no picture yet'})
                app['sent'] += 1
                return self.reply(200, data, c.kind, {'X-Seq': str(seq), 'X-Size': '%dx%d' % (c.w, c.h)})
            if len(parts) == 3 and parts[0] == 'cam' and parts[2] == 'stream':
                c = self.cam(parts)
                if not c:
                    return self.reply(404, {'error': 'no such camera'})
                self.send_response(200)
                self.cors()
                self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Connection', 'close')
                self.end_headers()
                self.close_connection = True
                seq = -1
                try:
                    while app['running']:
                        seq, data = c.after(seq, 2.0)
                        if data is None:
                            continue
                        self.wfile.write(b'--frame\r\nContent-Type: %s\r\nContent-Length: %d\r\n\r\n' % (c.kind.encode(), len(data)))
                        self.wfile.write(data + b'\r\n')
                        app['sent'] += 1
                        app['seen'] = time.monotonic()
                except (BrokenPipeError, ConnectionResetError):
                    pass
                return
            if len(parts) == 2 and parts[0] == 'snap':
                name = os.path.basename(parts[1])
                p = os.path.join(app['cfg']['snap_dir'], name)
                if name in app['snaps'] and os.path.exists(p):
                    with open(p, 'rb') as f:
                        return self.reply(200, f.read(), 'image/png' if name.endswith('.png') else 'image/jpeg')
                return self.reply(404, {'error': 'no such snapshot'})
            self.reply(404, {'error': 'not found'})

        def do_POST(self):
            u = urlparse(self.path)
            q = parse_qs(u.query)
            if not self.allowed(q):
                return
            n = int(self.headers.get('Content-Length') or 0)
            if n > 4096:
                return self.reply(413, {'error': 'too long'})
            try:
                m = json.loads(self.rfile.read(n) or b'{}')
            except ValueError:
                return self.reply(400, {'error': 'not JSON'})
            if u.path != '/cmd' or not isinstance(m, dict):
                return self.reply(404, {'error': 'not found'})
            return self.reply(*run_cmd(app, m))

    return H


def run_cmd(app, m):
    """One command from GEO-VR. The fixed list: move (rates for focus, x, y, each -1 to 1), stop, zero (count from 0
    where the motors are now; "axes" to pick some), light (0 to 1), zoom (1 to 8, for one camera), snap (one camera's
    picture saved on the Pi)."""
    scope, c = app['scope'], m.get('cmd')
    scope.cmds += 1
    scope.last = time.monotonic()
    try:
        if c == 'move':
            for k in ('focus', 'x', 'y'):
                if k in m and k in scope.axes:
                    scope.axes[k].drive(m[k])
            return 200, scope.state()
        if c == 'stop':
            scope.stop()
            return 200, scope.state()
        if c == 'zero':
            want = m.get('axes') or list(scope.axes)
            if isinstance(want, str):
                want = [want]
            done = [k for k in want if k in scope.axes and scope.axes[k].zero()]
            return 200, dict(scope.state(), zeroed=done)
        if c == 'light':
            if not scope.light:
                return 409, {'error': 'no light set up (settings file: light)'}
            return 200, {'light': scope.light.set(m.get('level', 0))}
        if c in ('zoom', 'snap'):
            i = int(m.get('cam', 0))
            if not 0 <= i < len(app['cams']):
                return 404, {'error': 'no such camera'}
            cam = app['cams'][i]
            if c == 'zoom':
                return 200, {'zoom': cam.set_zoom(m.get('zoom', 1))}
            os.makedirs(app['cfg']['snap_dir'], exist_ok=True)
            name = time.strftime('snap-%Y%m%d-%H%M%S') + '-%d-%d%s' % (i, len(app['snaps']) + 1, '.png' if cam.kind == 'image/png' else '.jpg')
            cam.snap(os.path.join(app['cfg']['snap_dir'], name))
            app['snaps'].append(name)
            return 200, {'snap': name, 'count': len(app['snaps'])}
    except (TypeError, ValueError) as e:
        return 400, {'error': 'bad value: %s' % e}
    except RuntimeError as e:
        return 503, {'error': str(e)}
    return 400, {'error': 'unknown command'}


def make_app(cfg, key, fake=False, host='127.0.0.1', port=None, verbose=False, sim=False):
    """sim: the simulator (--sim): the real motor code on simulated pins, a simulated rig and camera."""
    if sim:
        cfg = sim_config(cfg)
    app = {'cfg': cfg, 'key': key, 'fake': fake, 'snaps': [], 'running': True, 'verbose': verbose, 'cams': [],
           'sent': 0, 'seen': 0.0, 'update_note': 'updates off', 'report': []}
    # the port first: a second copy of the helper stops here, before it can take a camera from the first (two copies on
    # Brian's Pi, 16 Dec 2026, gave "Cannot allocate memory" and "Input/output error")
    srv = ThreadingHTTPServer((host, cfg['port'] if port is None else port), make_handler(app))
    srv.daemon_threads = True
    app['server'] = srv
    if sim:
        slide = SimSlide()
        board = app['sim'] = SimBoard(cfg)
        was = sys.modules.get('gpiozero')
        sys.modules['gpiozero'] = board.gpiozero()  # only while the motors and light are made: nothing else sees it
        try:
            app['scope'] = Scope(cfg, False)
        finally:
            if was is None:
                del sys.modules['gpiozero']
            else:
                sys.modules['gpiozero'] = was
        app['cams'] = [SimCamera(board, slide), SimSideCamera(board)]
        for c in app['cams']:
            c.how = 'simulated'
            app['report'].append({'name': c.name, 'dev': '', 'how': 'simulated', 'ok': True, 'why': ''})
    else:
        app['scope'] = scope = Scope(cfg, fake)
        app['cams'] = open_cameras(cfg, fake, scope, app['report'], verbose)
    app['lcd'], app['lcd_note'] = None, 'off'
    if cfg.get('lcd') and not fake:
        try:
            app['lcd'] = Lcd(cfg['lcd'], SimI2c() if sim else None)
            app['lcd_note'] = 'on (0x%02x)' % app['lcd'].addr
        except Exception as e:
            a = cfg['lcd'].get('address', cfg['lcd'].get('addr', 0x27))
            app['lcd_note'] = 'FAILED: ' + lcd_error(e, int(a, 16) if isinstance(a, str) else int(a))
    return app


SITE = 'https://tbirdpower3000.github.io/GEO-VR/'


def show_qr(text, run=None):
    """The text as a QR code drawn in the terminal (through qrencode, if installed: sudo apt install -y qrencode), or None."""
    run = run or (lambda: subprocess.run(['qrencode', '-t', 'ansiutf8', '-m', '1', text], capture_output=True, text=True, timeout=5))
    try:
        r = run()
        return r.stdout.rstrip() if r.returncode == 0 and r.stdout.strip() else None
    except (OSError, subprocess.SubprocessError):
        return None


def tailnet_name():
    """This Pi's Tailscale name (like microscope.your-tailnet.ts.net), when Tailscale is on; else None."""
    import subprocess
    try:
        out = subprocess.run(['tailscale', 'status', '--json'], capture_output=True, text=True, timeout=5).stdout
        return (json.loads(out).get('Self') or {}).get('DNSName', '').rstrip('.') or None
    except Exception:
        return None


# ---------- the status line: what is worth knowing, every few seconds ----------
def read_cpu():
    """(busy, total) processor time since the Pi started, from /proc/stat; None elsewhere."""
    try:
        with open('/proc/stat') as f:
            v = [int(x) for x in f.readline().split()[1:]]
        idle = v[3] + (v[4] if len(v) > 4 else 0)
        return sum(v) - idle, sum(v)
    except (OSError, ValueError, IndexError):
        return None


def read_temp():
    """The processor's temperature in degrees C, or None."""
    try:
        with open('/sys/class/thermal/thermal_zone0/temp') as f:
            return int(f.read().strip()) / 1000.0
    except (OSError, ValueError):
        return None


def read_power(run=None):
    """The Pi's own power warning (vcgencmd get_throttled): 'OK', 'LOW NOW', 'dipped earlier', or None where there is no
    vcgencmd. A weak supply is a common cause of USB cameras giving "Input/output error"."""
    run = run or (lambda: subprocess.run(['vcgencmd', 'get_throttled'], capture_output=True, text=True, timeout=2).stdout)
    try:
        v = int(run().strip().split('=')[1], 16)
    except Exception:
        return None
    if v & 0x1:
        return 'LOW NOW (use the official 5.1 V 3 A supply)'
    if v & 0x4:
        return 'slowed down (too hot or low power)'
    if v & 0x10000:
        return 'dipped earlier'
    return 'OK'


def health(app, keep):
    """What the status line shows, as a dict (also GET /health). keep holds the last counts, to work out rates."""
    now, out = time.monotonic(), {'time': time.strftime('%H:%M:%S')}
    dt = max(0.001, now - keep.get('t', now - 1))
    cams = []
    for i, c in enumerate(app['cams']):
        last = keep.get('seq%d' % i, c.seq)
        cams.append({'n': i, 'name': c.name, 'fps': round((c.seq - last) / dt, 1) if 't' in keep else None,
                     'age_s': round(now - c.t_last, 1) if c.t_last else None})
        keep['seq%d' % i] = c.seq
    out['cams'] = cams
    sent = app.get('sent', 0)
    out['sent_fps'] = round((sent - keep.get('sent', sent)) / dt, 1) if 't' in keep else None
    keep['sent'] = sent
    out['watching'] = bool(app.get('seen')) and now - app['seen'] < 5
    cpu = read_cpu()
    if cpu and keep.get('cpu'):
        busy, total = cpu[0] - keep['cpu'][0], cpu[1] - keep['cpu'][1]
        out['cpu_pct'] = round(100.0 * busy / total) if total > 0 else None
    keep['cpu'] = cpu
    out['temp_c'] = read_temp()
    out['power'] = None if app.get('fake') or app.get('sim') else read_power()
    scope = app['scope']
    out['axes'] = {k: a.pos for k, a in scope.axes.items()}
    out['servo'] = [k for k, a in scope.axes.items() if a.conf.get('driver') == 'servo']
    out['light'] = scope.light.level if scope.light else None
    out['update'] = app.get('update_note', 'updates off')
    if app.get('sim'):
        out['sim'] = app['sim'].summary()
        if app.get('lcd'):
            out['sim']['screen'] = list(app['lcd'].bus.lines())
    keep['t'] = now
    return out


def status_line(h):
    """One line a person can read at a glance."""
    bits = [h['time']]
    for c in h['cams']:
        if c['age_s'] is None or c['age_s'] > 3:
            bits.append('cam%d NO PICTURE%s' % (c['n'], '' if c['age_s'] is None else ' (last %d s ago)' % c['age_s']))
        else:
            bits.append('cam%d %s fps' % (c['n'], '%g' % c['fps'] if c['fps'] is not None else '..'))
    if not h['cams']:
        bits.append('no camera')
    bits.append('phone: watching (%g pictures/s)' % (h['sent_fps'] or 0) if h['watching'] else 'phone: not connected')
    if h.get('cpu_pct') is not None:
        bits.append('CPU %d%%' % h['cpu_pct'])
    if h.get('temp_c') is not None:
        bits.append('%d\u00b0C%s' % (h['temp_c'], ' HOT' if h['temp_c'] >= 80 else ''))
    if h.get('power'):
        bits.append('power ' + h['power'])
    for k in ('y', 'x', 'focus'):
        if k in h['axes']:
            v = h['axes'][k]
            bits.append('%s %s' % (k.upper() if len(k) == 1 else k, ('%g\u00b0' % (v / 10.0)) if k in h['servo'] else '%d steps' % v))
    if h.get('light') is not None:
        bits.append('light %d%%' % round(h['light'] * 100))
    if h.get('sim'):
        sm = h['sim']
        bits.append('SIMULATOR: focus %d%% sharp%s' % (round(sm['sharp'] * 100), ''.join(
            '  %s SKIPPED %d steps at its end' % (k.upper() if len(k) == 1 else k, n) for k, n in sm['skipped'].items() if n)))
    bits.append('helper ' + h['update'])
    return '  '.join(bits)


def start_status(app, every_s):
    """Prints the status line every every_s seconds (and keeps the newest for GET /health)."""
    keep = {}
    app['health'] = health(app, keep)

    def run():
        while app['running']:
            time.sleep(every_s)
            try:
                app['health'] = health(app, keep)
                print(status_line(app['health']), flush=True)
            except Exception as e:  # the status line must never stop the helper
                if app['verbose']:
                    print('status line failed: %s' % e, file=sys.stderr)
    threading.Thread(target=run, daemon=True).start()


# ---------- keeping itself up to date from GitHub ----------
UPDATE_URL = 'https://raw.githubusercontent.com/tbirdpower3000/GEO-VR/%s/pi/geo_pi.py'


def newer_helper(branch, mine, fetch=None, say=None):
    """The helper on GitHub's branch, if it differs from this one (bytes) and looks whole: it compiles and is this
    helper. None when it is the same, cannot be fetched, or looks wrong."""
    say = say or (lambda m: print(m, file=sys.stderr))
    if fetch is None:
        import urllib.request

        def fetch(url):
            with urllib.request.urlopen(url + '?t=%d' % int(time.time()), timeout=20) as r:
                return r.read()
    try:
        new = fetch(UPDATE_URL % branch)
    except Exception as e:
        say('update check failed: %s' % e)
        return None
    # (a helper without this updater is an older one, e.g. main before it had this: never go back to it)
    if not new or new == mine or b'GEO-VR microscope helper' not in new or b'def main(' not in new or b'def start_updater(' not in new:
        return None
    try:
        compile(new, 'geo_pi.py', 'exec')
    except SyntaxError as e:
        say('the helper on GitHub does not compile (%s): not updating' % e)
        return None
    return new


def start_updater(app, path, branch, every_s):
    """A loop that checks GitHub every every_s seconds; on a newer helper it saves it (the old one as .old) and stops
    the server once nothing moves, so main() restarts with the new file."""
    def run():
        time.sleep(min(15, every_s))
        while app['running']:
            try:
                with open(path, 'rb') as f:
                    mine = f.read()
                notes = []
                new = newer_helper(branch, mine, say=notes.append)
                stamp = time.strftime('%H:%M')
                if notes:
                    note = 'not updated: ' + ('no internet' if 'update check failed' in notes[0] else 'the new one is broken') + ' (%s)' % stamp
                    if app.get('verbose') or not app.get('update_note', '').startswith('not updated'):
                        print('Update check: %s' % notes[0], file=sys.stderr)
                    app['update_note'] = note
                elif not new:
                    app['update_note'] = 'up to date (checked %s)' % stamp
                if new:
                    with open(path + '.new', 'wb') as f:
                        f.write(new)
                    os.replace(path, path + '.old')
                    os.replace(path + '.new', path)
                    print('A newer helper is on GitHub (%s): saved; restarting when no motor is moving.' % branch, flush=True)
                    while app['running'] and app['scope'].state().get('moving'):
                        time.sleep(0.5)
                    app['update'] = True
                    app['server'].shutdown()
                    return
            except Exception as e:
                app['update_note'] = 'not updated: %s' % e
                print('update check failed: %s' % e, file=sys.stderr)
            time.sleep(every_s)
    threading.Thread(target=run, daemon=True).start()


def main(argv=None):
    ap = argparse.ArgumentParser(description='GEO-VR microscope helper (docs/PI-MICROSCOPE.md)')
    ap.add_argument('--config', default=os.path.join(HOME, 'config.json'), help='settings file (JSON)')
    ap.add_argument('--fake', action='store_true', help='a made-up microscope: no camera or motors needed')
    ap.add_argument('--sim', action='store_true', help='the simulator: the helper\'s own motor code on simulated pins, a simulated '
                    'rig and camera (no Pi needed; Brian\'s wiring unless the settings file says otherwise)')
    ap.add_argument('--lan', action='store_true', help='also listen on the home network (plain http: for a first look only)')
    ap.add_argument('--port', type=int, help='port (default 8765)')
    ap.add_argument('--key', help='use this key instead of the saved one (for tests)')
    ap.add_argument('--origin', action='append', help='another page allowed to use it (for tests: http://localhost:PORT)')
    ap.add_argument('--verbose', action='store_true', help='show every step and the camera libraries\' own messages')
    ap.add_argument('--status', type=float, help='seconds between status lines (default 5; 0: none)')
    ap.add_argument('--pins', action='store_true', help='print every GPIO pin: in use or not, high (3.3 V) or low (0 V); then stop')
    ap.add_argument('--branch', help='keep up to date from this GitHub branch instead of main')
    ap.add_argument('--no-update', action='store_true', help='do not check GitHub for a newer helper')
    a = ap.parse_args(argv)
    cfg = load_config(a.config)
    if a.pins:
        return print_pins(read_pins(sim_config(cfg), sim=SimBoard(sim_config(cfg))) if a.sim else read_pins(cfg, a.fake))
    if a.origin:
        cfg['allow_origins'] = list(cfg['allow_origins']) + a.origin
    key = load_key(os.path.join(HOME, 'key'), a.key)
    if not a.verbose:  # the camera libraries' own notes (INFO, WARN) hide what matters: errors only, unless --verbose
        os.environ.setdefault('LIBCAMERA_LOG_LEVELS', '*:ERROR')
        os.environ.setdefault('OPENCV_LOG_LEVEL', 'ERROR')
        import logging
        logging.getLogger('picamera2').setLevel(logging.ERROR)
    try:
        app = make_app(cfg, key, a.fake, '0.0.0.0' if a.lan else '127.0.0.1', a.port, a.verbose, sim=a.sim)
        cfg = app['cfg']
    except OSError as e:
        if e.errno in (98, 48, 10048):  # address in use (Linux, Mac, Windows)
            print('The helper is already running (port %d is taken), so this copy stops here.' % (a.port or cfg['port']))
            print('To start it fresh, stop every copy first:  pkill -f geo_pi.py   then run this again.')
            return 1
        raise
    port = app['server'].server_address[1]
    s = app['scope']
    print('GEO-VR microscope helper %s: %s, %d camera(s), focus %s, stage %s, light %s' % (
        VERSION, cfg['name'], len(app['cams']), 'on' if 'focus' in s.axes else 'off',
        'on' if 'x' in s.axes or 'y' in s.axes else 'off', 'on' if s.light else 'off'))
    print(camera_summary(app['report'], app['cams'], cfg['camera']['size']))
    if cfg.get('lcd'):
        print('Status screen: %s' % app['lcd_note'])
    print('Listening on %s port %d. Key: %s' % ('the home network' if a.lan else 'this computer only' if a.sim else 'this Pi only', port, key))
    name = None if a.sim else tailnet_name()
    if a.sim:
        print('SIMULATOR: no Pi, camera or motors. The helper\'s own motor code drives simulated pins; the picture comes')
        print('from where the simulated rig really is. On this computer, open the drive page:')
        print('  %sscope.html#scope=http://127.0.0.1:%d&k=%s' % (SITE, port, key), flush=True)
    elif name:
        link = '%s#scope=https://%s&k=%s' % (SITE, name, key)
        print('Open this link once on the phone (Safari) to set GEO-VR up: %s' % link)
        print('On a computer, the drive page:  %sscope.html#scope=https://%s&k=%s' % (SITE, name, key))
        qr = show_qr(link)  # (Brian, 16 Dec 2026: "can we make it easier to put the code from the pi in")
        if qr:
            print('Or point the iPhone camera at this code:')
            print(qr)
        print('(It works once  sudo tailscale serve --bg %d  has been run on this Pi; in the iPhone app, type the address' % port)
        print('https://%s and the key in Settings, Microscope instead.)' % name, flush=True)
    else:
        print('Reach it from your phone: install Tailscale here, run  sudo tailscale serve --bg %d  once, then put the' % port)
        print('https address it prints and the key above into GEO-VR, Settings, Microscope.', flush=True)
    up = dict(cfg.get('update') or {})
    if a.branch:
        up['branch'] = a.branch
    every = 0 if (a.no_update or a.fake or a.sim) else float(up.get('every_s') or 0)
    me = os.path.abspath(__file__)
    if every > 0:
        print('Checks GitHub (%s) for a newer helper every %d s.' % (up.get('branch', 'main'), every), flush=True)
        app['update_note'] = 'checking...'
        start_updater(app, me, up.get('branch', 'main'), every)
    st = float(cfg.get('status_every_s', 5) if a.status is None else a.status)
    if st > 0:
        print('A status line follows every %g s (time, pictures a second for each camera, the phone, processor, power,' % st)
        print('motors, updates).', flush=True)
        start_status(app, st)
    if app['lcd']:
        start_lcd(app)
    try:
        app['server'].serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        app['running'] = False
        s.stop()
        for c in app['cams']:
            c.close()
        app['server'].server_close()
    if app.get('update'):
        print('Restarting with the new helper...', flush=True)
        time.sleep(1)  # (cameras let go)
        os.execv(sys.executable, [sys.executable, me] + list(sys.argv[1:] if argv is None else argv))


if __name__ == '__main__':
    sys.exit(main() or 0)
