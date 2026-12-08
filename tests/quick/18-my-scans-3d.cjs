// (0.9.1) the iPhone app's own saved scans as 3D Tiles: one made-up saved scan (the test blocks, with a position in the
// middle of Mount St. Helens' place) in a made-up app; "My scans" shows it standing on the terrain, with no key and
// nothing sent anywhere
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, fs, testsDir }) => {
  let s;
  {
    const pS = await b.newPage({ viewport: { width: 844, height: 390 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/2' }); pS.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pS.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let away = 0; await pS.route(/api\.cesium\.com|googleapis\.com/, (rt) => { away++; rt.abort(); });
    const n = 2 ** 12, lat0 = Math.atan(Math.sinh(Math.PI * (1 - 2 * 1454.5 / n))) * 180 / Math.PI, lon0 = 657.5 / n * 360 - 180; /* (the bundled place's middle, a public landmark) */
    const glb64 = fs.readFileSync(path.join(testsDir, 'fixtures', 'city3d', 'blocks.glb')).toString('base64'), info64 = Buffer.from(JSON.stringify({ name: 'scan-test', gps: { lat: lat0, lon: lon0 + 0.0005, acc: 5 }, size: [90, 30, 70] })).toString('base64');
    await pS.addInitScript(([g, j]) => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoIntro', '1'); localStorage.setItem('geoCity', JSON.stringify({ on: true, source: 'scans' })); } catch (e) {}
      const files = { 'scan-test.glb': g, 'scan-test.json': j };
      window.Capacitor = { getPlatform: () => 'ios', addListener: () => ({ remove() {} }), nativePromise: async (pl, m, o) => { if (pl === 'ScanFiles') { if (m === 'list') return { files: Object.keys(files).map((name) => ({ name, bytes: files[name].length, time: 1e12 })) }; if (m === 'read') return { data: files[o.name] }; } if (m === 'available') return { supported: false }; return {}; } }; }, [glb64, info64]);
    await pS.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await pS.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await pS.evaluate(() => window.geoVR.send({ standAt: [0, 60] })); await pS.evaluate(() => window.geoVR.look(0, 0));
    await pS.waitForFunction(() => { const c = window.geoVR.last().city3d; return c && (c.shown >= 1 || c.state === 'failed' || c.state === 'no scans'); }, null, { timeout: 20000 }).catch(() => {}); await pS.waitForTimeout(800);
    s = await pS.evaluate(() => window.geoVR.last()); const cS = s.city3d || {};
    ok(cS.source === 'scans' && cS.loaded >= 1 && cS.shown >= 1 && cS.drawn && cS.lift == null && away === 0, 'in the app, "My scans" shows a saved scan where it was made, set on the terrain, with nothing sent away (' + JSON.stringify(cS) + ', ' + away + ' asks away)');
    ok(await pS.evaluate(() => !document.querySelector('#citySrc [data-src="scans"]').hidden && document.getElementById('cityKeyRow').hidden), 'the "My scans" choice shows in the app, with no key box');
    await pS.close();
  }
};
