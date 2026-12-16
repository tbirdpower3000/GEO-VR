// (0.11.25) The Pi microscope. Brian, 15 Dec 2026: view a Raspberry Pi's camera and control it, "for my microscope
// build" (a DM2 handheld digital microscope; motors on its focus and a Y stage). The Pi's own helper (pi/geo_pi.py) runs
// here as its made-up microscope (--fake: no camera or motors), with a made-up controller. It shows the page reaches it
// with the key, opens from the Tools wheel (LB, Look, Microscope), its pictures reach the view, the sticks drive focus
// and Y and stop when let go, A saves a snapshot on the Pi, the D-pad sets the light and the camera, the left stick does
// not walk you meanwhile, B closes it and stops the motors, the report's line, and the link the Pi prints fills in
// Settings. Not that a real Pi, camera or motor works, nor anything over Tailscale.
// Needs Python 3 (python3 or python); where there is none, it says SKIP and checks nothing.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, root }) => {
  const { spawn, spawnSync } = require('child_process'), os = require('os'), fs = require('fs'), net = require('net');
  const py = ['python3', 'python'].find((p) => { try { return spawnSync(p, ['--version']).status === 0; } catch (e) { return false; } });
  if (!py) { console.log('SKIP the microscope checks: no Python 3 on this machine (pi/geo_pi.py needs it)'); return; }
  const piPort = await new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const KEY = 'quick-check-key-0123456789', home = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-pi-')), base = 'http://127.0.0.1:' + piPort;
  const pi = spawn(py, [path.join(root, 'pi', 'geo_pi.py'), '--fake', '--port', String(piPort), '--key', KEY, '--origin', 'http://localhost:' + port], { env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: ['ignore', 'pipe', 'pipe'] });
  let piOut = ''; pi.stdout.on('data', (d) => { piOut += d; }); pi.stderr.on('data', (d) => { piOut += d; });
  const ask = async (p, body) => { const r = await fetch(base + p, body ? { method: 'POST', headers: { 'X-Geo-Key': KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { 'X-Geo-Key': KEY } }); return r.json(); };
  try {
    let info = null; for (let i = 0; i < 50 && !info; i++) { try { info = await ask('/info'); } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
    ok(info && info.fake && info.cams.length === 2 && info.focus && info.y && !info.x && info.light, 'the Pi helper starts as the made-up microscope: 2 cameras, focus and Y motors, no X, a light (' + JSON.stringify(info) + (info ? '' : piOut) + ')');
    if (!info) return;
    const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pg.addInitScript(([url, key]) => { window.__pad = { id: 'Xbox Wireless Controller (test)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad];
      try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoScope', JSON.stringify({ url, key })); } catch (e) {} }, [base, KEY]);
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
    ok(await pg.evaluate(() => { const a = document.getElementById('scopeTop'); return !!a && a.getAttribute('href') === 'scope.html' && a.textContent.trim() === 'Microscope'; }), 'the start page links straight to the Microscope drive page (Brian, 16 Dec: easier to get to from the GitHub page)');
    await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0 && window.geoVR.scope, null, { timeout: 30000 });
    const btn = async (i) => { await pg.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await pg.waitForTimeout(150); await pg.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await pg.waitForTimeout(150); };
    const stick = (ax) => pg.evaluate((a) => { window.__pad.axes = a; }, ax);
    const S = () => pg.evaluate(() => ({ page: window.geoVR.scope(), view: window.geoVR.last().scope, spot: window.geoVR.last().spot }));
    // LB, Look (D-pad down), A, Microscope (the last of five: D-pad left), A
    const tools = await pg.evaluate(async () => { const m = await import('./src/padmap.js'); return m.groupTools('look').map((t) => t.id); });
    ok(tools[tools.length - 1] === 'scope' && tools.length <= 6, 'Microscope is in the Tools wheel, on the Look page (' + tools.join(', ') + ')');
    await btn(4); await btn(13); await btn(0); await btn(14); await btn(0);
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.scope && l.scope.shown > 5; }, null, { timeout: 15000 }).catch(() => {});
    let s = await S();
    ok(s.page.on && s.view.on && s.view.shown > 5 && s.view.w === 320 && s.view.h === 240 && s.view.cams === 2, 'LB, Look, Microscope opens it: the microscope\'s pictures reach the view, 320 x 240 (' + JSON.stringify(s.view) + ')');
    await pg.evaluate(() => window.geoVR.send({ hudDemo: 'off' })); await pg.waitForTimeout(400);
    await pg.screenshot({ path: path.join(process.env.SHOTS || os.tmpdir(), 'microscope.png') }).catch(() => {});
    // left stick up: the slide moves in Y; right stick up: focus; both stop when let go (the Pi's 0.5 s stop is its own check)
    const spot0 = (await S()).spot, st0 = await ask('/state'); await stick([0, -1, 0, -1]); await pg.waitForTimeout(700); await stick([0, 0, 0, 0]); await pg.waitForTimeout(300);
    const st1 = await ask('/state'); await pg.waitForTimeout(400); const st2 = await ask('/state'); s = await S();
    ok(st1.y > st0.y && st1.focus > st0.focus && st2.y === st1.y && st2.focus === st1.focus && JSON.stringify(st2.moving) === '{}', 'left stick up moves the slide in Y, right stick up focuses, and both stop when let go (' + JSON.stringify({ y: [st0.y, st1.y, st2.y], focus: [st0.focus, st1.focus, st2.focus] }) + ')');
    ok(Math.hypot(s.spot.x - spot0.x, s.spot.z - spot0.z) < 1, 'the left stick does not walk you while the microscope is open (' + Math.hypot(s.spot.x - spot0.x, s.spot.z - spot0.z).toFixed(2) + ' m)');
    // A: a snapshot saved on the Pi; D-pad down: the light dimmer; D-pad right: the other camera
    await btn(0); await btn(13); await btn(15); await pg.waitForTimeout(600); const st3 = await ask('/state'); s = await S();
    ok(st3.snaps.length === 1 && Math.abs(st3.light - 0.5) < 0.01 && s.page.cam === 1 && s.view.cam === 1 && s.view.flashes === 1, 'A saves a snapshot on the Pi, D-pad down dims the light, D-pad right shows the other camera (' + JSON.stringify({ snaps: st3.snaps, light: st3.light, cam: s.page.cam }) + ')');
    // B closes it and the motors stay stopped; the report's line
    await stick([0, -1, 0, 0]); await pg.waitForTimeout(300); await btn(1); await stick([0, 0, 0, 0]);
    await pg.waitForFunction(() => !window.geoVR.scope().on && !(window.geoVR.last().scope || {}).on, null, { timeout: 5000 }).catch(() => {}); /* (a busy CI machine took over 300 ms to close the view) */
    await pg.waitForTimeout(300); const st4 = await ask('/state'); s = await S();
    ok(!s.page.on && !s.view.on && JSON.stringify(st4.moving) === '{}', 'B closes the microscope, mid-move, and its motors are stopped (' + JSON.stringify(st4.moving) + ')');
    const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; }), line = (/Microscope: [^\n]*/.exec(rep) || [''])[0];
    ok(/opened 1 time \(Microscope, made-up, 2 cameras\); \d+ pictures shown at 320 x 240/.test(line) && /1 snapshot;/.test(line) && /stage moves x 0, y [1-9]/.test(line), 'the report has a Microscope line (' + line + ')');
    await pg.close();
    // the link the Pi prints: Settings, Microscope is filled in and tested; a wrong key says so
    const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
    await p2.goto('http://localhost:' + port + '/index.html?nosw=1#scope=' + encodeURIComponent(base) + '&k=' + KEY);
    await p2.waitForFunction(() => /Reached/.test(document.getElementById('scopeState').textContent), null, { timeout: 10000 }).catch(() => {});
    const set = await p2.evaluate(() => ({ state: document.getElementById('scopeState').textContent, kept: JSON.parse(localStorage.getItem('geoScope') || 'null'), hash: location.hash }));
    ok(/Reached: Microscope \(made-up\), 2 cameras, focus, Y, light/.test(set.state) && set.kept && set.kept.key === KEY && set.hash === '', 'the link the Pi prints fills in Settings, Microscope, tests it, and leaves the address bar (' + JSON.stringify({ state: set.state, hash: set.hash }) + ')');
    await p2.evaluate(() => { document.getElementById('scopeKey').value = 'wrong-key'; document.getElementById('scopeGo').click(); });
    await p2.waitForFunction(() => /key/.test(document.getElementById('scopeState').textContent), null, { timeout: 10000 }).catch(() => {});
    const wrong = await p2.evaluate(() => document.getElementById('scopeState').textContent);
    ok(/key is wrong/.test(wrong), 'a wrong key is refused, and Settings says so (' + wrong + ')');
    await p2.close();
    // (0.11.25, Brian: "can i also operate it") the Microscope page drives it without the headset: buttons and keys
    const p3 = await b.newPage({ viewport: { width: 390, height: 844 } }); p3.on('pageerror', (e) => errs.push(e.message));
    await p3.addInitScript(([url, key]) => { try { localStorage.setItem('geoScope', JSON.stringify({ url, key })); } catch (e) {} }, [base, KEY]);
    await p3.goto('http://localhost:' + port + '/scope.html');
    await p3.waitForFunction(() => window.geoScopePage && window.geoScopePage().shown > 2, null, { timeout: 10000 }).catch(() => {});
    const q0 = await ask('/state'), fb = p3.locator('[data-move="focus"][data-dir="1"]'); const box = await fb.boundingBox();
    await p3.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p3.mouse.down(); await p3.waitForTimeout(600); await p3.mouse.up(); await p3.waitForTimeout(300);
    const q1 = await ask('/state'); await p3.keyboard.down('ArrowRight'); await p3.waitForTimeout(600); await p3.keyboard.up('ArrowRight'); await p3.waitForTimeout(300);
    const q2 = await ask('/state'); await p3.keyboard.press('Space'); await p3.click('#lDown'); await p3.waitForTimeout(500); const q3 = await ask('/state'), pgS = await p3.evaluate(() => window.geoScopePage());
    ok(pgS.shown > 2 && q1.focus > q0.focus && JSON.stringify(q1.moving) === '{}' && q2.y > q1.y && JSON.stringify(q2.moving) === '{}' && q3.snaps.length === 2 && q3.light < q2.light,
      'the Microscope page (scope.html) shows the picture; a held button focuses, the arrow key moves Y, both stop when let go; Space snaps; the light dims (' + JSON.stringify({ shown: pgS.shown, focus: [q0.focus, q1.focus], y: [q1.y, q2.y], snaps: q3.snaps.length, light: q3.light }) + ')');
    await p3.evaluate(() => { document.getElementById('pinsBox').open = true; });
    const pinsN = await p3.waitForFunction(() => window.geoScopePage().pins, null, { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => 0);
    const pinTxt = await p3.evaluate(() => document.getElementById('pinGrid').textContent);
    ok(pinsN === 40 && /GPIO17/.test(pinTxt) && /5V/.test(pinTxt), 'the Microscope page lists the Pi\'s 40 pins with their volts when Pins is opened (' + pinsN + ' pins)');
    await p3.screenshot({ path: path.join(process.env.SHOTS || os.tmpdir(), 'microscope-page.png'), fullPage: true }).catch(() => {});
    await p3.close();
    ok(errs.length === 0, 'nothing threw with the microscope' + (errs.length ? ': ' + errs.join('; ') : ''));
  } finally { pi.kill(); }
};
