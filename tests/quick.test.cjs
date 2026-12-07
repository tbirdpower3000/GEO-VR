// The quick check, in a desktop browser (Playwright's Chromium, drawn with WebGL 2): the page starts with the made-up
// head, the terrain is built, pictures are drawn, a pick on the model stands you at full size, the places show at your
// feet, and nothing throws; then, with a made-up GPS position, Where I am fetches its tiles and stands you there. It does not show that anything works on a phone.
//   node tests/quick.test.cjs
// Where jsDelivr cannot be reached, set THREE_DIR to a folder holding three@0.178.0 (its package folder).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
server.listen(0, async () => {
  const port = server.address().port, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await p.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  try {
    await p.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&fakehand=1');
    await p.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
    await p.evaluate(() => window.geoVR.look(-10, -32)); await p.waitForTimeout(1500);
    let s = await p.evaluate(() => window.geoVR.last());
    ok(s.pictures > 0, 'pictures are drawn (' + s.pictures + ' in the last second, ' + s.backend + ')');
    ok(/St\. Helens|Canyon|Yosemite/.test(s.site) && s.buildMs > 0, 'the terrain is built (' + s.site + ', ' + Math.round(s.buildMs) + ' ms)');
    ok(s.lens && s.lens.ew > 0, 'each eye is fitted to the lenses');
    await p.waitForTimeout(2500); s = await p.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.moves >= 1, 'a pinch on the model stands you at full size');
    // (step 3) detail on demand: the zoom-15 tiles are all one bundled tile
    let dtiles = 0; await p.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => { dtiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p.waitForTimeout(900);
    await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 });
    s = await p.evaluate(() => window.geoVR.last());
    ok(dtiles > 0 && dtiles % 9 === 0 && s.detail.built >= 1 && !s.detail.err, 'a pinch with Builds detail fetches nine zoom-15 tiles and builds a patch (' + dtiles + ' tiles, ' + Math.round(s.detail.ms) + ' ms' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
    await p.evaluate(() => window.geoVR.look(0, -70)); await p.waitForTimeout(800);
    ok(errs.length === 0, 'nothing threw' + (errs.length ? ': ' + errs.join('; ') : ''));
    const rep = await p.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Pictures a second/.test(rep) && /Picks: \d+/.test(rep), 'Stop makes a report');
    // (step 2) Where you are: a made-up GPS position and height; the elevation tiles are all one bundled tile
    const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p2.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let tiles = 0; await p2.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { tiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p2.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} });
    await p2.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&geo=46.2,-122.2,9000');
    await p2.waitForFunction(() => window.geoVR && window.geoVR.last() && /Where you are/.test(window.geoVR.last().site), null, { timeout: 30000 });
    await p2.waitForTimeout(1200); s = await p2.evaluate(() => window.geoVR.last());
    ok(tiles === 9, 'nine elevation tiles are fetched round the GPS position (' + tiles + ')');
    ok(s.mode === 'standing at full size' && s.gps && s.gps.following, 'Where I am stands you at your own spot, following the GPS');
    ok(s.gps && s.gps.above > 3, 'a GPS height well above the ground lifts you (' + Math.round(s.gps && s.gps.above) + ' m above)');
    const rep2 = await p2.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/GPS: \d+ fixes/.test(rep2) && /Compass:/.test(rep2), 'the report has the GPS and the compass');
    ok(errs.length === 0, 'nothing threw with the GPS' + (errs.length ? ': ' + errs.join('; ') : ''));
    // location refused: the page says how to allow it
    const p3 = await b.newPage({ viewport: { width: 844, height: 390 } });
    await p3.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} navigator.geolocation.watchPosition = (ok, bad) => { setTimeout(() => bad({ code: 1, message: 'User denied Geolocation' }), 30); return 7; }; navigator.geolocation.clearWatch = () => {}; });
    await p3.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1');
    await p3.waitForFunction(() => /Website Settings/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(() => {});
    ok(/Website Settings/.test(await p3.evaluate(() => document.getElementById('msg').textContent)), 'location refused: the page says how to allow it');
    const look = await p3.evaluate(() => ({ cards: document.querySelectorAll('#places .place').length, title: document.getElementById('problemTitle').textContent, acts: document.querySelectorAll('#problemActs button').length }));
    ok(look.cards === 4 && look.title === 'Location is off' && look.acts >= 1, 'the start page shows a card for each place, and the refusal as a titled box with a way on (' + look.cards + ' cards, "' + look.title + '")');
  } catch (e) { ok(false, 'the check ran to its end: ' + e.message); }
  await b.close(); server.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
});
