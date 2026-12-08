// (0.8.19) Start sent while the view's thread is still starting its graphics (WebGPU takes about half a second on a
// desktop): the view must still begin. Found on the PC bench: in desktop Chrome with WebGPU the page stayed at
// "Starting", because the size that comes with Start was set on a camera not yet made. Here the view's thread is
// started by hand, asked for WebGPU, and told Start at once, before its graphics can be ready. (In this browser WebGPU
// is a slow software stand-in, which is what lets Start come early: without the fix this check fails with "Cannot set
// properties of null (setting 'aspect')". Where a browser has no WebGPU at all, three.js uses WebGL 2 and it passes either way.)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  {
    const pG = await b.newPage({ viewport: { width: 844, height: 390 } }); pG.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pG.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pG.goto('http://localhost:' + port + '/tests/fixtures/blank.html');
    const early = await pG.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; document.body.appendChild(c); const off = c.transferControlToOffscreen();
      const sites = await (await fetch('/demo/sites/sites.json')).json(); const w = new Worker('/src/draw-worker.js', { type: 'module' }); let pics = 0, err = '';
      w.onmessage = (e) => { if (e.data.stats) pics += e.data.stats.pictures; if (e.data.error) err = e.data.error; };
      w.postMessage({ canvas: off, w: 400, h: 200, dpr: 1, lens: { on: false }, webgl: false, sites, site: 'st-helens', mono: true }, [off]);
      w.postMessage({ go: true, size: { w: 400, h: 200 } }); w.postMessage({ size: { w: 400, h: 200 } }); /* (both at once, before its graphics are ready) */
      const t0 = Date.now(); while (Date.now() - t0 < 20000 && !pics) await new Promise((r) => setTimeout(r, 250)); w.terminate(); return { pics, err }; });
    ok(early.pics > 0 && !early.err, 'Start sent before the graphics are ready still starts the view (' + early.pics + ' pictures' + (early.err ? ', error: ' + early.err : '') + ')');
    await pG.close();
  }
};
