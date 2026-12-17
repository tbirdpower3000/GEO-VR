#!/usr/bin/env python3
"""Checks for the microscope helper (pi/geo_pi.py), with its made-up microscope (--fake) and its simulator (--sim): no Pi,
camera or motors.
They show the key is needed, only GEO-VR's page may use it, pictures come and are new, focus and the stage move and stop
on their own when commands stop, the light, zoom and snapshots work. Not that a real Pi camera or motor works.
    python3 pi/test_geo_pi.py
"""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geo_pi  # noqa: E402

KEY = 'test-key-0123456789abcdef'
ORIGIN = 'https://tbirdpower3000.github.io'


class Scope(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cfg = geo_pi.load_config(None)
        cfg['snap_dir'] = os.path.join(cls.tmp, 'snaps')
        cls.app = geo_pi.make_app(cfg, KEY, fake=True, port=0)
        threading.Thread(target=cls.app['server'].serve_forever, daemon=True).start()
        cls.base = 'http://127.0.0.1:%d' % cls.app['server'].server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.app['running'] = False
        cls.app['server'].shutdown()

    def ask(self, path, body=None, key=KEY, origin=ORIGIN):
        h = {'Origin': origin} if origin else {}
        if key:
            h['X-Geo-Key'] = key
        data = None
        if body is not None:
            data, h['Content-Type'] = json.dumps(body).encode(), 'application/json'
        r = urllib.request.Request(self.base + path, data=data, headers=h)
        try:
            with urllib.request.urlopen(r, timeout=5) as res:
                return res.status, res.read(), dict(res.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read(), dict(e.headers)

    def test_key_needed(self):
        t = time.monotonic()
        self.assertEqual(self.ask('/info', key=None)[0], 401)
        self.assertEqual(self.ask('/info', key='wrong')[0], 401)
        self.assertGreater(time.monotonic() - t, 1.8, 'a wrong key waits a second')

    def test_other_pages_refused(self):
        self.assertEqual(self.ask('/info', origin='https://example.com')[0], 403)

    def test_info(self):
        code, body, h = self.ask('/info')
        info = json.loads(body)
        self.assertEqual(code, 200)
        self.assertEqual(h.get('Access-Control-Allow-Origin'), ORIGIN)
        self.assertEqual(len(info['cams']), 2)
        self.assertTrue(info['focus'] and info['y'] and info['light'])
        self.assertFalse(info['x'], 'the made-up microscope is Brian\'s build: focus and Y, no X')

    def test_pictures_are_new(self):
        code, body, h = self.ask('/cam/0/frame')
        self.assertEqual(code, 200)
        self.assertTrue(body.startswith(b'\x89PNG'))
        seq = int(h['X-Seq'])
        code, body2, h2 = self.ask('/cam/0/frame?after=%d' % seq)
        self.assertGreater(int(h2['X-Seq']), seq)
        self.assertEqual(self.ask('/cam/7/frame')[0], 404)

    def test_move_and_deadman(self):
        s0 = json.loads(self.ask('/state')[1])
        self.ask('/cmd', {'cmd': 'move', 'y': 1, 'focus': -1, 'x': 1})
        time.sleep(0.3)
        mid = json.loads(self.ask('/state')[1])
        self.assertGreater(mid['y'], s0['y'])
        self.assertIsNone(mid['x'])
        self.assertLess(mid['focus'], s0['focus'])
        time.sleep(DEAD := geo_pi.DEADMAN_S + 0.3)
        a = json.loads(self.ask('/state')[1])
        time.sleep(0.3)
        b = json.loads(self.ask('/state')[1])
        self.assertEqual(a['y'], b['y'], 'the stage stopped on its own %.1f s after the last command' % DEAD)
        self.assertEqual(b['moving'], {})

    def test_limits(self):
        ax = self.app['scope'].axes['focus']
        ax.pos = ax.limit - 2
        self.ask('/cmd', {'cmd': 'move', 'focus': 1})
        time.sleep(0.2)
        self.assertLessEqual(ax.pos, ax.limit)
        self.ask('/cmd', {'cmd': 'stop'})
        ax.pos = 0

    def test_zero_counts_from_here_without_moving(self):
        # Brian, 17 Dec 2026: "can we reset the counter to zero"
        y = self.app['scope'].axes['y']
        y.pos = 1998
        code, body, _ = self.ask('/cmd', {'cmd': 'zero'})
        a = json.loads(body)
        self.assertEqual(code, 200)
        self.assertEqual(a['y'], 0)
        self.assertIn('y', a['zeroed'])
        self.assertEqual(a['moving'], {})
        self.ask('/cmd', {'cmd': 'move', 'y': 1})
        time.sleep(0.2)
        self.ask('/cmd', {'cmd': 'stop'})
        self.assertGreater(y.pos, 0, 'it counts on from the new 0')
        y.pos = 500
        a = json.loads(self.ask('/cmd', {'cmd': 'zero', 'axes': ['focus']})[1])
        self.assertEqual(a['zeroed'], ['focus'])
        self.assertEqual(a['y'], 500, 'only the motor asked for')
        y.pos = 0
        servo = geo_pi.Stepper('focus', {'driver': 'servo', 'pin': 18, 'limit': 600}, True)
        servo.pos = 120
        self.assertFalse(servo.zero(), 'a servo counts from its middle')
        self.assertEqual(servo.pos, 120)

    def test_servo_focus_stays_in_its_half_turn(self):
        # Brian's SG90 for the focus: a step is a tenth of a degree, never past 90 degrees either way
        ax = geo_pi.Stepper('focus', {'driver': 'servo', 'pin': 18, 'limit': 5000}, True)
        self.assertEqual(ax.limit, 900)

    def test_finds_the_usb_microscope_by_itself(self):
        # Brian's Pi 4 (16 Dec 2026): video0/1 the ribbon-camera port, video2 the DM2 ("GENERAL - UVC"), video3 its data-only twin
        with tempfile.TemporaryDirectory() as t:
            sysfs, devs = os.path.join(t, 'class'), os.path.join(t, 'devices')
            os.makedirs(sysfs)
            for n, where, index, name in [(0, 'platform/fe801000.csi', 0, 'unicam-image'), (1, 'platform/fe801000.csi', 1, 'unicam-embedded'),
                                          (2, 'platform/usb/1-1.2', 0, 'GENERAL - UVC : GENERAL - UVC'), (3, 'platform/usb/1-1.2', 1, 'GENERAL - UVC : GENERAL - UVC'),
                                          (19, 'platform/rpi-hevc-dec', 0, 'rpi-hevc-dec')]:
                d, dev = os.path.join(sysfs, 'video%d' % n), os.path.join(devs, where)
                os.makedirs(d)
                os.makedirs(dev, exist_ok=True)
                os.symlink(dev, os.path.join(d, 'device'))
                open(os.path.join(d, 'index'), 'w').write('%d\n' % index)
                open(os.path.join(d, 'name'), 'w').write(name + '\n')
            if sys.platform.startswith('linux'):
                self.assertEqual([n for n, _ in geo_pi.usb_cameras_linux(root=sysfs)], [2])
                self.assertEqual(geo_pi.usb_cameras_linux('general', root=sysfs)[0][0], 2)
                self.assertEqual(geo_pi.usb_cameras_linux('brio', root=sysfs), [])
            self.assertIsNone(geo_pi.usb_cameras_linux(root=os.path.join(t, 'nothing')))

    def test_pins_read_and_shown(self):
        # Brian (16 Dec 2026): "read what pins are being utlized ... and can we get voltages"
        sample = """ 2: ip    pu | hi // GPIO2 = input
17: op dh pd | hi // GPIO17 = output
18: a5    pd | lo // GPIO18 = PWM0_0
27: op dl pd | lo // GPIO27 = output
"""
        g = geo_pi.parse_pinctrl(sample)
        self.assertEqual(g[17], {'mode': 'output', 'pull': 'down', 'high': True, 'func': 'output'})
        self.assertEqual(g[18]['mode'], 'alt 5')
        self.assertFalse(g[27]['high'])
        old = geo_pi.parse_pinctrl('GPIO 17: level=1 fsel=1 func=OUTPUT pull=DOWN')
        self.assertEqual((old[17]['mode'], old[17]['high']), ('output', True))
        cfg = {'focus': {'driver': 'servo', 'pin': 18}, 'y': {'driver': 'stepdir', 'step': 17, 'dir': 27, 'enable': 22}, 'light': {'pin': 13}}
        info = geo_pi.read_pins(cfg, run=lambda cmd: sample if cmd[0] == 'pinctrl' else '')
        by = {r['pin']: r for r in info['pins']}
        self.assertEqual(len(info['pins']), 40)
        self.assertEqual(info['source'], 'pinctrl')
        self.assertEqual((by[11]['gpio'], by[11]['used'], by[11]['volts']), (17, 'y step', 3.3))
        self.assertEqual((by[12]['gpio'], by[12]['used'], by[12]['volts']), (18, 'focus servo', 0.0))
        self.assertEqual(by[33]['used'], 'light')
        self.assertEqual((by[1]['power'], by[2]['volts'], by[6]['power']), ('3V3', 5.0, 'GND'))
        st, body, _ = self.ask('/pins')
        self.assertEqual(st, 200)
        self.assertEqual(len(json.loads(body)['pins']), 40)
        self.assertEqual(self.ask('/pins', key=None)[0], 401)

    def test_update_from_github_only_when_newer_and_whole(self):
        # Brian (16 Dec 2026): "a loop in the code that automatically checks my git hub ... so it can do auto updates"
        mine = open(geo_pi.__file__, 'rb').read()
        newer = mine + b'\n# a later version\n'
        asked = []
        self.assertEqual(geo_pi.newer_helper('main', mine, lambda u: (asked.append(u), newer)[1]), newer)
        self.assertIn('/GEO-VR/main/pi/geo_pi.py', asked[0])
        self.assertIsNone(geo_pi.newer_helper('main', mine, lambda u: mine), 'the same file: no update')
        self.assertIsNone(geo_pi.newer_helper('main', mine, lambda u: newer + b'def broken(:\n'), 'a file that does not compile')
        self.assertIsNone(geo_pi.newer_helper('main', mine, lambda u: b'<html>404</html>'), 'not the helper')
        older = mine.replace(b'def start_updater(', b'def something_else(')
        self.assertIsNone(geo_pi.newer_helper('main', mine, lambda u: older), 'a helper without the updater is older: no going back')

        def down(u):
            raise OSError('no network')
        self.assertIsNone(geo_pi.newer_helper('main', mine, down), 'no network: keeps running')

    def test_ffmpeg_pictures_are_split_whole(self):
        # the DM2 on Brian's Pi is read through ffmpeg (OpenCV cannot open it): its MJPEG stream is cut into pictures
        import io
        pics = [b'\xff\xd8\xff\xe0' + bytes([n]) * (5000 + n) + b'\xff\xd9' for n in range(4)]
        cam = geo_pi.FfmpegCamera.__new__(geo_pi.FfmpegCamera)
        geo_pi.Camera.__init__(cam, 'test')
        cam.on = True
        stream = b''.join(pics)

        class Proc:
            stdout = io.BufferedReader(io.BytesIO(stream), buffer_size=777)
        cam.proc = Proc()
        got = []
        cam.put = got.append
        cam.run()
        self.assertEqual(got, pics[:3], 'each whole picture, in order (the last one waits for the next start mark)')

    def test_readable_camera_lines_and_status(self):
        # Brian, 16 Dec 2026: "better telemetry I can actually read and would be relevant"
        self.assertIn('USB error', geo_pi.plain_reason([RuntimeError('USB camera 2 did not open'), RuntimeError('no picture through ffmpeg either: /dev/video2: Input/output error')]))
        self.assertIn('another copy of the helper', geo_pi.plain_reason([OSError(12, 'Cannot allocate memory')]))
        self.assertIn('another program has it', geo_pi.plain_reason([OSError(16, 'Device or resource busy')]))
        lines = geo_pi.camera_summary([{'name': 'GENERAL - UVC', 'dev': '/dev/video2', 'how': 'V4L2', 'ok': True, 'why': ''},
                                       {'name': 'imx708 (Pi camera)', 'dev': 'ribbon', 'how': 'libcamera', 'ok': False, 'why': 'out of camera memory'}],
                                      self.app['cams'], [1280, 720])
        self.assertRegex(lines, r'Camera 0 +GENERAL - UVC +/dev/video2 .*via V4L2 +OK')
        self.assertRegex(lines, r'Camera - +imx708 .*FAILED: out of camera memory')
        keep = {}
        geo_pi.health(self.app, keep)
        time.sleep(0.6)
        h = json.loads(self.ask('/health')[1])
        self.assertEqual(len(h['cams']), 2)
        h = geo_pi.health(self.app, keep)
        self.assertGreater(h['cams'][0]['fps'], 3, 'pictures a second, measured')
        line = geo_pi.status_line(h)
        self.assertRegex(line, r'^\d\d:\d\d:\d\d  cam0 [\d.]+ fps  cam1 [\d.]+ fps  phone: ')
        self.assertRegex(line, r'Y -?\d+ steps  focus -?\d+ steps  light \d+%  helper ')
        self.assertIn('NO PICTURE', geo_pi.status_line(dict(h, cams=[{'n': 0, 'fps': 0, 'age_s': 9}])))
        self.assertEqual(geo_pi.read_power(lambda: 'throttled=0x50005\n')[:7], 'LOW NOW')
        self.assertEqual(geo_pi.read_power(lambda: 'throttled=0x0\n'), 'OK')

    def test_qr_code_for_the_phone(self):
        # Brian, 16 Dec 2026: "can we make it easier to put the code from the pi in"
        class Done:
            returncode, stdout = 0, '\u2588\u2588 \u2588\n'
        self.assertEqual(geo_pi.show_qr('https://x#scope=a&k=b', lambda: Done()), '\u2588\u2588 \u2588')

        def missing():
            raise OSError('no qrencode')
        self.assertIsNone(geo_pi.show_qr('x', missing), 'no qrencode: the link alone')

    def test_a_second_copy_stops_before_taking_a_camera(self):
        port = self.app['server'].server_address[1]
        with self.assertRaises(OSError):
            geo_pi.make_app(geo_pi.load_config(None), KEY, fake=True, port=port)

    def test_light_zoom_snap(self):
        self.assertEqual(json.loads(self.ask('/cmd', {'cmd': 'light', 'level': 0.25})[1])['light'], 0.25)
        self.assertEqual(json.loads(self.ask('/cmd', {'cmd': 'zoom', 'cam': 0, 'zoom': 20})[1])['zoom'], 8.0)
        self.ask('/cmd', {'cmd': 'zoom', 'cam': 0, 'zoom': 1})
        code, body, _ = self.ask('/cmd', {'cmd': 'snap', 'cam': 0})
        name = json.loads(body)['snap']
        self.assertEqual(code, 200)
        self.assertTrue(os.path.exists(os.path.join(self.app['cfg']['snap_dir'], name)))
        self.assertEqual(self.ask('/snap/' + name)[0], 200)
        self.assertEqual(self.ask('/snap/..%2fkey')[0], 404)

    def test_unknown_refused(self):
        self.assertEqual(self.ask('/cmd', {'cmd': 'shell', 'run': 'ls'})[0], 400)
        self.assertEqual(self.ask('/cmd', {'cmd': 'light', 'level': 'bright'})[0], 400)

    def test_preflight(self):
        r = urllib.request.Request(self.base + '/cmd', method='OPTIONS', headers={'Origin': ORIGIN, 'Access-Control-Request-Method': 'POST'})
        with urllib.request.urlopen(r, timeout=5) as res:
            self.assertEqual(res.status, 204)
            self.assertIn('X-Geo-Key', res.headers['Access-Control-Allow-Headers'])

    def test_key_file_private(self):
        p = os.path.join(self.tmp, 'k', 'key')
        k = geo_pi.load_key(p)
        self.assertGreaterEqual(len(k), 24)
        self.assertEqual(geo_pi.load_key(p), k)
        self.assertEqual(os.stat(p).st_mode & 0o077, 0)


class Simulator(unittest.TestCase):
    """--sim (Brian, 16 Dec 2026: "a simulator that can run the code of the microscope so we could test features"): the
    helper's own motor code on simulated pins; the rig is counted from the pins, not from the helper's own numbers."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cfg = geo_pi.load_config(None)
        cfg['snap_dir'] = os.path.join(cls.tmp, 'snaps')
        cls.app = geo_pi.make_app(cfg, KEY, port=0, sim=True)
        threading.Thread(target=cls.app['server'].serve_forever, daemon=True).start()
        cls.base = 'http://127.0.0.1:%d' % cls.app['server'].server_address[1]
        cls.board, cls.scope = cls.app['sim'], cls.app['scope']

    @classmethod
    def tearDownClass(cls):
        cls.app['running'] = False
        cls.app['server'].shutdown()
        for c in cls.app['cams']:
            c.close()

    ask = Scope.ask

    def hold(self, axis, rate, secs):
        """Hold a button on the page: a move command every 0.2 s, then wait for the motor to stop on its own."""
        end = time.monotonic() + secs
        while time.monotonic() < end:
            self.assertEqual(self.ask('/cmd', {'cmd': 'move', axis: rate})[0], 200)
            time.sleep(0.2)
        time.sleep(geo_pi.DEADMAN_S + 0.2)

    def test_brians_rig_without_a_pi(self):
        st, body, _ = self.ask('/info')
        info = json.loads(body)
        self.assertEqual(st, 200)
        self.assertEqual(len(info['cams']), 2)
        self.assertEqual(self.app['cfg']['y']['step'], 19)
        self.assertEqual(self.app['cfg']['focus']['driver'], 'uln2003')  # (17 Dec: the 28BYJ-48 took over from the servo)
        self.assertEqual(self.app['cfg']['focus']['pins'], [5, 6, 16, 20])
        self.assertIsNone(sys.modules.get('gpiozero'))  # the stand-in library is gone once the motors are made

    def test_y_stage_moves_by_step_pulses_and_the_slide_follows(self):
        cam, y = self.app['cams'][0], self.scope.axes['y']
        before, pulses = cam.rows()[3:], self.board.pulses
        self.hold('y', 1, 0.6)
        self.assertGreater(y.pos, 100)
        self.assertEqual(self.board.pos['y'], y.pos)  # every step the helper counted reached the pins as a pulse
        self.assertEqual(self.board.pulses - pulses, abs(y.pos))
        self.assertNotEqual(cam.rows()[3:], before)
        self.hold('y', -1, 0.6)
        self.assertEqual(self.board.pos['y'], y.pos)

    def test_focus_motor_sharpens_and_softens_the_picture(self):
        cam, f, b = self.app['cams'][0], self.scope.axes['focus'], self.board

        def contrast():
            px = b''.join(bytes(r[200:800]) for r in cam.rows()[60:180])
            return max(px) - min(px)
        f.pos = b.pos['focus'] = b.sharp_at
        self.assertEqual(b.sharpness(), 1.0)
        sharp = contrast()
        f.pos = b.pos['focus'] = b.sharp_at - 9 * b.focus_unit // 4  # (the 28BYJ-48 is slow: start part of the way off)
        self.hold('focus', -1, 0.8)
        self.assertEqual(b.pos['focus'], f.pos)  # every coil step the helper counted reached the pins
        self.assertLess(b.sharpness(), 0.5)
        self.assertLess(contrast(), sharp)
        f.pos = b.pos['focus'] = 0

    def test_limits_keep_the_stage_off_its_ends(self):
        y, b = self.scope.axes['y'], self.board
        y.pos = b.pos['y'] = y.limit - 30
        self.hold('y', 1, 0.4)
        self.assertEqual(y.pos, y.limit)
        self.assertEqual(b.skipped['y'], 0)
        b.pos['y'] = b.travel['y']
        b._move('y', 1)  # past the end (no limit in the settings would do this): the stage stays, the motor skips
        self.assertEqual(b.skipped['y'], 1)
        self.assertIn('SKIPPED', geo_pi.status_line(geo_pi.health(self.app, {})))
        b.skipped['y'] = 0
        y.pos = b.pos['y'] = 0

    def test_pins_read_like_the_pi(self):
        st, body, _ = self.ask('/pins')
        info = json.loads(body)
        self.assertEqual(info['source'], 'simulated pins')
        by = {r['gpio']: r for r in info['pins'] if 'gpio' in r}
        self.assertEqual(by[19]['used'], 'y step')
        self.assertEqual(by[26]['used'], 'y dir')
        self.assertEqual(by[5]['used'], 'focus coil 1')
        self.assertEqual(by[20]['used'], 'focus coil 4')
        self.assertEqual(by[13]['mode'], 'output')
        self.assertTrue(by[13]['high'])  # the light, on at 70%
        self.assertEqual(by[4]['mode'], 'input')

    def test_light_dims_the_picture(self):
        cam = self.app['cams'][0]
        bright = sum(cam.rows()[120])
        self.ask('/cmd', {'cmd': 'light', 'level': 0.1})
        self.assertLess(sum(cam.rows()[120]), bright)
        self.ask('/cmd', {'cmd': 'light', 'level': 0.7})

    def test_status_says_simulator(self):
        line = geo_pi.status_line(geo_pi.health(self.app, {}))
        self.assertIn('SIMULATOR', line)
        self.assertNotIn('power', line)

    def test_status_screen_through_its_own_driver(self):
        # Brian's 16x2 LCD with an I2C board (16 Dec 2026: "can we add this in"): the simulator's screen reads back the
        # bytes the real driver sends
        app, scr = self.app, self.app['lcd']
        self.assertEqual(app['lcd_note'], 'on (0x27)')
        y, f = self.scope.axes['y'], self.scope.axes['focus']
        y.pos, f.pos = 1234, 2048
        scr.show(*geo_pi.lcd_lines(app))
        l1, l2 = scr.bus.lines()
        self.assertEqual(l1, 'Y  1234 F  2048 ')
        self.assertTrue(l2.startswith('cam ok SIM'))
        self.assertTrue(scr.bus.light)
        scr.show('hello', 'world')
        self.assertEqual(scr.bus.lines(), ('hello'.ljust(16), 'world'.ljust(16)))
        y.pos = f.pos = 0
        by = {r['gpio']: r for r in json.loads(self.ask('/pins')[1])['pins'] if 'gpio' in r}
        self.assertEqual(by[2]['used'], 'screen SDA')

    def test_zero_leaves_the_rig_where_it_is(self):
        # the Zero button (17 Dec): the helper counts from 0 again, the simulated stage has not moved, and moves go on
        # counting from there
        y, b, cam = self.scope.axes['y'], self.board, self.app['cams'][0]
        self.hold('y', 1, 0.4)
        where, view = b.pos['y'], cam.rows()[3:]
        self.assertGreater(where, 50)
        a = json.loads(self.ask('/cmd', {'cmd': 'zero'})[1])
        self.assertEqual((a['y'], a['focus']), (0, 0))
        self.assertEqual(b.pos['y'], where)
        self.assertEqual(cam.rows()[3:], view)
        self.hold('y', -1, 0.3)
        self.assertEqual(b.pos['y'] - where, y.pos)
        self.hold('y', -1, 0.0)
        y.pos = b.pos['y'] = 0

    def test_screen_faults_in_plain_words(self):
        self.assertIn('raspi-config', geo_pi.lcd_error(FileNotFoundError(2, 'No such file'), 0x27))
        self.assertIn('0x3f', geo_pi.lcd_error(OSError(121, 'Remote I/O error'), 0x3f))
        self.assertIn('i2cdetect', geo_pi.lcd_error(OSError(121, 'Remote I/O error'), 0x3f))

    def test_other_drivers_on_simulated_pins(self):
        # a 28BYJ-48 on its 4-pin board, and a NEMA 17 board with an enable pin: same code as on the Pi
        b = geo_pi.SimBoard({'y': {'driver': 'uln2003', 'pins': [5, 6, 16, 20], 'limit': 4000}})
        was = sys.modules.get('gpiozero')
        sys.modules['gpiozero'] = b.gpiozero()
        try:
            ax = geo_pi.Stepper('y', {'driver': 'uln2003', 'pins': [5, 6, 16, 20], 'max_rate': 400, 'limit': 4000}, False)
        finally:
            sys.modules.pop('gpiozero')
            if was is not None:
                sys.modules['gpiozero'] = was
        ax.drive(1)
        time.sleep(0.3)
        ax.drive(-1)
        time.sleep(0.15)
        ax.stop()
        time.sleep(0.05)
        self.assertGreater(abs(ax.pos), 5)
        self.assertEqual(b.pos['y'], ax.pos)
        e = geo_pi.SimBoard({'y': {'driver': 'stepdir', 'step': 19, 'dir': 26, 'enable': 22}})
        e.set(22, 1)  # EN high: the driver board is off
        e.set(19, 1)
        e.set(19, 0)
        self.assertEqual(e.pos['y'], 0)
        e.set(22, 0)
        e.set(26, 1)
        e.set(19, 1)
        self.assertEqual(e.pos['y'], 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
