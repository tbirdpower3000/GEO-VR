// (0.9.1) buildings and city 3D (src/city3d.js): off by default, and then nothing about it is fetched; switched on in
// Settings with a made-up key, Cesium ion's answer is made up here and points at a made-up 3D Tiles set
// (tests/fixtures/city3d, made by make-city3d.mjs: grey blocks set 1000 m above the ellipsoid in the middle of Mount
// St. Helens' place), which must be set down on GEO-VR's own ground. The key must never reach the report.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  let s;
  {
    const pB = await b.newPage({ viewport: { width: 844, height: 390 } }); pB.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pB.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let ionAsks = [], libAsks = 0, googleAsks = 0; const KEY = 'test-ion-key-123';
    await pB.route(/api\.cesium\.com\//, (rt) => { const u = rt.request().url(); ionAsks.push(u); if (/access_token=bad-key/.test(u)) return rt.fulfill({ status: 401, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"code":"InvalidCredentials","message":"Invalid access token"}' });
      rt.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ type: '3DTILES', url: 'http://localhost:' + port + '/tests/fixtures/city3d/tileset.json', accessToken: 'made-up', attributions: [{ html: '<span>Test blocks</span>', collapsible: false }] }) }); });
    await pB.route(/googleapis\.com\//, (rt) => { googleAsks++; rt.abort(); });
    pB.on('request', (q) => { if (/\/src\/vendor\/3d-tiles\.js/.test(q.url())) libAsks++; });
    await pB.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoIntro', '1'); } catch (e) {} });
    await pB.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await pB.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 }); await pB.waitForTimeout(1500);
    s = await pB.evaluate(() => window.geoVR.last());
    ok(s.city3d && !s.city3d.on && libAsks === 0 && ionAsks.length === 0 && googleAsks === 0, 'buildings and city 3D are off by default, and nothing of them is fetched (loader ' + libAsks + ', Cesium ' + ionAsks.length + ', Google ' + googleAsks + ')');
    // switched on in Settings, with the key typed in
    await pB.evaluate((k) => { const sw = document.getElementById('layCity'); sw.click(); const i = document.getElementById('cityKey'); i.value = k; i.dispatchEvent(new Event('change')); }, KEY);
    await pB.evaluate(() => window.geoVR.send({ standAt: [0, 60] })); await pB.evaluate(() => window.geoVR.look(0, 0));
    await pB.waitForFunction(() => { const c = window.geoVR.last().city3d; return c && (c.shown >= 1 && c.lift != null || c.state === 'failed'); }, null, { timeout: 20000 }).catch(() => {}); await pB.waitForTimeout(1200);
    s = await pB.evaluate(() => window.geoVR.last()); const cB = s.city3d || {};
    ok(ionAsks.length >= 1 && ionAsks.every((u) => /\/v1\/assets\/96188\/endpoint\?access_token=test-ion-key-123/.test(u)) && libAsks === 1, 'switched on with a key, Cesium OSM Buildings is asked for with that key, and the loader is fetched once (' + ionAsks.length + ' asks)');
    ok(cB.state === 'drawing' && cB.loaded >= 1 && cB.shown >= 1 && cB.drawn && s.mode === 'standing at full size', 'standing at full size, the 3D tiles are loaded and drawn (' + JSON.stringify(cB) + ')');
    ok(cB.lift > 100 && cB.lift < 600, 'the tiles are set down on the terrain (made 1000 m above the ellipsoid; lifted ' + cB.lift + ' m)');
    ok(/Test blocks/.test(cB.credits), 'the data\'s credit is passed on (' + cB.credits + ')');
    const store = await pB.evaluate(() => ({ city: localStorage.getItem('geoCity'), key: localStorage.getItem('geoCityKey.ion'), line: document.getElementById('cityLine').textContent }));
    ok(store.key === KEY && !/test-ion-key/.test(store.city) && /pieces in/.test(store.line), 'the key is kept on its own on the device, not with the choice; Settings says how it is going (' + store.line + ')');
    await pB.evaluate(() => window.geoVR.send({ cmd: 'table' })); await pB.waitForFunction(() => window.geoVR.last().mode === 'on the table', null, { timeout: 8000 }).catch(() => {}); await pB.waitForTimeout(800);
    s = await pB.evaluate(() => window.geoVR.last()); ok(s.city3d && !s.city3d.drawn, 'on the table the 3D tiles are not drawn');
    // a key the service refuses says so
    await pB.evaluate(() => { const i = document.getElementById('cityKey'); i.value = 'bad-key'; i.dispatchEvent(new Event('change')); }); await pB.waitForTimeout(800);
    ok(/stand at full size/.test((await pB.evaluate(() => window.geoVR.last().city3d.state)) || ''), 'on the table it says it waits until you stand at full size');
    await pB.evaluate(() => window.geoVR.send({ standAt: [0, 60] }));
    await pB.waitForFunction(() => { const c = window.geoVR.last().city3d; return c && c.state === 'failed'; }, null, { timeout: 10000 }).catch(() => {}); s = await pB.evaluate(() => window.geoVR.last());
    ok(s.city3d && s.city3d.state === 'failed' && /refused/.test(s.city3d.err), 'a refused key says so (' + (s.city3d && s.city3d.err) + ')');
    await pB.evaluate((k) => { const i = document.getElementById('cityKey'); i.value = k; i.dispatchEvent(new Event('change')); }, KEY); await pB.waitForTimeout(800);
    const repB = await pB.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Buildings and city 3D: on \(Cesium OSM Buildings\)/.test(repB) && !repB.includes(KEY) && !repB.includes('bad-key'), 'the report has the Buildings and city 3D line, and never the key (' + (/Buildings and city 3D: [^\n]*/.exec(repB) || [''])[0] + ')');
    // switched off: nothing more is asked
    await pB.evaluate(() => document.getElementById('layCity').click()); await pB.waitForTimeout(600); const n0 = ionAsks.length; await pB.waitForTimeout(1500);
    ok(ionAsks.length === n0 && JSON.parse(await pB.evaluate(() => localStorage.getItem('geoCity'))).on === false, 'switched off, it stays off and asks for nothing more');
    ok(errs.length === 0, 'nothing threw with buildings and city 3D' + (errs.length ? ': ' + errs.join('; ') : ''));
    await pB.close();
  }
};
