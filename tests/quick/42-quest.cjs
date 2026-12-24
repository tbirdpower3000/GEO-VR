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
  // the two controllers as one: every button of the map, and the right grip that turns the right stick into the D-pad
  const src = fs.readFileSync(path.join(root, 'src/xr.js'), 'utf8'), { touchPad } = await import('data:text/javascript,' + encodeURIComponent(src));
  const btn = (...on) => Array.from({ length: 7 }, (_, i) => ({ pressed: on.includes(i), value: on.includes(i) ? 1 : 0 })), hand = (on = [], x = 0, y = 0) => ({ axes: [0, 0, x, y], buttons: btn(...on) });
  const held = (L, R) => touchPad(L, R).buttons.flatMap((v, i) => (v.pressed ? [i] : []));
  const got = [[[], [4]], [[], [5]], [[4], []], [[5], []], [[1], []], [[0], []], [[], [0]], [[3], []], [[], [3]], [[], [1]]].map(([l, r]) => held(hand(l), hand(r)).join('+')).join(' ');
  ok(got === '0 1 2 3 4 6 7 8 12 ', 'Quest: A, B, X, Y, left grip (Tools), triggers and stick presses land on their buttons; the right grip alone does nothing (' + got + ')');
  const d1 = held(hand(), hand([1], 0, 0.9)), stay = touchPad(hand(), hand([], 0, 0.9)), mid = touchPad(hand(), hand()), turn = touchPad(hand(), hand([], 0.9, 0));
  ok(d1.join() === '13' && !stay.axes[3] && !mid.axes[2] && turn.axes[2] === 0.9, 'Quest: the right grip with the right stick is the D-pad, and letting the grip go first turns nothing');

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
    await pg.evaluate(() => { window.__quest.quaternion.set(-0.25, 0, 0, 0.968); }); await until(() => window.geoVR.last().aim === 'ground');
    const e = await eyes(); ok(e.left > 40 && e.right > 40 && e.diff > 100, 'Quest: both eyes show the model, each from its own place (' + JSON.stringify(e) + ')');
    await pg.evaluate(() => { window.__quest.position.x += 0.2; });
    const near = await until(() => { const a = window.geoVR.last().ar; return a && Math.abs(a.x - 0.2) < 0.02; }); ok(near, 'Quest: a 20 cm step to the side moves you 20 cm beside the table (' + JSON.stringify((await last()).ar) + ')');
    const press = async (h, id) => { const set = (v) => pg.evaluate(([h2, id2, v2]) => window.__quest.controllers[h2].updateButtonValue(id2, v2), [h, id, v]); const n = await pg.evaluate(() => new Promise((r) => window.__quest.activeSession.requestAnimationFrame(() => r(1)))); await set(1); await pg.evaluate(() => new Promise((r) => { let k = 0; const f = () => (++k > 3 ? r() : window.__quest.activeSession.requestAnimationFrame(f)); f(); })); await set(0); await pg.evaluate(() => new Promise((r) => { let k = 0; const f = () => (++k > 3 ? r() : window.__quest.activeSession.requestAnimationFrame(f)); f(); })); return n; };
    await press('right', 'a-button'); ok(await until(() => window.geoVR.last().mode === 'standing at full size'), 'Quest: A stands you on the model at full size');
    await press('left', 'squeeze'); const tools = await pg.evaluate(() => window.geoVR.tools()); ok(tools.open && tools.level === 'groups', 'Quest: the left grip opens Tools');
    await press('right', 'a-button'); await press('right', 'a-button'); ok(await until(() => window.geoVR.last().flight.on), 'Quest: left grip, A, A takes off');
    await press('right', 'b-button'); ok(await until(() => !window.geoVR.last().flight.on), 'Quest: B lands');
    await pg.evaluate(() => window.__quest.activeSession.end()); await pg.waitForFunction(() => !document.getElementById('panel').hidden, null, { timeout: 10000 }).catch(() => {});
    const rep = await pg.evaluate(() => document.getElementById('txt').value); ok(/Headset \(WebXR\): each eye 300x300/.test(rep), 'Quest: leaving the headset view comes back to the page, with its line in the report');
    await pg.evaluate(() => document.body.prepend(document.getElementById('view'))); /* (the made-up headset puts the canvas back last on the page, over the buttons; a real one never moves it) */
    await pg.click('#go', { timeout: 10000 }); ok(await until(() => window.__quest.activeSession && window.geoVR.last() && window.geoVR.last().xr && !document.getElementById('bar').hidden), 'Quest: Enter VR opens it a second time');
  } finally { await ctx.close(); }
};
