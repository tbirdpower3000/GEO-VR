// (0.11.32) GEO-VR in a standalone headset (Meta Quest, src/xr.js and src/view/xr-eyes.js), with a made-up one: Meta's own
// Immersive Web Emulation Runtime (iwer, MIT, pinned) stands in for a Quest 3 and its two Touch controllers. It shows
// that Enter VR opens the headset session, that both eyes are drawn, each from its own place, that the head's steps and
// turn reach the view, that the controllers' buttons do what the button map says, and that leaving comes back to the page
// with a report. It does not show how it looks or how fast it is on a real Quest: nothing here ran on one.
// Where jsDelivr cannot be reached, set IWER_DIR to a folder holding iwer@2.10.0 (its package folder).
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
const crypto = require('crypto');
const SHA = 'fa686037e908e1434cb24db9d9a1facf56018f0f2e3acab8438dd0779786c1f7';
module.exports = async ({ b, port, ok, errs, path, fs, root }) => {
  // the two controllers as one (0.11.33: in Meta's own layout), at the table, in flight and at the microscope
  const src = fs.readFileSync(path.join(root, 'src/xr.js'), 'utf8'), { touchPad } = await import('data:text/javascript,' + encodeURIComponent(src));
  const btn = (...on) => Array.from({ length: 8 }, (_, i) => ({ pressed: on.includes(i), value: on.includes(i) ? 1 : 0 })), hand = (on = [], x = 0, y = 0) => ({ axes: [0, 0, x, y], buttons: btn(...on) });
  const held = (L, R, o) => touchPad(L, R, o).buttons.flatMap((v, i) => (v.pressed ? [i] : [])).join('+') || '-';
  const all = (o) => [[[], [4]], [[], [5]], [[4], []], [[7], []], [[5], []], [[1], []], [[], [1]], [[0], []], [[], [0]], [[3], []], [[], [3]]].map(([l, r]) => held(hand(l), hand(r), o)).join(' ');
  const got = all(), jet = all({ fly: 'jet' }), drone = all({ fly: 'drone' }), hab = all({ fly: 'hab' });
  ok(got === '0 1 4 4 3 - - - - 8 2', 'Quest: A picks, B goes back, X and the menu button open Tools, Y is Where I am, the sticks pressed are the card and detail; triggers and grips are for pointing and grabbing (' + got + ')');
  ok(jet === '0 1 4 4 3 - - 6 7 8 12' && drone === '0 1 4 4 3 - 13 6 7 8 12' && hab === '0 1 4 4 3 - - 6 7 8 2', 'Quest: flying, the triggers are the throttle and the right stick, pressed, changes the view (' + jet + '; drone ' + drone + '; balloon ' + hab + ')');
  const sc = { scope: true }, d1 = held(hand(), hand([1], 0, 0.9), sc), stay = touchPad(hand(), hand([], 0, 0.9), sc), mid = touchPad(hand(), hand(), sc), turn = touchPad(hand(), hand([], 0.9, 0), sc);
  ok(d1 === '13' && !stay.axes[3] && !mid.axes[2] && turn.axes[2] === 0.9, 'Quest: at the microscope the right grip with the right stick is the D-pad, and letting the grip go first turns nothing');
  // what it is running on, from what browsers say of themselves
  const { deviceOf } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(root, 'src/device.js'), 'utf8')));
  const X = (q) => 'Mozilla/5.0 (X11; Linux x86_64; ' + q + ') AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/41.0 Chrome/140.0.0.0 VR Safari/537.36', kinds = [deviceOf({ ua: X('Quest 3') }), deviceOf({ ua: X('Quest Pro') }), deviceOf({ ua: X('Quest 2') }), deviceOf({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), deviceOf({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', touch: 5 }), deviceOf({ ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)' }), deviceOf({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })].map((d) => d.name + '/' + d.main).join(', ');
  ok(kinds === 'Meta Quest 3 or 3S/touch, Meta Quest Pro/touch, Meta Quest 2/touch, iPhone/pad, iPad/pad, Android phone or tablet/pad, a computer/pad', 'Device: a Quest, an iPhone, an iPad, an Android phone and a computer are told apart, each with its main controls (' + kinds + ')');

  const code = process.env.IWER_DIR ? fs.readFileSync(path.join(process.env.IWER_DIR, 'build/iwer.min.js')) : Buffer.from(await (await fetch('https://cdn.jsdelivr.net/npm/iwer@2.10.0/build/iwer.min.js')).arrayBuffer());
  ok(crypto.createHash('sha256').update(code).digest('hex') === SHA, 'Quest: the made-up headset is the pinned one');
  const ctx = await b.newContext({ viewport: { width: 600, height: 300 } }), pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message));
  try {
    if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pg.addInitScript({ content: code.toString('utf8') });
    await pg.addInitScript(() => { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'hands');
      const d = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ forceInstall: true }); d.stereoEnabled = true; d.ipd = 0.063; window.__quest = d;
      // a real headset hands out a picture of its own to draw into; the made-up one gives the page's canvas (null), which
      // three.js cannot take, so it gets a picture here, which the checks can also read back
      Object.defineProperty(XRWebGLLayer.prototype, 'framebuffer', { get() { if (this.__fb) { this.__gl.finish(); return this.__fb; } /* (finish: a slow software chip is not sent pictures faster than it draws them) */
        const gl = document.getElementById('view').getContext('webgl2'), w = this.framebufferWidth, h = this.framebufferHeight, was = [gl.getParameter(gl.FRAMEBUFFER_BINDING), gl.getParameter(gl.TEXTURE_BINDING_2D)], t = gl.createTexture(), f = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, was[0]); gl.bindTexture(gl.TEXTURE_2D, was[1]); this.__fb = f; this.__gl = gl;
        window.__eyes = () => { const a = new Uint8Array(w * h * 4), k = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, k); return { a, w, h }; };
        return f; } }); });
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&xr=1&detail=tiles&photos=0&autodetail=0&ahead=0&guide=0');
    await pg.waitForFunction(() => { const g = document.getElementById('go'); return !g.disabled && g.innerText.trim() === 'Enter VR'; }, null, { timeout: 60000 });
    ok(await pg.evaluate(() => document.getElementById('intro').hidden), 'Quest: the start page says Enter VR, with no introduction about a phone');
    await pg.click('#go');
    const until = (f, a) => pg.waitForFunction(f, a, { timeout: 25000 }).then(() => true, () => false), last = () => pg.evaluate(() => window.geoVR.last());
    const up = await until(() => { const l = window.geoVR.last(); return l && l.xr && l.xr.w > 0 && window.__quest.activeSession; }); let s = await last();
    ok(up && s.backend === 'WebGL 2' && s.xr.w === 300 && s.xr.lost === 0, 'Quest: the headset session opened and draws each eye (' + JSON.stringify(s && s.xr) + ')');
    // each eye: something in it, and the two not the same picture
    const eyes = () => pg.evaluate(() => { const { a, w, h } = window.__eyes(), half = w / 2; const cols = [new Set(), new Set()]; let diff = 0;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < half; x += 2) { const i = (y * w + x) * 4, j = i + half * 4; cols[0].add((a[i] >> 3) + '/' + (a[i + 1] >> 3)); cols[1].add((a[j] >> 3) + '/' + (a[j + 1] >> 3)); if (Math.abs(a[i] - a[j]) + Math.abs(a[i + 1] - a[j + 1]) > 24) diff++; }
      return { left: cols[0].size, right: cols[1].size, diff }; });
    await pg.evaluate(() => { window.__quest.quaternion.set(-0.25, 0, 0, 0.968); }); await until(() => window.geoVR.last().ar);
    const e = await eyes(); ok(e.left > 40 && e.right > 40 && e.diff > 100, 'Quest: both eyes show the model, each from its own place (' + JSON.stringify(e) + ')');
    await pg.evaluate(() => { window.__quest.position.x += 0.2; });
    const near = await until(() => { const a = window.geoVR.last().ar; return a && Math.abs(a.x - 0.2) < 0.02; }); ok(near, 'Quest: a 20 cm step to the side moves you 20 cm beside the table (' + JSON.stringify((await last()).ar) + ')');
    const press = async (h, id) => { const set = (v) => pg.evaluate(([h2, id2, v2]) => window.__quest.controllers[h2].updateButtonValue(id2, v2), [h, id, v]); const n = await pg.evaluate(() => new Promise((r) => window.__quest.activeSession.requestAnimationFrame(() => r(1)))); await set(1); await pg.evaluate(() => new Promise((r) => { let k = 0; const f = () => (++k > 3 ? r() : window.__quest.activeSession.requestAnimationFrame(f)); f(); })); await set(0); await pg.evaluate(() => new Promise((r) => { let k = 0; const f = () => (++k > 3 ? r() : window.__quest.activeSession.requestAnimationFrame(f)); f(); })); return n; };
    // (0.11.33) pointing: a controller is turned to a spot (metres from where the head began: the table's middle is 1.15 m ahead)
    const frames = (n = 4) => pg.evaluate((n2) => new Promise((r) => { let k = 0; const f = () => (++k > n2 ? r() : window.__quest.activeSession.requestAnimationFrame(f)); f(); }), n);
    const point = (h, at, kind = 'controllers') => pg.evaluate(([h2, a, k]) => { const c = window.__quest[k][h2], p = c.position, d = [a[0] - p.x, 1.6 + a[1] - p.y, a[2] - p.z], l = Math.hypot(...d), [x, y, z] = d.map((v) => v / l), w = 1 - z, q = [y, -x, 0, w], m = Math.hypot(...q); c.quaternion.set(q[0] / m, q[1] / m, 0, w / m); }, [h, at, kind]);
    const place = (h, x, y, z) => pg.evaluate(([h2, x2, y2, z2]) => window.__quest.controllers[h2].position.set(x2, y2, z2), [h, x, y, z]);
    const stick = (h, x, y) => pg.evaluate(([h2, x2, y2]) => window.__quest.controllers[h2].updateAxes('thumbstick', x2, y2), [h, x, y]), setB = (h, id, v) => pg.evaluate(([h2, i, v2]) => window.__quest.controllers[h2].updateButtonValue(i, v2), [h, id, v]);
    const X2 = () => window.geoVR.last().xr;
    await pg.evaluate(() => { window.__quest.quaternion.set(0, 0, 0, 1); }); await point('right', [0, 2, -1]); await place('left', -0.25, 1.3, -0.3); await until(() => window.geoVR.last().aim === '');
    await point('right', [0, -0.55, -1.15]); ok(await until(() => { const l = window.geoVR.last(); return l.aim === 'ground' && l.xr.scheme === 'touch' && l.xr.beam; }), 'Quest: the controller aims, with its beam shown, while the head looks straight ahead');
    // grabbing: one grip turns the table; both, pulled apart, make it bigger
    const tv = async () => (await until(() => true), await pg.waitForTimeout(1100), (await last()).tableView);
    await place('right', 0.3, 1.1, -0.9); await frames(); await setB('right', 'squeeze', 1); await frames(); await place('right', 0.3, 1.1, -1.3); await frames(); await setB('right', 'squeeze', 0); const g1 = await tv();
    ok(Math.abs(g1.yaw) > 20 && g1.zoom === 1, 'Quest: a grip grabs the table and turns it with the hand (' + g1.yaw + ' degrees)');
    await place('right', 0.2, 1.1, -1); await place('left', -0.2, 1.1, -1); await frames(); await setB('right', 'squeeze', 1); await setB('left', 'squeeze', 1); await frames(); for (const x of [0.24, 0.28, 0.32, 0.36, 0.4]) { await place('right', x, 1.1, -1); await place('left', -x, 1.1, -1); await frames(3); } await setB('right', 'squeeze', 0); await setB('left', 'squeeze', 0); const g2 = await tv();
    ok(g2.zoom > 1.8 && g2.zoom < 2.2 && Math.abs(g2.yaw - g1.yaw) < 3, 'Quest: both grips pulled to twice as far apart show it twice as big (' + g2.zoom.toFixed(2) + ' times)');
    await stick('right', 0, 1); await frames(40); await stick('right', 0, 0); const g3 = await tv(); ok(g3.zoom < g2.zoom, 'Quest: the right stick pulled back zooms out (' + g3.zoom.toFixed(2) + ' times)');
    // the trigger picks where that hand points: the left one takes over the pointing by being pulled
    await place('right', 0.25, 1.3, -0.3); await place('left', -0.25, 1.3, -0.3); await point('right', [0, 2, -1]); await point('left', [0, -0.55, -1.15]); await frames();
    await press('left', 'trigger'); ok(await until(() => window.geoVR.last().mode === 'standing at full size' && window.geoVR.last().xr.hand === 'left'), 'Quest: the other controller\'s trigger takes over and stands you where it points');
    await frames(20); const yaw0 = (await last()).xr.yaw; await stick('right', 1, 0); await frames(12); await stick('right', 0, 0); await frames(6);
    ok(await until((y) => { const d = ((window.geoVR.last().xr.yaw - y) % 360 + 540) % 360 - 180; return Math.abs(d + 45) < 2; }, yaw0), 'Quest: standing, the right stick turns you 45 degrees at a push, once (' + JSON.stringify((await last()).xr.snaps) + ')');
    await stick('left', 0, -1); ok(await until(() => window.geoVR.last().xr.shade > 0.5), 'Quest: walking darkens the rim (Comfort)'); await stick('left', 0, 0);
    // Tools: X opens the wheel, which is pointed at; the first group is at its top
    await press('left', 'x-button'); let tools = await pg.evaluate(() => window.geoVR.tools()); ok(tools.open && tools.level === 'groups', 'Quest: X opens Tools');
    await press('right', 'a-button'); await press('right', 'a-button'); ok(await until(() => window.geoVR.last().flight.on && window.geoVR.last().xr.fly === 'jet'), 'Quest: X, A, A takes off'); ok(await until(() => !window.geoVR.last().xr.beam), 'Quest: flying, the beam is put away');
    await press('right', 'b-button'); ok(await until(() => !window.geoVR.last().flight.on), 'Quest: B lands'); await press('right', 'b-button'); await until(() => window.geoVR.last().mode === 'on the table'); await frames(30);
    ok(await until(() => Math.abs(window.geoVR.last().xr.yaw) < 2), 'Quest: back at the table, it is ahead of you again');
    // the wheel stands 1.2 m ahead of the head (20 cm to the right now), a little below (8 degrees): its right-hand place, then its middle, then beside it
    await press('left', 'x-button'); await point('left', [0.4, -0.167, -1.19]); await until(() => window.geoVR.last().xr.wheel === 1); tools = await pg.evaluate(() => window.geoVR.tools()); ok(tools.open && tools.sel === 1, 'Quest: the wheel follows what you point at (' + tools.sel + ', ' + JSON.stringify((await last()).xr) + ')');
    await press('left', 'trigger'); tools = await pg.evaluate(() => window.geoVR.tools()); ok(tools.level === 'tools' && tools.group === 'field', 'Quest: the trigger opens the group pointed at (' + tools.group + ')');
    await point('left', [0.2, -0.167, -1.19]); await frames(); await press('left', 'trigger'); tools = await pg.evaluate(() => window.geoVR.tools()); ok(tools.open && tools.level === 'groups', 'Quest: the wheel\'s middle goes back');
    await point('left', [1.1, 0.3, -1]); await frames(); await press('left', 'trigger'); ok(!(await pg.evaluate(() => window.geoVR.tools().open)), 'Quest: a trigger beside the wheel closes it');
    // an Xbox controller picked up on the headset: its own map and the ring aimed with the head; a Touch button brings the Quest's back
    await pg.evaluate(() => { const b = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), g = { id: 'Xbox Wireless Controller', connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: b }; window.__pad = g; navigator.getGamepads = () => [g]; b[4].pressed = true; });
    ok(await until(() => window.geoVR.last().xr.scheme === 'pad' && !window.geoVR.last().xr.beam), 'Quest: an Xbox controller, once pressed, takes over with its own controls'); await pg.evaluate(() => { window.__pad.buttons[4].pressed = false; }); await frames();
    await pg.evaluate(() => { window.__pad.buttons[4].pressed = true; }); await frames(); await pg.evaluate(() => { window.__pad.buttons[4].pressed = false; }); ok(await pg.evaluate(() => window.geoVR.tools().open), 'Quest: there its LB opens Tools, as on the phone'); await pg.evaluate(() => { window.__pad.buttons[1].pressed = true; }); await frames(); await pg.evaluate(() => { window.__pad.buttons[1].pressed = false; }); await frames();
    await press('right', 'thumbstick'); ok(await until(() => window.geoVR.last().xr.scheme === 'touch'), 'Quest: a press on a Touch controller brings the Quest\'s own back');
    // bare hands: the controllers put down
    await pg.evaluate(() => { const q = window.__quest; q.primaryInputMode = 'hand'; q.hands.left.position.set(-0.2, 1.3, -0.3); q.hands.right.position.set(0.2, 1.3, -0.3); }); await point('left', [0, -0.55, -1.15], 'hands'); await point('right', [0, -0.55, -1.15], 'hands'); /* (the hand that pointed last goes on pointing: the left; the right one's pinch then takes over) */
    ok(await until(() => { const l = window.geoVR.last(); return l.xr.scheme === 'hands' && l.xr.hand === 'left' && l.aim === 'ground'; }), 'Quest: with the controllers put down, a hand points (' + JSON.stringify([(await last()).aim, (await last()).xr, await pg.evaluate(() => [...window.__quest.activeSession.inputSources].map((i) => [i.handedness, !!i.hand, i.profiles[0]]))]) + ')');
    const pinch = async (v) => { await pg.evaluate((v2) => window.__quest.hands.right.updatePinchValue(v2), v); await frames(); };
    const yawA = (await tv()).yaw; await pinch(1); for (const x of [0.25, 0.3, 0.35, 0.4]) { await pg.evaluate((x2) => window.__quest.hands.right.position.set(x2, 1.3, -0.3), x); await frames(3); } await pinch(0); const after = await tv();
    ok(Math.abs(after.yaw - yawA) > 5 && (await last()).mode === 'on the table', 'Quest: a pinch that moves turns the table and picks nothing (' + yawA + ' to ' + after.yaw + ' degrees)');
    await pg.evaluate(() => window.__quest.hands.right.position.set(0.2, 1.3, -0.3)); await point('right', [0, -0.55, -1.15], 'hands'); await frames(); await pinch(1); await pinch(0);
    ok(await until(() => window.geoVR.last().mode === 'standing at full size'), 'Quest: a pinch stands you where the hand points');
    await pg.evaluate(() => window.__quest.activeSession.end()); await pg.waitForFunction(() => !document.getElementById('panel').hidden, null, { timeout: 10000 }).catch(() => {});
    const rep = await pg.evaluate(() => document.getElementById('txt').value); ok(/Headset \(WebXR\): each eye 300x300.*controls: hands/.test(rep) && /Device: Meta Quest 3/.test(rep), 'Quest: leaving the headset view comes back to the page, with its line in the report (' + (rep.match(/(Device|Headset).*/g) || []).join(' | ') + ')');
    await pg.evaluate(() => document.body.prepend(document.getElementById('view'))); /* (the made-up headset puts the canvas back last on the page, over the buttons; a real one never moves it) */
    await pg.click('#go', { timeout: 10000 }); ok(await until(() => window.__quest.activeSession && window.geoVR.last() && window.geoVR.last().xr && !document.getElementById('bar').hidden), 'Quest: Enter VR opens it a second time');
  } finally { await ctx.close(); }
};
