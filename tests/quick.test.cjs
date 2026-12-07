// The quick check, in a desktop browser (Playwright's Chromium, drawn with WebGL 2): the page starts with the made-up
// head, the terrain is built, pictures are drawn, a pick on the model stands you at full size, the places show at your
// feet, and nothing throws; then, with a made-up GPS position, Where I am fetches its tiles and stands you there. It does not show that anything works on a phone.
// The geology layer is checked with made-up Macrostrat tiles and answer (tests/fixtures; make-geology.py makes them).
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
    await p.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&fakehand=1');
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
    ok(/guessed 25 ms ahead by the Rust part in [1-9]\d*% of pictures/.test(rep), 'the head is guessed ahead by the Rust part (' + (/Head: [^\n]*/.exec(rep) || [''])[0] + ')');
    // (step 2) Where you are: a made-up GPS position and height; the elevation tiles are all one bundled tile
    const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p2.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let tiles = 0; await p2.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { tiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p2.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} });
    await p2.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&geo=46.2,-122.2,9000');
    await p2.waitForFunction(() => window.geoVR && window.geoVR.last() && /Where you are/.test(window.geoVR.last().site), null, { timeout: 30000 });
    await p2.waitForTimeout(1200); s = await p2.evaluate(() => window.geoVR.last());
    ok(tiles === 9, 'nine elevation tiles are fetched round the GPS position (' + tiles + ')');
    ok(s.mode === 'standing at full size' && s.gps && s.gps.following, 'Where I am stands you at your own spot, following the GPS');
    ok(s.gps && s.gps.above > 3, 'a GPS height well above the ground lifts you (' + Math.round(s.gps && s.gps.above) + ' m above)');
    // (0.6.0) standing still, a GPS that wanders by 8 m leaves you where you are; a real 60 m move still moves you
    const at2 = s.spot;
    for (let q = 0; q < 12; q++) { await p2.evaluate((q) => window.geoVR.send({ geo: { lat: 46.2 + (q % 2 ? 7e-5 : -7e-5), lon: -122.2 + (q % 3 ? 1e-4 : -1e-4), acc: 10, alt: 9000, altAcc: 4, speed: 0, t: Date.now() + q * 1000 } }), q); await p2.waitForTimeout(80); }
    await p2.waitForTimeout(1500); s = await p2.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z) < 3, 'standing still, an 8 m GPS wobble does not slide you (' + Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z).toFixed(1) + ' m)');
    for (let q = 0; q < 6; q++) { await p2.evaluate((q) => window.geoVR.send({ geo: { lat: 46.2 + 54e-5, lon: -122.2, acc: 5, alt: 9000, altAcc: 4, speed: 1.4, t: Date.now() + 20000 + q * 1000 } }), q); await p2.waitForTimeout(80); }
    await p2.waitForTimeout(3000); s = await p2.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z) > 40, 'a real 60 m walk still moves you (' + Math.round(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z)) + ' m)');
    const live2 = await p2.evaluate(() => document.getElementById('live').textContent);
    const rep2 = await p2.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(!/46\.\d|122\.\d/.test(rep2 + live2) && /Where you are/.test(rep2) && await p2.evaluate(() => window.geoVR.noPos('at 46.1912, -122.1944 now') === 'at (position left out) now'), 'the report and the live bar hold no latitude or longitude');
    const decl = await p2.evaluate(async () => (await import('/src/wmm.js')).declination(46.2, -122.2, 0, new Date(Date.UTC(2026, 11, 7))));
    ok(decl > 13.5 && decl < 15.5, 'the magnetic model puts north 14 to 15 degrees east of true at Mount St. Helens (' + decl.toFixed(1) + ')');
    ok(/Worst gaps:/.test(rep2), 'the report lists the worst gaps');
    ok(/GPS: \d+ fixes/.test(rep2) && /Compass:/.test(rep2), 'the report has the GPS and the compass');
    ok(errs.length === 0, 'nothing threw with the GPS' + (errs.length ? ': ' + errs.join('; ') : ''));
    // location refused: the page says how to allow it
    const p3 = await b.newPage({ viewport: { width: 844, height: 390 } });
    await p3.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} navigator.geolocation.watchPosition = (ok, bad) => { setTimeout(() => bad({ code: 1, message: 'User denied Geolocation' }), 30); return 7; }; navigator.geolocation.clearWatch = () => {}; });
    await p3.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1');
    await p3.waitForFunction(() => /Website Settings/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(() => {});
    ok(/Website Settings/.test(await p3.evaluate(() => document.getElementById('msg').textContent)), 'location refused: the page says how to allow it');
    const look = await p3.evaluate(() => ({ cards: document.querySelectorAll('#places .place').length, title: document.getElementById('problemTitle').textContent, acts: document.querySelectorAll('#problemActs button').length }));
    ok(look.cards === 4 && look.title === 'Location is off' && look.acts >= 1, 'the start page shows a card for each place, and the refusal as a titled box with a way on (' + look.cards + ' cards, "' + look.title + '")');
    // (0.5.0) the easier controls, on a plain screen (?mono=1) with no hand: zoom, turn, voice, rest, the stick, tilt
    const p4 = await b.newPage({ viewport: { width: 844, height: 390 } }); p4.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p4.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await p4.addInitScript(() => { window.__pad = { id: 'Xbox Wireless Controller (test)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad]; try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControls', JSON.stringify({ rest: true, restGround: false, tilt: true, voice: false, touch: true })); } catch (e) {} });
    await p4.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await p4.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    // waits are for the state, not a fixed time: GitHub's machines draw only about 10 pictures a second
    const until = (f, ms) => p4.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
    await p4.evaluate(() => window.geoVR.look(0, -32)); await until(() => window.geoVR.last().mode === 'on the table');
    await p4.evaluate(() => window.geoVR.send({ zoomBy: 2 })); await until(() => Math.abs(window.geoVR.last().tableView.zoom - 2) < 0.01);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.mode === 'on the table' && Math.abs(s.tableView.zoom - 2) < 0.01, 'two fingers zoom the table model (' + s.tableView.zoom + 'x)');
    await p4.evaluate(() => window.geoVR.look(0, -32, 25)); await until(() => Math.abs(window.geoVR.last().tableView.yaw) > 10); await p4.evaluate(() => window.geoVR.look(0, -32)); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.abs(s.tableView.yaw) > 10, 'tipping the head turns the table model (' + s.tableView.yaw + ' degrees)');
    const cmd = await p4.evaluate(() => [window.geoVR.voiceCommand('zoom in please'), window.geoVR.voiceCommand('take me to the Grand Canyon'), window.geoVR.voiceCommand('go there'), window.geoVR.voiceCommand('left'), window.geoVR.voiceCommand('ok back')]);
    ok(cmd[0][0] === 'zoomIn' && cmd[1][0] === 'site' && /canyon/.test(cmd[1][1]) && cmd[2][0] === 'go' && cmd[3] === null && cmd[4] === null, 'spoken words are understood (' + JSON.stringify(cmd) + ')');
    await p4.evaluate(() => window.geoVR.voiceHeard('go there')); await until(() => window.geoVR.last().mode === 'standing at full size');
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.pickedBy.voice === 1, 'saying "go" stands you where the ring is');
    const at = s.spot; await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await p4.waitForTimeout(700); await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } })); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at.x, s.spot.z - at.z) > 10, 'the stick walks you along (' + Math.round(Math.hypot(s.spot.x - at.x, s.spot.z - at.z)) + ' m)');
    ok(await p4.evaluate(() => !document.getElementById('stick').hidden), 'the stick shows on a plain screen');
    await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(0, -51)); await p4.waitForTimeout(2600); /* (0.5.1: the panels are in rows of three, the first 51 degrees down) */
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.pickedBy.rest >= 1 && s.pickedBy.rest <= 2, 'resting the ring on a panel picks it, once (' + s.pickedBy.rest + ')');
    // a tile download that never answers: rest still picks panels while it waits, and it gives up after 10 s
    await p4.route(/elevation-tiles-prod\/terrarium\/15\//, () => {}); const rest0 = s.pickedBy.rest;
    await p4.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p4.waitForTimeout(600); await p4.evaluate(() => window.geoVR.tap()); await p4.waitForTimeout(400);
    await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(0, -58)); await p4.waitForTimeout(2600);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.pickedBy.rest > rest0, 'while a download hangs, resting on a panel still picks');
    await p4.evaluate(() => window.geoVR.look(0, -40)); await p4.waitForFunction(() => /No signal/.test(window.geoVR.last().detail.err), null, { timeout: 16000 }).catch(() => {});
    s = await p4.evaluate(() => window.geoVR.last());
    ok(/No signal/.test(s.detail.err), 'a download that never answers gives up with "No signal" (' + s.detail.err + ')');
    await p4.evaluate(() => window.geoVR.send({ pinchBuilds: false }));
    // the game controller: B back to the table, A picks, the left stick walks
    const btn = async (i) => { await p4.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await p4.waitForTimeout(150); await p4.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await p4.waitForTimeout(150); };
    await btn(1); await p4.waitForTimeout(1200); s = await p4.evaluate(() => window.geoVR.last()); const padTable = s.mode === 'on the table';
    await p4.evaluate(() => window.geoVR.look(0, -32)); await p4.waitForTimeout(500); await btn(0); await p4.waitForTimeout(1500); s = await p4.evaluate(() => window.geoVR.last());
    ok(padTable && s.mode === 'standing at full size' && s.pickedBy.pad === 1, 'a game controller: B goes back to the table, A picks');
    const at4 = s.spot; await p4.evaluate(() => { window.__pad.axes = [0, -1, 0, 0]; }); await p4.waitForTimeout(700); await p4.evaluate(() => { window.__pad.axes = [0, 0, 0, 0]; }); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at4.x, s.spot.z - at4.z) > 10, 'the controller\'s left stick walks you (' + Math.round(Math.hypot(s.spot.x - at4.x, s.spot.z - at4.z)) + ' m)');
    const rep4 = await p4.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Controls: rest \(panels\), tilt on/.test(rep4) && /voice 1/.test(rep4) && /controller on \(Xbox Wireless Controller/.test(rep4), 'the report says which controls were on and what picked');
    ok(errs.length === 0, 'nothing threw with the easier controls' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.8.0) the geology layer, on a plain screen: Macrostrat's tiles and its rock answer are made-up files (tests/fixtures)
    const p5 = await b.newPage({ viewport: { width: 844, height: 390 } }); p5.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p5.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let gtiles = 0, rockAsks = 0; const cors = { 'Access-Control-Allow-Origin': '*' };
    await p5.route(/tiles\.macrostrat\.org\//, (rt) => { gtiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'geology-tile.png'), contentType: 'image/png', headers: cors }); });
    await p5.route(/macrostrat\.org\/api\//, (rt) => { rockAsks++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'macrostrat-unit.json'), contentType: 'application/json', headers: cors }); });
    await p5.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
    await p5.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ geology: true, quakes: true })); } catch (e) {} });
    await p5.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await p5.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p5.evaluate(() => window.geoVR.look(0, -32)); await p5.waitForTimeout(1500); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.geology && s.geology.on && s.geology.tiles.asked >= 36 && s.geology.tiles.got === s.geology.tiles.asked && gtiles === s.geology.tiles.asked, 'geology on: the place is draped with map tiles (' + JSON.stringify(s.geology && s.geology.tiles) + ', ' + gtiles + ' fetched)');
    // at your feet, the pinch panel cycles moves you > builds detail > names the rock
    const panel = async () => { for (const yaw of [-22, -12, 0]) { await p5.evaluate((y) => window.geoVR.look(y, -70), yaw); await p5.waitForTimeout(400); await p5.evaluate((y) => window.geoVR.look(y, -52), yaw); await p5.waitForTimeout(500);
      const was = await p5.evaluate(() => JSON.stringify([window.geoVR.last().detail.on, window.geoVR.last().geology.rockMode])); await p5.evaluate(() => window.geoVR.tap()); await p5.waitForTimeout(1300);
      const now = await p5.evaluate(() => JSON.stringify([window.geoVR.last().detail.on, window.geoVR.last().geology.rockMode])); if (was !== now) return true; } return false; };
    const toDetail = await panel(); s = await p5.evaluate(() => window.geoVR.last());
    ok(toDetail && s.detail.on && s.mode === 'on the table', 'the pinch panel goes to "builds detail"');
    // a detail patch with geology on is draped too (its map tiles come one zoom finer, held to the layer's finest zoom)
    const before = s.geology.tiles.asked; await p5.evaluate(() => window.geoVR.look(0, -40)); await p5.waitForTimeout(900); await p5.evaluate(() => window.geoVR.tap());
    await p5.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 }); await p5.waitForTimeout(1200); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.detail.built >= 1 && s.geology.tiles.asked > before && s.geology.tiles.got === s.geology.tiles.asked, 'a detail patch with geology on is draped too (' + (s.geology.tiles.asked - before) + ' more map tiles, ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ' drawn)');
    const toRock = await panel(); s = await p5.evaluate(() => window.geoVR.last());
    ok(toRock && s.geology.rockMode && !s.detail.on, 'the pinch panel then reaches "names the rock"');
    const moves0 = s.moves; await p5.evaluate(() => window.geoVR.look(0, -32)); await p5.waitForTimeout(900); await p5.evaluate(() => window.geoVR.tap()); await p5.waitForFunction(() => window.geoVR.last().geology.picks >= 1, null, { timeout: 8000 }).catch(() => {});
    await p5.waitForTimeout(1300); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.geology.picks >= 1 && rockAsks >= 1 && s.moves === moves0 && s.mode === 'on the table', 'a pinch in rock mode names the unit and does not move you (' + s.geology.picks + ' named, ' + rockAsks + ' asked)');
    // the Settings switch is in the Map layers box, and writes geoLayers without losing a key it does not own
    const sw = await p5.evaluate(() => { const el = document.querySelector('#layerBox #layGeology'); if (!el) return null; const small = document.getElementById('layerNote').textContent; el.click(); return { small, saved: JSON.parse(localStorage.getItem('geoLayers')) }; });
    ok(sw && /Macrostrat \(CC BY 4\.0\)/.test(sw.small) && sw.saved.geology === false && sw.saved.quakes === true, 'the Settings switch is in the Map layers box, shows the credit and keeps other keys (' + JSON.stringify(sw && sw.saved) + ')');
    await p5.waitForTimeout(1500); s = await p5.evaluate(() => window.geoVR.last()); ok(s.geology && !s.geology.on && !s.geology.rockMode, 'switching geology off turns the layer (and rock mode) off');
    const asked1 = s.geology.tiles.asked; await p5.evaluate(() => document.querySelector('#layerBox #layGeology').click()); await p5.waitForTimeout(3500); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.geology.on && s.geology.tiles.asked > asked1 && s.geology.tiles.got === s.geology.tiles.asked, 'switching it on again redoes the pictures (' + (s.geology.tiles.asked - asked1) + ' more tiles)');
    const rep5 = await p5.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Geology: on, \d+ of \d+ map tiles drawn; [1-9]\d* rocks named/.test(rep5) && /Detail on demand[^\n]*\nGeology:/.test(rep5), 'the report has the Geology line after the Detail line (' + (/Geology: [^\n]*/.exec(rep5) || [''])[0] + ')');
    ok(errs.length === 0, 'nothing threw with the geology layer' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.9.0) the aerial photo layer, with a made-up photo tile (tests/fixtures/photo-tile.jpg; make-photo.py makes it)
    const p6 = await b.newPage({ viewport: { width: 844, height: 390 } }); p6.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p6.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let ptiles = 0, gt6 = 0, badOrder = 0;
    await p6.route(/basemap\.nationalmap\.gov\//, (rt) => { ptiles++; if (!/\/tile\/\d+\/\d+\/\d+$/.test(rt.request().url())) badOrder++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }); });
    await p6.route(/tiles\.macrostrat\.org\//, (rt) => { gt6++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'geology-tile.png'), contentType: 'image/png', headers: cors }); });
    await p6.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
    await p6.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true, quakes: true })); } catch (e) {} });
    await p6.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await p6.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p6.evaluate(() => window.geoVR.look(0, -32)); await p6.waitForTimeout(1500); s = await p6.evaluate(() => window.geoVR.last());
    ok(s.imagery && s.imagery.on && s.imagery.tiles.asked >= 36 && s.imagery.tiles.got === s.imagery.tiles.asked && ptiles === s.imagery.tiles.asked && badOrder === 0 && !s.geology.on, 'aerial photos on: the place is draped with photo tiles (' + JSON.stringify(s.imagery && s.imagery.tiles) + ', ' + ptiles + ' fetched, zoom/row/column order)');
    const pb = s.imagery.tiles.asked; await p6.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p6.waitForTimeout(900); await p6.evaluate(() => window.geoVR.tap());
    await p6.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 }); await p6.waitForTimeout(1200); s = await p6.evaluate(() => window.geoVR.last());
    ok(s.detail.built >= 1 && s.imagery.tiles.asked > pb && s.imagery.tiles.got === s.imagery.tiles.asked, 'a detail patch with photos on is draped too (' + (s.imagery.tiles.asked - pb) + ' more photo tiles, ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ' drawn)');
    const sw6 = await p6.evaluate(() => { const el = document.querySelector('#layerBox #layImagery'); if (!el) return null; const note = () => document.getElementById('layerNote').textContent, on = note(); el.click(); return { on, off: note(), saved: JSON.parse(localStorage.getItem('geoLayers')) }; });
    ok(sw6 && /USDA, USGS The National Map/.test(sw6.on) && !/USDA, USGS The National Map/.test(sw6.off) && sw6.saved.imagery === false && sw6.saved.quakes === true, 'the photos switch is in the Map layers box, shows the credit when on and keeps other keys (' + JSON.stringify(sw6 && sw6.saved) + ')');
    await p6.waitForTimeout(1500); s = await p6.evaluate(() => window.geoVR.last()); ok(s.imagery && !s.imagery.on, 'switching photos off turns the layer off');
    const a6 = s.imagery.tiles.asked; await p6.evaluate(() => { document.querySelector('#layerBox #layImagery').click(); document.querySelector('#layerBox #layGeology').click(); }); await p6.waitForTimeout(4500); s = await p6.evaluate(() => window.geoVR.last());
    ok(s.imagery.on && s.geology.on && s.imagery.tiles.asked > a6 && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.asked > 0 && s.geology.tiles.got === s.geology.tiles.asked && gt6 === s.geology.tiles.asked, 'photos and geology on together both drape (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ', geology ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ')');
    const rep6 = await p6.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Photos: on, \d+ of \d+ photo tiles drawn/.test(rep6) && /\nGeology: [^\n]*\nPhotos:/.test(rep6), 'the report has the Photos line after the Geology line (' + (/Photos: [^\n]*/.exec(rep6) || [''])[0] + ')');
    ok(errs.length === 0, 'nothing threw with the photo layer' + (errs.length ? ': ' + errs.join('; ') : ''));

    // (0.10.0) offline map packs. Routes are on the browser context, so the service worker's own requests are caught too.
    // The tile hosts answer with made-up files (tests/fixtures); later every tile host is cut off, as with no signal.
    const cx = await b.newContext({ viewport: { width: 844, height: 390 } }); let offNet = false, netHits = 0, cutOff = 0, apiHits = 0;
    if (process.env.THREE_DIR) await cx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    const tileRoute = (file, type) => (rt) => { if (offNet) { cutOff++; return rt.abort('internetdisconnected'); } netHits++; rt.fulfill({ path: path.join(__dirname, 'fixtures', file), contentType: type, headers: cors }); };
    await cx.route(/(s3\.amazonaws\.com\/elevation-tiles-prod|elevation\.nationalmap\.gov)\//, tileRoute('terrarium-tile.png', 'image/png'));
    await cx.route(/tiles\.macrostrat\.org\//, tileRoute('geology-tile.png', 'image/png'));
    await cx.route(/basemap\.nationalmap\.gov\//, tileRoute('photo-tile.jpg', 'image/jpeg'));
    await cx.route(/macrostrat\.org\/api\//, (rt) => { apiHits++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'macrostrat-unit.json'), contentType: 'application/json', headers: cors }); });
    const p7 = await cx.newPage(); p7.on('pageerror', (e) => errs.push(e.message));
    await p7.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('geoIntro', '1'); localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true, geology: true })); } } catch (e) {} });
    const base = 'http://localhost:' + port + '/index.html?webgl=1&mono=1';
    await p7.goto(base);
    const ctl = await p7.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller && navigator.serviceWorker.controller.state === 'activated', null, { timeout: 20000 }).then(() => true, () => false);
    ok(ctl, 'the service worker registers and controls the page');
    ok((/const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8')) || [])[1] === (/const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8')) || [])[2 - 1], 'sw.js and src/main.js name the same version (the shell cache is named by it)');
    const hasShell = await p7.evaluate(async () => { const k = await caches.keys(), c = await caches.open(k.find((x) => /^geo-shell-/.test(x))); return (await c.keys()).length; });
    ok(hasShell >= 10, 'the page\'s own files are kept for offline (' + hasShell + ' files)');
    const plan = await p7.evaluate(async () => { const m = await import('/src/packs.js'); const pl = { key: 'st-helens', tiles: '12/656-658/1453-1455' }, a = m.planPack(pl, { layers: ['imagery', 'geology'], detailKm: 1 }), n = m.planPack(pl, { layers: [], detailKm: 0 }), g = m.planPack(pl, { layers: ['geology'], detailKm: 0 });
      return { a: { n: a.urls.length, parts: a.parts, bytes: a.bytes, dup: a.urls.length - new Set(a.urls).size }, none: n.urls.length, geo: g.urls.length, here: m.planPack({ key: 'here', fix: { lat: 10, lon: 10 } }, { layers: [], detailKm: 0 }).urls.length, hereNo: m.planPack({ key: 'here' }, { layers: [], detailKm: 0 }).urls.length }; });
    ok(plan.a.n > 100 && plan.a.n < 600 && plan.a.dup === 0 && plan.a.parts.imagery === 36 + (plan.a.parts.imagery - 36) && plan.geo === 36 && plan.none === 0 && plan.a.parts.detail > 20 && plan.here === 9 && plan.hereNo === 0, 'planPack for a bundled place with both layers and 1 km detail gives a sensible list (' + JSON.stringify(plan.a.parts) + ', about ' + Math.round(plan.a.bytes / 1e6) + ' MB; geology alone ' + plan.geo + '; Where I am with no fix ' + plan.hereNo + ')');
    await p7.click('#openSettings'); await p7.waitForSelector('#offMain:not([hidden])');
    ok(await p7.evaluate(() => document.querySelector('#offMain .seg button[data-km="3"]').getAttribute('aria-pressed') === 'true'), 'the detail size starts at 3 km');
    const line = await p7.evaluate(() => ({ place: document.getElementById('offPlace').textContent, line: document.getElementById('offLine').textContent, img: document.getElementById('offImagery').checked, geo: document.getElementById('offGeology').checked }));
    ok(/Helens/.test(line.place) && /About \d+ MB/.test(line.line) && line.img && line.geo, 'Settings > Offline names the place, the layers default to the ones on, and shows the estimate (' + line.place + ': ' + line.line + ')');
    await p7.screenshot({ path: process.env.OFFLINE_SHOT || path.join(require('os').tmpdir(), 'offline-before.png') });
    await p7.click('#offSave'); await p7.waitForSelector('#offList .saved', { timeout: 60000 });
    const saved = await p7.evaluate(async () => { const m = await import('/src/packs.js'), c = await caches.open('geo-tiles'), l = m.listPacks(); return { cached: (await c.keys()).length, list: l, row: document.querySelector('#offList .saved').textContent }; });
    const want = await p7.evaluate(async () => { const m = await import('/src/packs.js'); return m.planPack({ key: 'st-helens', tiles: '12/656-658/1453-1455' }, { layers: ['imagery', 'geology'], detailKm: 3 }).urls.length; });
    ok(saved.list.length === 1 && saved.list[0].tiles === want && saved.cached === want && saved.list[0].failed === 0 && saved.list[0].detailKm === 3 && /Saved/.test(saved.row) && netHits >= want, 'Save fills the cache with every planned tile and lists the pack (' + saved.cached + ' of ' + want + ' tiles, ' + saved.list[0].failed + ' failed, ' + Math.round(saved.list[0].bytes / 1e3) + ' KB; row "' + saved.row + '")');
    await p7.screenshot({ path: process.env.OFFLINE_SHOT || path.join(require('os').tmpdir(), 'offline-after.png') });
    // no signal: every tile host is cut off; the page is reopened, draped with geology and photos, and a detail patch is built
    offNet = true; cutOff = 0; await p7.goto(base + '&auto=1');
    await p7.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p7.evaluate(() => window.geoVR.look(0, -32)); await p7.waitForTimeout(2500); s = await p7.evaluate(() => window.geoVR.last());
    ok(s.imagery.on && s.geology.on && s.imagery.tiles.asked >= 36 && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.got === s.geology.tiles.asked && s.geology.tiles.asked >= 36, 'with no signal the place drapes fully from saved tiles (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ', geology ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ')');
    await p7.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -26); }); await p7.waitForTimeout(900); await p7.evaluate(() => window.geoVR.tap()); /* (-26: the ring is near the place's middle, inside the 3 km square) */
    await p7.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 20000 }); await p7.waitForTimeout(1500); s = await p7.evaluate(() => window.geoVR.last());
    ok(s.detail.built >= 1 && !s.detail.err && s.imagery.tiles.failed === 0 && s.geology.tiles.failed === 0, 'with no signal a detail patch inside the saved square builds, draped (' + s.detail.built + ' built' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
    const rep7 = await p7.evaluate(() => window.geoVR.offline().then(() => { window.geoVR.stop(); return new Promise((r) => setTimeout(() => r(document.getElementById('txt').value), 600)); }));
    const m7 = /Offline: 1 place saved \(\d+ MB\); this run (\d+) tiles from saved packs, (\d+) from the network/.exec(rep7);
    ok(m7 && +m7[1] > 70 && +m7[2] === 0 && cutOff === 0, 'the report says how many tiles came from saved packs and none from the network (' + (/Offline: [^\n]*/.exec(rep7) || [''])[0] + '; ' + cutOff + ' reached the cut-off network)');
    // delete: the pack's tiles go
    await p7.goto(base); await p7.waitForSelector('#openSettings'); await p7.click('#openSettings'); await p7.waitForSelector('#offList .saved button');
    await p7.click('#offList .saved button'); await p7.waitForFunction(() => document.getElementById('offList').hidden, null, { timeout: 10000 });
    const gone = await p7.evaluate(async () => ({ cached: (await (await caches.open('geo-tiles')).keys()).length, list: JSON.parse(localStorage.getItem('geoPacks') || '[]').length, lists: (await (await caches.open('geo-packs')).keys()).length }));
    ok(gone.cached === 0 && gone.list === 0 && gone.lists === 0, 'Delete empties that pack\'s tiles and its list entry (' + JSON.stringify(gone) + ')');
    // Where I am with no fix says it needs the location first; the app (no service worker) says offline is for the browser only
    await p7.evaluate(() => { localStorage.setItem('geoSite', 'here'); }); await p7.goto(base); await p7.waitForSelector('#openSettings'); await p7.click('#openSettings'); await p7.waitForSelector('#offWarn:not([hidden])');
    ok(/needs your location first/.test(await p7.textContent('#offWarn')), 'Where I am with no fix says it needs your location first');
    const p8 = await cx.newPage(); p8.on('pageerror', (e) => errs.push(e.message)); await p8.addInitScript(() => { try { localStorage.setItem('geoIntro', '1'); } catch (e) {} window.Capacitor = { getPlatform: () => 'ios' }; });
    await p8.goto('http://localhost:' + port + '/index.html?webgl=1&mono=1'); await p8.click('#openSettings'); await p8.waitForSelector('#offOld:not([hidden])');
    ok(/browser version only/.test(await p8.textContent('#offOld')) && await p8.evaluate(() => document.getElementById('offMain').hidden), 'inside the app the Offline section says it is for the browser version only');
    ok(errs.length === 0, 'nothing threw with offline packs' + (errs.length ? ': ' + errs.join('; ') : ''));
  } catch (e) { ok(false, 'the check ran to its end: ' + e.message); }
  await b.close(); server.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
});
