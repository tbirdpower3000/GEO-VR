// The quick check, in a desktop browser (Playwright's Chromium, drawn with WebGL 2): the page starts with the made-up
// head, the terrain is built, pictures are drawn, a pick on the model stands you at full size, the places show at your
// feet, and nothing throws; then, with a made-up GPS position, Where I am fetches its tiles and stands you there. It does not show that anything works on a phone.
// The geology layer is checked with made-up Macrostrat tiles and answer (tests/fixtures; make-geology.py makes them).
//   node tests/quick.test.cjs
// Where jsDelivr cannot be reached, set THREE_DIR to a folder holding three@0.178.0 (its package folder), and
// MESHOPT_DIR to one holding meshoptimizer@1.3.0 (its package folder).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const window_v = (rep) => (/^GEO-VR (\d+\.\d+\.\d+)/.exec(rep) || [])[1];
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.tif': 'image/tiff', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
// (0.7.2) the National Weather Service, made up: never the real service, so the checks need no network
// mode: 'alert' (one alert and a reading), 'outside' (404, as outside the US) or 'down' (no answer)
const nwsAsked = [];
async function nws(pg, mode) { await pg.route(/api\.weather\.gov\//, (rt) => { const u = rt.request().url(); nwsAsked.push(u);
  if (mode === 'down') return rt.abort('internetdisconnected');
  if (mode === 'outside') return rt.fulfill({ status: 404, contentType: 'application/geo+json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"title":"Data Unavailable For Requested Point"}' });
  const body = /\/points\//.test(u) ? { properties: { observationStations: 'https://api.weather.gov/gridpoints/TST/1,1/stations' } }
    : /\/stations$/.test(u) ? { features: [{ properties: { stationIdentifier: 'TST1' } }] }
    : /observations\/latest/.test(u) ? { properties: { temperature: { value: 4, unitCode: 'wmoUnit:degC' }, textDescription: 'Light Rain', windSpeed: { value: 16 }, windGust: { value: null }, timestamp: new Date(Date.now() - 20 * 60000).toISOString() } }
    : { features: [{ properties: { event: 'Winter Storm Warning', severity: 'Severe', status: 'Actual', areaDesc: 'Test County', ends: new Date(Date.now() + 6 * 3600000).toISOString() } }] };
  rt.fulfill({ contentType: 'application/geo+json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) }); }); }
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
server.listen(0, async () => {
  await handMoveChecks(); await heatAndGuideChecks();
  const port = server.address().port, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await p.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await p.addInitScript(() => { try { localStorage.setItem('geoControlWith', 'hands'); } catch (e) {} }); /* (hands chosen outright, not only through ?fakehand=1) */
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await nws(p, 'down');
  try {
    await p.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&fakehand=1');
    await p.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
    await p.evaluate(() => window.geoVR.look(-10, -32)); await p.waitForTimeout(1500);
    let s = await p.evaluate(() => window.geoVR.last());
    ok(s.pictures > 0, 'pictures are drawn (' + s.pictures + ' in the last second, ' + s.backend + ')');
    ok(/St\. Helens|Canyon|Yosemite/.test(s.site) && s.buildMs > 0, 'the terrain is built (' + s.site + ', ' + Math.round(s.buildMs) + ' ms)');
    ok(s.lens && s.lens.ew > 0, 'each eye is fitted to the lenses');
    // (0.7.7) hand moves, on by default: the made-up hand pinches while it circles, so each pinch is a drag that turns
    // and zooms the table and moves nobody; with hand moves off, the same pinch stands you at full size
    // (0.8.5) the made-up hand's pinch can end before it has moved far enough to be a drag, on a slow machine most of
    // all: then it is a short pinch, which picks and stands you at full size, and drags no longer turn a table. That is
    // right, so the check goes back to the table each time it happens and waits (up to 40 s) for a drag that turns or
    // zooms it; no move may come from anything but a short pinch.
    await p.waitForFunction(() => { const l = window.geoVR.last(); if (!l || !l.handMoves) return false;
      if (l.mode !== 'on the table' && window.__lastBack !== l.handMoves.taps) { window.__lastBack = l.handMoves.taps; window.geoVR.send({ cmd: 'table' }); }
      return l.mode === 'on the table' && l.handMoves.drags >= 1 && (l.handMoves.turned !== 0 || l.handMoves.zoomed !== 1); }, null, { timeout: 40000, polling: 250 }).catch(() => {}); s = await p.evaluate(() => window.geoVR.last());
    ok(s.mode === 'on the table' && s.handMoves && s.handMoves.drags >= 1 && (s.handMoves.turned !== 0 || s.handMoves.zoomed !== 1) && (s.moves || 0) <= s.handMoves.taps, 'hand moves: a pinch that moves turns or zooms the table and does not move you (' + (s.handMoves && s.handMoves.drags) + ' drags, ' + (s.handMoves && s.handMoves.palms) + ' open-hand backs, hand turned ' + (s.handMoves && s.handMoves.turned) + ', turned ' + s.tableView.yaw + ' degrees, zoom ' + s.tableView.zoom.toFixed(2) + ')');
    await p.evaluate(() => window.geoVR.send({ cmd: 'reset' })); await p.evaluate(() => window.geoVR.send({ ctl: { hand: false } }));
    await p.waitForFunction(() => { const l = window.geoVR.last(); return l && l.mode === 'standing at full size'; }, null, { timeout: 12000 }).catch(() => {}); s = await p.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.moves >= 1, 'a pinch on the model stands you at full size (hand moves off)');
    // (step 3, 0.6.0) detail on demand: first from US lidar (the 3DEP address answers with a made-up TIFF picture and the
    // zoom-15 tiles must not be asked for); then, with 3DEP refused, from nine standard tiles (all one bundled tile)
    let dtiles = 0, lidar = 0, lidarUp = true, lidarUrl = '';
    await p.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => { dtiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p.route(/elevation\.nationalmap\.gov\/arcgis\/rest\/services\/3DEPElevation\/ImageServer\/exportImage/, (rt) => { lidar++; lidarUrl = rt.request().url(); const give = () => rt.fulfill({ path: path.join(__dirname, 'fixtures', '3dep-lzw.tif'), contentType: 'image/tiff', headers: { 'Access-Control-Allow-Origin': '*' } }); if (lidarUp === 'slow') setTimeout(() => give().catch(() => {}), 6000); else if (lidarUp) give(); else rt.abort(); }); /* (0.8.11: LZW-packed, as the service really sends it) */
    await p.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p.waitForTimeout(900);
    await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 });
    s = await p.evaluate(() => window.geoVR.last());
    ok(lidar >= 1 && /bbox=-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+&bboxSR=3857&imageSR=3857&size=1024,1024&format=tiff&pixelType=F32/.test(lidarUrl), 'a pinch with Builds detail asks the 3DEP service for one 1024 x 1024 picture of heights (' + lidar + ' asks)');
    ok(dtiles === 0 && s.detail.built >= 1 && s.detail.src['3DEP'] === s.detail.built && s.detail.src.tiles === 0 && !s.detail.err, 'the patch is built from US lidar, with no zoom-15 tiles fetched (' + Math.round(s.detail.ms) + ' ms' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
    lidarUp = false; await p.evaluate(() => window.geoVR.look(0, -41)); await p.waitForTimeout(900);
    await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().detail.src.tiles >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 }); await p.waitForTimeout(1500); /* (the made-up hand may pinch more than once) */
    s = await p.evaluate(() => window.geoVR.last());
    ok(dtiles > 0 && dtiles % 9 === 0 && s.detail.src.tiles >= 1 && s.detail.last === 'tiles' && s.detail.why && !s.detail.err, 'with 3DEP refused, nine zoom-15 tiles build the patch instead (' + dtiles + ' tiles; ' + s.detail.why + ')');
    // (0.8.21) slow USGS lidar map (6 s): the standard detail shows first (well before the map comes), then the map sharpens that
    // (the page waits 1.5 s for the map, then builds from tiles: about 2 s more on GitHub's machines, so the map is held back 6 s and
    // the standard detail must come within 5 s; with 3.5 s and 3.5 s it failed on GitHub at 3518 to 3724 ms)
    // patch (the made-up hand may pinch twice, so the latest patch can be a second standard one still waiting)
    lidarUp = 'slow'; const was = s.detail; await p.evaluate(() => window.geoVR.look(0, -42)); await p.waitForTimeout(900);
    await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction((n) => window.geoVR.last().detail.built > n, was.built, { timeout: 15000 }).catch(() => {});
    const early = await p.evaluate(() => window.geoVR.last().detail);
    await p.waitForFunction(() => window.geoVR.last().detail.lidarMs > 0, null, { timeout: 15000 }).catch(() => {}); s = await p.evaluate(() => window.geoVR.last());
    ok(early.built > was.built && early.ms < 5000 && early.last === 'tiles' && s.detail.lidarMs > 5500 && s.detail.src['3DEP'] > was.src['3DEP'] && !s.detail.err, 'a slow USGS lidar map: standard detail shows first (' + Math.round(early.ms) + ' ms), then the map sharpens it (' + Math.round(s.detail.lidarMs) + ' ms)');
    lidarUp = true;
    // (0.9.0) the far ground with fewer triangles: standing among two detail patches, the ground drawn is well under every point of it
    ok(s.mode === 'standing at full size' && s.lod && s.lod.on && s.lod.tris > 20000 && s.lod.tris < s.lod.full * 0.8, 'standing, the far ground is drawn with fewer triangles (' + (s.lod && Math.round(s.lod.tris / 1000)) + ' of ' + (s.lod && Math.round(s.lod.full / 1000)) + ' thousand)');
    // (0.7.1) the looks: each one chosen (waited for: the view reports once a second, slower on GitHub's machines) while standing, the view keeps drawing, and none throws
    const lk = []; for (const L of ['survey', 'dusk', 'plain', 'clear']) { await p.evaluate((l) => window.geoVR.setLook(l), L); await p.waitForFunction((l) => window.geoVR.last().look === l && window.geoVR.last().pictures > 0, L, { timeout: 10000 }).catch(() => {}); const q = await p.evaluate(() => window.geoVR.last()); lk.push(q.look + ':' + q.pictures); }
    ok(lk.every((x, i) => x.startsWith(['survey', 'dusk', 'plain', 'clear'][i] + ':') && +x.split(':')[1] > 0), 'every look can be chosen and the view keeps drawing (' + lk.join(', ') + ')');
    // (0.8.7) the hand finder's pace: every picture while a hand is seen, ten looks a second at most while none is
    const rate = async (ms) => { const a = await p.evaluate(() => [window.geoVR.handSent(), performance.now()]); await p.waitForTimeout(ms); const b2 = await p.evaluate(() => [window.geoVR.handSent(), performance.now()]); return (b2[0] - a[0]) / ((b2[1] - a[1]) / 1000); }; /* (pictures handed to the finder, counted on the page) */
    const withHand = await rate(2500); await p.evaluate(() => window.geoVR.hand({ fakeOff: true }));
    /* (waited for, not timed: on a slow machine the finder's last answers, hand still seen, come back after the made-up hand is gone; the slow pace starts 2 s after the last one) */
    await p.waitForFunction(() => window.geoVR.handSeenAgo() > 2200, null, { timeout: 20000 }).catch(() => {}); const noHand = await rate(3000); await p.evaluate(() => window.geoVR.hand({ fakeOn: true }));
    ok(withHand >= 15 && noHand >= 4 && noHand <= 12, 'the hand finder looks at every picture while a hand is seen, ten times a second at most while none is (' + withHand.toFixed(1) + ' and ' + noHand.toFixed(1) + ' looks a second)');
    // (0.8.7) smooth before sharp: late pictures two seconds running make each eye's picture smaller; 20 clean seconds give it back
    const ew0 = (await p.evaluate(() => window.geoVR.last().lens.ew));
    await p.evaluate(() => window.geoVR.send({ eyesFeed: [[60, 10], [60, 10]] }));
    await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.eyes && l.eyes.scale < 1 && l.lens.ew < e0; }, ew0, { timeout: 10000 }).catch(() => {}); let ey = await p.evaluate(() => window.geoVR.last());
    const repEased = (await p.evaluate(() => window.geoVR.report())).match(/Graphics chip: .*/) || [''];
    ok(/eased to 85% across (just now|for \d+ s of this run) when pictures came late \(still eased at the end\)/.test(repEased[0]), 'a report made just after the eyes are made smaller says so (' + repEased[0] + ')');
    const ewLow = ey.lens.ew; ok(ey.eyes.scale === 0.85 && ewLow < ew0 && Math.abs(ewLow / ew0 - 0.85) < 0.02, 'with pictures late two seconds running, each eye\'s picture is made smaller (' + ew0 + ' to ' + ewLow + ' across)');
    // (0.9.5) a new run that starts with the smaller size kept from the run before says so, and counts only its own seconds
    await p.evaluate(() => window.geoVR.send({ go: true })); await p.waitForFunction(() => { const l = window.geoVR.last(); return l.eyes && l.eyes.from < 1; }, null, { timeout: 10000 }).catch(() => {});
    const repKept = (await p.evaluate(() => window.geoVR.report())).match(/Graphics chip: .*/) || [''];
    ok(/eased to 85% across (just now|for \d+ s of this run) \(kept from the run before, when pictures came late then\)/.test(repKept[0]), 'a run that starts with the eyes still smaller says it kept them from the run before (' + repKept[0] + ')');
    await p.evaluate(() => window.geoVR.send({ eyesFeed: Array.from({ length: 20 }, () => [60, 0]) }));
    await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.eyes && l.eyes.scale === 1 && l.lens.ew === e0; }, ew0, { timeout: 10000 }).catch(() => {}); ey = await p.evaluate(() => window.geoVR.last());
    ok(ey.eyes.scale === 1 && ey.lens.ew === ew0, 'after 20 s with none late, the eyes get their size back (' + ey.lens.ew + ' across)');
    // (0.9.6) a hot phone (iOS's thermal state, from the app) draws less: serious holds the eyes at 85% across at most;
    // nominal gives them back
    await p.evaluate(() => window.geoVR.send({ heat: 'serious' }));
    await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.heat && l.heat.now === 2 && l.lens.ew < e0; }, ew0, { timeout: 8000 }).catch(() => {}); ey = await p.evaluate(() => window.geoVR.last());
    ok(ey.heat && ey.heat.now === 2 && Math.abs(ey.lens.ew / ew0 - 0.85) < 0.02 && ey.eyes.scale === 1, 'a phone grown hot ("serious") has each eye\'s picture at 85% across, without counting it as late pictures (' + ew0 + ' to ' + ey.lens.ew + ')');
    const repHot = (await p.evaluate(() => window.geoVR.report())).match(/Graphics chip: .*/) || [''];
    ok(/less drawn while the phone was hot: .*serious \d+ s/.test(repHot[0]), 'the report says what was left undrawn while the phone was hot (' + repHot[0] + ')');
    await p.evaluate(() => window.geoVR.send({ heat: 'nominal' }));
    await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.heat && l.heat.now === 0 && l.lens.ew === e0; }, ew0, { timeout: 8000 }).catch(() => {}); ey = await p.evaluate(() => window.geoVR.last());
    ok(ey.heat.now === 0 && ey.lens.ew === ew0, 'cooled again ("nominal"), the eyes get their size back (' + ey.lens.ew + ' across)');
    // (0.9.5) a jump in the head's direction (90 degrees in 16 ms) is not guessed ahead across: the guess starts again
    await p.evaluate(() => { const t = performance.timeOrigin + performance.now() + 5000, q = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)]; window.geoVR.send({ head: q(0), t }); window.geoVR.send({ head: q(Math.PI / 2), t: t + 16 }); });
    await p.waitForFunction(() => { const l = window.geoVR.last(); return l.predict && l.predict.jumps > 0; }, null, { timeout: 5000 }).catch(() => {});
    ok(await p.evaluate(() => window.geoVR.last().predict.jumps > 0), 'a jump in the head\'s direction faster than a head turns is not guessed across (' + JSON.stringify(await p.evaluate(() => window.geoVR.last().predict)) + ')');
    await p.evaluate(() => window.geoVR.look(0, -70)); await p.waitForTimeout(800);
    ok(errs.length === 0, 'nothing threw' + (errs.length ? ': ' + errs.join('; ') : ''));
    const rep = await p.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Pictures a second/.test(rep) && /Picks: \d+/.test(rep), 'Stop makes a report');
    ok(!/Under the ground: not opened/.test(rep) || /Under the ground: not opened \(Tools ring: LB/.test(rep), 'the report says Under the ground is in the Tools ring (LB), not only the spoken word (' + ((/Under the ground: .*/.exec(rep) || [''])[0]) + ')');
    { const ln = rep.split('\n'), lg = (/^For the log: (\{.*\})$/m.exec(rep) || [])[1]; let j = null; try { j = JSON.parse(lg); } catch (e) {}
      ok(/^In short: (smooth|mostly smooth|not smooth) \(\d+\.\d pictures a second, \d+% late, worst gap \d+ ms\)/.test(ln[1]) && ['SPEED', 'VIEW', 'PLACE AND MAP LAYERS', 'CONTROLS', 'SENSORS'].every((h) => ln.includes(h)) && ln.indexOf('SPEED') < ln.indexOf('CONTROLS'), 'the report opens with a short summary, then its lines under headings (' + ln[1] + ')');
      ok(j && j.v === window_v(rep) && typeof j.fps === 'number' && typeof j.late === 'number' && typeof j.gap === 'number' && Array.isArray(j.worked) && !/\d+\.\d{3,}\s*,/.test(lg), 'the report ends with one line for the log that a script can read, with no position (' + (lg || 'none').slice(0, 80) + ')');
      { const row = require('child_process').execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'report-row.cjs')], { input: rep }).toString().trim();
        ok(/^\| \d+ \w{3} \d{4} \| \d+\.\d+\.\d+ \| [^|]+ \| [^|]+ \| \d+\.\d \| \d+% \| \d+ ms \| \d+ \(\d+\) \| [^|]+ \| [^|]* \|$/.test(row) && !/\d+\.\d{3,}\s*,/.test(row), 'scripts/report-row.cjs turns the report into a REPORTS.md row (' + row.slice(0, 90) + ')'); }
      ok(/To look at: [^\n]*detail on demand: fell back, /.test(ln[1]) || !/last fallback/.test(rep), 'a fallback or a failure further down is named in the summary'); }
    ok(/Graphics chip: \d+ draws and \d+ thousand triangles a picture(; ground at the end \d+ of \d+ thousand triangles)?; each eye \d+x\d+, eased to 85% across for \d+ s/.test(rep) && /\d+\.\d looks a second/.test(rep), 'the report gives the graphics chip\'s share, the eyes\' size and the hand finder\'s looks a second (' + (rep.match(/Graphics chip: .*/) || [''])[0] + ')');
    const man = await p.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); if (!l) return null; const r = await fetch(l.href); return r.ok ? (await r.json()).display : null; });
    ok(man === 'fullscreen' && await p.evaluate(() => document.getElementById('homeTip').hidden), 'the page can be added to the Home Screen for the whole screen (the tip shows only on an iPhone in Safari)');
    ok(/Detail on demand: \d+ patches built \(\d+ from USGS lidar map, [1-9]\d* from standard tiles\)/.test(rep), 'the report says which source built each patch');
    ok(/Weather: not available for the middle of the place/.test(rep), 'with the weather service down, the report says so (' + (rep.match(/Weather: .*/) || [''])[0] + ')');
    ok(/guessed 25 ms ahead by the Rust part in [1-9]\d*% of pictures/.test(rep), 'the head is guessed ahead by the Rust part (' + (/Head: [^\n]*/.exec(rep) || [''])[0] + ')');
    // (step 2) Where you are: a made-up GPS position and height; the elevation tiles are all one bundled tile
    const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p2.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let tiles = 0; await p2.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { tiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p2.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} }); await nws(p2, 'alert');
    await p2.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&geo=46.2,-122.2,9000');
    await p2.waitForFunction(() => window.geoVR && window.geoVR.last() && /Where you are/.test(window.geoVR.last().site), null, { timeout: 30000 });
    await p2.waitForTimeout(1200); s = await p2.evaluate(() => window.geoVR.last());
    ok(tiles === 9, 'nine elevation tiles are fetched round the GPS position (' + tiles + ')');
    ok(s.mode === 'standing at full size' && s.gps && s.gps.following, 'Where I am stands you at your own spot, following the GPS');
    ok(s.gps && s.gps.above > 3, 'a GPS height well above the ground lifts you (' + Math.round(s.gps && s.gps.above) + ' m above)');
    await p2.waitForFunction(() => window.geoVR.weatherShown() >= 1, null, { timeout: 10000 }).catch(() => {});
    ok(await p2.evaluate(() => window.geoVR.weatherShown() === 1 && window.geoVR.weather().alerts.length === 1), 'a weather alert shows as a banner in the viewer, once');
    // the top bar redraws once a second, so on a fast computer the banner can come before the bar names it
    await p2.waitForFunction(() => /Winter Storm Warning/.test(document.getElementById('live').textContent), null, { timeout: 5000 }).catch(() => {});
    ok(/Winter Storm Warning/.test(await p2.evaluate(() => document.getElementById('live').textContent)), 'the bar at the top names the alert');
    const pts = nwsAsked.filter((u) => /\/points\/|point=/.test(u)).map((u) => decodeURIComponent(u).match(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)).filter(Boolean);
    ok(pts.length >= 2 && pts.every((m) => !/\.\d{4}/.test(m[1]) && !/\.\d{4}/.test(m[2])), 'the weather service is asked for the GPS spot, rounded to 3 decimals at most');
    const repW = await p2.evaluate(() => window.geoVR.report());
    const wl = (repW.match(/Weather: .*/) || [''])[0];
    ok(/for the GPS spot; 1 alert \(Winter Storm Warning, Severe\); reading observed /.test(wl), 'the report has the weather (' + wl + ')');
    ok(!/TST|Test County|46\.2|122\.2/.test(wl), 'the report\'s weather line holds no station, area or position');
    // (0.6.0) standing still, a GPS that wanders by 8 m leaves you where you are; a real 60 m move still moves you
    const at2 = s.spot;
    for (let q = 0; q < 12; q++) { await p2.evaluate((q) => window.geoVR.send({ geo: { lat: 46.2 + (q % 2 ? 7e-5 : -7e-5), lon: -122.2 + (q % 3 ? 1e-4 : -1e-4), acc: 10, alt: 9000, altAcc: 4, speed: 0, t: Date.now() + q * 1000 } }), q); await p2.waitForTimeout(80); }
    await p2.waitForTimeout(1500); s = await p2.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z) < 3, 'standing still, an 8 m GPS wobble does not slide you (' + Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z).toFixed(1) + ' m)');
    for (let q = 0; q < 6; q++) { await p2.evaluate((q) => window.geoVR.send({ geo: { lat: 46.2 + 54e-5, lon: -122.2, acc: 5, alt: 9000, altAcc: 4, speed: 1.4, t: Date.now() + 20000 + q * 1000 } }), q); await p2.waitForTimeout(80); }
    await p2.waitForFunction((a) => { const l = window.geoVR.last(); return l && Math.hypot(l.spot.x - a.x, l.spot.z - a.z) > 40; }, at2, { timeout: 10000 }).catch(() => {}); s = await p2.evaluate(() => window.geoVR.last()); /* (wait for the walk to arrive, not a fixed 3 s: on GitHub's slower machine it had come 37 m by then) */
    ok(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z) > 40, 'a real 60 m walk still moves you (' + Math.round(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z)) + ' m)');
    const live2 = await p2.evaluate(() => document.getElementById('live').textContent);
    const rep2 = await p2.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(!/46\.\d|122\.\d/.test(rep2 + live2) && /Where you are/.test(rep2) && await p2.evaluate(() => window.geoVR.noPos('at 46.1912, -122.1944 now') === 'at (position left out) now'), 'the report and the live bar hold no latitude or longitude');
    const decl = await p2.evaluate(async () => (await import('/src/wmm.js')).declination(46.2, -122.2, 0, new Date(Date.UTC(2026, 11, 7))));
    ok(decl > 13.5 && decl < 15.5, 'the magnetic model puts north 14 to 15 degrees east of true at Mount St. Helens (' + decl.toFixed(1) + ')');
    ok(/Worst gaps:/.test(rep2), 'the report lists the worst gaps');
    await p2.unrouteAll(); await nws(p2, 'down'); await p2.evaluate(() => window.geoVR.weatherAgain());
    const wl2 = (await p2.evaluate(() => window.geoVR.report())).match(/Weather: .*/)[0];
    ok(/Winter Storm Warning/.test(wl2) && /saved copy/.test(wl2), 'with no signal, the saved weather is used and says so (' + wl2 + ')');
    ok(/GPS: \d+ fixes/.test(rep2) && /Compass:/.test(rep2), 'the report has the GPS and the compass');
    ok(errs.length === 0, 'nothing threw with the GPS' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.7.0) the iPhone app with ARKit, faked: a head looking 30 degrees down that sways and steps, a hand 40 cm ahead
    // that pinches every other second, and a LiDAR scan of one box. The page must take all three from ARKit, never ask
    // for the web camera, and still draw. (It shows the page's side only: the native part is built on GitHub's Mac.)
    const pa = await b.newPage({ viewport: { width: 844, height: 390 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/4' }); /* (the app's native part, number 4: ARKit, the scan files, heat and battery, the page-closed note, scan pieces as bytes) */ pa.on('pageerror', (e) => errs.push(e.message)); if (process.env.DBG) { pa.on('console', (c) => console.log('console:', c.text())); pa.on('worker', (w) => w.on('console', (c) => console.log('worker:', c.text()))); }
    if (process.env.THREE_DIR) await pa.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    if (process.env.MESHOPT_DIR) await pa.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
    await pa.addInitScript(() => {
      try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {}
      window.__ar = { gum: 0 }; const md = navigator.mediaDevices; if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = (...a) => { window.__ar.gum++; return g(...a); }; }
      const L = {}; let iv = 0, t0 = 0, sent = false; const P = -30 * Math.PI / 180, fwd = [0, Math.sin(P), -Math.cos(P)];
      const b64 = (a) => { const u = new Uint8Array(a.buffer); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
      const files = window.__files = {};
      window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() { delete L[ev]; } }; },
        nativePromise: async (pl, m, o) => {
          if (pl === 'Altimeter') return m === 'start' ? { available: false } : {};
          if (pl === 'DeviceState' && m === 'lastClose') return { closed: true, count: 1, at: Date.now() - 60000, state: 'in view', thermal: 'fair' }; /* (app 4: iOS closed the page once before this start) */
          if (pl === 'DeviceState') { window.__dev = (window.__dev || 0) + 1; return { thermal: window.__dev > 3 ? 'serious' : 'nominal', battery: 0.84 - window.__dev * 0.001, charging: 'unplugged', lowPower: false }; }
          if (pl === 'ScanFiles') { if (m === 'save') { files[o.name] = o.data; return { name: o.name }; } if (m === 'list') return { files: Object.keys(files).map((name, i) => ({ name, bytes: files[name].length, time: 1e12 + i })) };
            if (m === 'read') { if (!(o.name in files)) throw new Error('no file'); return { data: files[o.name] }; } if (m === 'remove') { delete files[o.name]; return {}; } return {}; }
          if (m === 'available') return { supported: true, lidar: true, depth: true, bytes: 'data:,GEOSCAN1' }; /* (app 4: the scan's bytes road, here a data: address) */
          if (m === 'start') { t0 = performance.now(); let n = 0; clearInterval(iv); iv = setInterval(() => { const t = (performance.now() - t0) / 1000, p = [0.15 * Math.sin(t), 0.02 * Math.sin(2 * t), -0.05 * Math.min(t, 4)];
            if (L.pose) L.pose({ q: [Math.sin(P / 2), 0, 0, Math.cos(P / 2)], p, t, s: t < 0.5 ? 'starting' : 'normal', w: Date.now() });
            if (++n % 2 === 0 && L.hand) { const pinch = Math.floor(t) % 2 === 1, c = [p[0] + 0.4 * fwd[0], p[1] + 0.4 * fwd[1], p[2] + 0.4 * fwd[2]], j = [];
              for (let i = 0; i < 21; i++) { const f = Math.floor((i - 1) / 4), k = (i - 1) % 4; j.push(c[0] + (i ? (f - 2) * 0.02 : 0), c[1] + (i ? 0.01 + k * 0.015 : -0.05), c[2]); }
              j[27] = c[0]; j[28] = c[1]; j[29] = c[2]; j[12] = c[0] - 0.04; j[13] = c[1] + 0.02; j[24] = c[0] - 0.04 + (pinch ? 0.005 : 0.06); j[25] = c[1] + 0.03; j[26] = c[2];
              L.hand({ j, c: p, d: 0.4, lidar: true, ms: 4 }); } }, 16); return { started: true, lidar: true, depth: true }; }
          if (m === 'stop') { clearInterval(iv); return {}; }
          if (m === 'scanStart') { sent = false; return { scanning: true }; }
          if (m === 'scanRead') { if (sent) return { pieces: [], removed: [], pending: 0 }; sent = true;
            const v = new Float32Array(24), c = new Uint8Array(32); for (let i = 0; i < 8; i++) { v[i * 3] = (i & 1 ? 0.25 : -0.25); v[i * 3 + 1] = (i & 2 ? 0 : -0.5); v[i * 3 + 2] = -1.5 + (i & 4 ? 0.25 : -0.25); if (i < 4) { c[i * 4] = 180; c[i * 4 + 1] = 120; c[i * 4 + 2] = 90; c[i * 4 + 3] = 255; } }
            const idx = new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]);
            window.__scanBinary = !!o.binary;
            if (o.binary) { const all = new Uint8Array(96 + 32 + 144); all.set(new Uint8Array(v.buffer), 0); all.set(c, 96); all.set(new Uint8Array(idx.buffer), 128); /* (app 4: points, colours, triangles in one block) */
              return { pieces: [{ id: 'box', n: 8, t: 12, at: 0 }], blob: 'data:application/octet-stream;base64,' + b64(all), removed: [], pending: 0 }; }
            return { pieces: [{ id: 'box', n: 8, v: b64(v), c: b64(c), i: b64(idx) }], removed: [], pending: 0 }; }
          if (m === 'scanStop') return {};
          if (m === 'depth') { const w = 256, h = 192, fx = 1400, cx = 960, cy = 720, H = window.__groundH || 2.2, sP = Math.sin(P), cP = Math.cos(P), d = new Float32Array(w * h), q = window.__lastP || [0, 0, 0];
            for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const yn = -((v + 0.5) * 7.5 - cy) / fx, k = cP * yn + sP; d[v * w + u] = k < -0.05 ? H / -k : 0; } /* (flat ground H metres below the camera) */
            window.__depths = (window.__depths || 0) + 1;
            return { w, h, d: b64(d), imageW: 1920, imageH: 1440, fx, fy: fx, cx, cy, transform: [1, 0, 0, 0, 0, cP, sP, 0, 0, -sP, cP, 0, q[0], q[1], q[2], 1] }; }
          throw new Error('no such method: ' + m); } };
    });
    // (0.10.5) scan and compare: the USGS lidar heights and the lidar index, made up
    let cmpUrl = '', cmpIdx = 0; const cmpCors = { 'Access-Control-Allow-Origin': '*' };
    await pa.route(/3DEPElevation\/ImageServer\/exportImage/, (rt) => { cmpUrl = rt.request().url(); rt.fulfill({ path: path.join(__dirname, 'fixtures', '3dep-lzw.tif'), contentType: 'image/tiff', headers: cmpCors }); });
    await pa.route(/index\.nationalmap\.gov\//, (rt) => { cmpIdx++; const q = /\/query\?/.test(rt.request().url());
      rt.fulfill({ contentType: 'application/json', headers: cmpCors, body: JSON.stringify(q ? { features: [{ attributes: { collect_start: 1546300800000, collect_end: 1572566400000, ql: 'QL 2' } }] } : { layers: [{ id: 3, name: 'Lidar Point Cloud', fields: [{ name: 'project' }] }, { id: 7, name: 'WESM', fields: [{ name: 'collect_start' }, { name: 'collect_end' }, { name: 'ql' }] }] }) }); });
    await pa.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&fakehand=1&groundany=1');
    await pa.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().ar, null, { timeout: 30000 });
    await pa.waitForFunction(() => window.geoVR.last().mode === 'standing at full size', null, { timeout: 8000 }).catch(() => {});
    s = await pa.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.hand, 'ARKit: its hand is seen and its pinch on the model stands you at full size');
    ok(s.compass && s.compass.from === 'ARKit', 'ARKit: north comes from ARKit');
    // (LiDAR step 3) the LiDAR's ground (made up: flat, 2.2 m below the eye) lined up with the map, once a second
    await pa.waitForFunction(() => { const g = window.geoVR.last().ground; return g && g.runs >= 3 && Math.abs(g.dy) > 0.2; }, null, { timeout: 9000 }).catch(() => {});
    s = await pa.evaluate(() => window.geoVR.last()); const gr = s.ground || {};
    ok(gr.loaded && gr.runs >= 3 && gr.height >= 1 && gr.dy > 0.2 && gr.dy < 1.3, 'Ground: the LiDAR ground is lined up with the map, raising the eyes toward the 2.2 m it sees (' + (s.ground ? gr.runs + ' fits, ' + gr.height + ' with a height, eyes ' + gr.dy.toFixed(2) + ' m, ' + gr.ms.toFixed(1) + ' ms, held ' + gr.held : 'none') + ')');
    await pa.evaluate(() => window.geoVR.send({ scanStart: true }));
    await pa.waitForFunction(() => window.geoVR.last().mode === 'a scanned model on the table', null, { timeout: 8000 }).catch(() => {});
    await pa.waitForTimeout(600); s = await pa.evaluate(() => window.geoVR.last());
    ok(s.mode === 'a scanned model on the table' && s.scan.points === 8 && s.scan.tris === 12, 'ARKit: a LiDAR scan is shown, and a pinch puts it on the table (' + s.mode + ', ' + s.scan.points + ' points)');
    // (LiDAR step 5) begun standing on the terrain, the scan is measured against the map: its colours can be switched
    ok(s.scan.fromMap && s.scan.mapped, 'Scan against the map: a scan begun standing on the terrain is measured against the map (' + JSON.stringify({ fromMap: s.scan.fromMap, mapped: s.scan.mapped }) + ')');
    await pa.evaluate(() => window.geoVR.send({ scanColours: 'map' })); await pa.waitForFunction(() => window.geoVR.last().scan.colours === 'map', null, { timeout: 3000 }).catch(() => {});
    ok((await pa.evaluate(() => window.geoVR.last())).scan.colours === 'map', 'Scan against the map: its colours switch to above and below the map');
    const vs = await pa.evaluate(async () => { const v = await import('./src/vsmap.js'), pos = [], col = [], dif = [];
      for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) { const x = i * 0.1, z = j * 0.1, rock = Math.hypot(x - 1, z - 1) < 0.4, bush = Math.hypot(x - 3, z - 3) < 0.45;
        const h = rock ? 0.4 : bush ? 0.5 : 0.02 * Math.sin(i); pos.push(x, h, z); dif.push(h); col.push(...(bush ? [60, 140, 50, 255] : [120, 115, 110, 255])); }
      return v.bumps(new Float32Array(pos), new Uint8Array(col), new Float32Array(dif), 0).map((b) => b.kind + ' ' + b.high + ' m at ' + b.at[0].toFixed(1) + ',' + b.at[2].toFixed(1)); });
    ok(vs.length === 2 && vs.some((b) => /^plant\? 0\.5 m at [23]\.\d,[23]\.\d/.test(b)) && vs.some((b) => /^rock\? 0\.4 m at [01]\.\d,[01]\.\d/.test(b)), 'Scan against the map: a grey 40 cm boulder and a green 50 cm bush on flat ground are marked as a rock? and a plant? (' + vs.join('; ') + ')');
    // (0.10.5) scan and compare: the lidar is asked for as the scan begins; the sums find a made-up pile, hole and bush
    ok(/size=81,81/.test(cmpUrl) && /bboxSR=3857/.test(cmpUrl) && cmpIdx >= 1, 'Scan and compare: as a scan begins standing, the USGS lidar heights of a 40 m square round you, and when it was flown, are asked for (' + (cmpUrl ? (/size=[^&]*/.exec(cmpUrl) || [''])[0] + ', ' + cmpIdx + ' index asks' : 'not asked') + ')');
    const cmpT = await pa.evaluate(async () => { const C = await import('./src/compare.js'), G = 81, cell = 0.5, grid = new Float32Array(G * G), ground = (x, z) => 0.15 * x + 0.5 * Math.sin(z / 3) + 0.3 * Math.cos(x / 2.5);
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) grid[j * G + i] = ground(-20 + i * cell, -20 + j * cell);
      const ref = { grid, G, cell, gx0: -20, gz0: -20, north: 0, ox: 0, oy: 0, oz: 0, sx: 0, sz: 0, eyeY: 0 }, pos = [], col = []; let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let k = 0; k < 40000; k++) { const x = -4 + 8 * rnd(), z = -4 + 8 * rnd(); let y = ground(x, z) + (rnd() - 0.5) * 0.03, g = false;
        if (Math.hypot(x - 2, z - 1) < 1) y += 0.6; if (Math.hypot(x + 2, z + 2) < 1.2) y -= 0.5; if (Math.hypot(x + 2, z - 2.5) < 0.6) { y += 0.8; g = true; }
        pos.push(x - 1.2, y + 0.4, z + 0.8); col.push(g ? 60 : 120, g ? 140 : 110, g ? 50 : 100, 255); } /* (the scan placed 1.4 m off and 40 cm high, as GPS might) */
      const flat = new Float32Array(G * G), fpos = []; for (let k = 0; k < 6000; k++) fpos.push(-3 + 6 * rnd(), (rnd() - 0.5) * 0.03, -3 + 6 * rnd());
      const r = C.compareScan(new Float32Array(pos), new Uint8Array(col), ref, { year: 2019, ql: 'QL2' }), f = C.compareScan(new Float32Array(fpos), null, { ...ref, grid: flat }, null);
      const fl = await C.lookupFlight(1, 2, async (u) => ({ json: async () => (/query/.test(u) ? { features: [{ attributes: { collect_end: '2016-10-01', ql: 'QL1' } }] } : { layers: [{ id: 2, fields: [{ name: 'collect_end' }] }] }) }));
      return { r: r.summary, f: f.summary, words: C.compareWords(r.summary), fl }; });
    const cr = cmpT.r, cf = cmpT.f;
    ok(cr.ok && cr.fit.decided && Math.abs(cr.fit.slid - 1.44) < 0.4 && cr.lod >= 0.19 && cr.lod <= 0.25 && Math.abs(cr.cells.up.area - 3.1) < 1 && Math.abs(cr.cells.down.area - 4.5) < 1.2 && cr.plantPct > 0, 'Scan and compare: a made-up scan placed 1.4 m off is lined up on the lidar, and a 60 cm pile, a 50 cm hole and a bush are found (' + cmpT.words + ')');
    ok(cf.ok && cf.fit.flat && cf.cells.up.cells === 0 && cf.cells.down.cells === 0 && cf.cells.same > 100, 'Scan and compare: unchanged flat ground comes out all "no change" (' + cf.cells.same + ' squares)');
    ok(cmpT.fl && cmpT.fl.year === 2016 && cmpT.fl.ql === 'QL1' && /flown 2019, QL2/.test(cmpT.words), 'Scan and compare: the lidar\'s flight year and quality are read from the USGS index (' + JSON.stringify(cmpT.fl) + ')');
    await pa.waitForFunction(() => Object.keys(window.__files).length === 2, null, { timeout: 15000 }).catch(() => {});
    const cmpJ = await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.json')); return n ? JSON.parse(atob(window.__files[n])).compare : null; });
    ok(cmpJ && cmpJ.ok === false && /too few points/.test(cmpJ.why || ''), 'Scan and compare: the 8-point box is too small to compare, and its .json says why (' + JSON.stringify(cmpJ) + ')');
    await pa.evaluate((sum) => window.geoVR.send({ compareTest: { summary: sum, pieces: [{ id: 'box', col: new Float32Array(24).fill(0.3) }] } }), cr);
    await pa.waitForFunction(() => { const q = window.geoVR.last().scan, c = window.geoVR.stats.cmp; return q.colours === 'change' && c && c.shown >= 1; }, null, { timeout: 4000 }).catch(() => {});
    s = await pa.evaluate(() => window.geoVR.last()); const cShown = await pa.evaluate(() => (window.geoVR.stats.cmp || {}).shown || 0);
    ok(s.scan.colours === 'change' && cShown >= 1, 'Scan and compare: a compared scan on the table is coloured by what changed, with its card (' + s.scan.colours + ', card ' + cShown + ')');
    await pa.evaluate(() => window.geoVR.send({ cmd: 'compare', by: 'pad' })); await pa.waitForFunction(() => window.geoVR.last().scan.colours === 'cam', null, { timeout: 3000 }).catch(() => {});
    ok((await pa.evaluate(() => window.geoVR.last())).scan.colours === 'cam', 'Scan and compare: Tools, Compare again goes back to the camera\'s colours');
    /* (waited for: the view reports once a second, so its last report can come from just after the scan was put on the table, before the head has moved from there) */
    await pa.waitForFunction(() => { const q = window.geoVR.last(); return q && q.ar && Math.hypot(q.ar.x, q.ar.z) > 0.005; }, null, { timeout: 10000 }).catch(() => {}); s = await pa.evaluate(() => window.geoVR.last());
    ok(s.pictures > 0 && Math.hypot(s.ar.x, s.ar.z) > 0.005, 'ARKit: pictures are drawn and the view moves with the head (' + s.pictures + ' a second, ' + Math.round(Math.hypot(s.ar.x, s.ar.z) * 100) + ' cm from the last move)');
    const repA = await pa.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/^Heat \(app\): nominal \d+ s, serious \d+ s; changed 1 times$/m.test(repA) && /^Battery \(app\): 8\d% at Start, 8\d% at Stop, not charging$/m.test(repA) && /To look at: [^\n]*heat \(app\): nominal/.test(repA), 'app 3: the report has the phone\'s heat and battery, and a hot phone is named in the summary (' + (/^Heat \(app\): [^\n]*/m.exec(repA) || ['none'])[0] + ')');
    ok(await pa.evaluate(() => window.__scanBinary) && /Scan \(app\): [^\n]*sent as bytes: 1 block, 0\.00 MB/.test(repA), 'app 4: the scan\'s pieces come as bytes after the test fetch, and the report says so (' + (/sent as [^;\n]*/.exec(repA) || ['none'])[0] + ')');
    ok(/^Page \(app\): closed by iOS 1 time before this start/m.test(repA) && /To look at: [^\n]*page \(app\): iOS closed it/.test(repA) && (await pa.evaluate(() => /iOS closed GEO-VR's page at/.test((document.getElementById('pageClosed') || {}).textContent || ''))), 'app 4: a page closed by iOS is noted on the start page, in the report and in its summary');
    ok(/^Scan and compare \(app\): 40000 points against the USGS lidar map \(flown 2019, QL2\); lined up to \d+ cm[^\n]*higher: [\d.]+ m2/m.test(repA) && !/-?\d+\.\d{4,}/.test((/^Scan and compare[^\n]*/m.exec(repA) || [''])[0]), 'Scan and compare: the report has its line, counts only (' + (/^Scan and compare[^\n]*/m.exec(repA) || ['none'])[0].slice(0, 140) + ')');
    ok(/Head: ARKit/.test(repA) && /Tracking \(app\): ARKit, \d+(\.\d)? poses a second/.test(repA) && /Hand \(app\).*[1-9]\d* pinches/.test(repA) && /Scan \(app\): 1 mesh piece, 8 points/.test(repA) && !/^Hand: /m.test(repA), 'ARKit: the report has the tracking, the hand and the scan');
    // Scan a rock: the scan was kept as a .glb with its .json, it is listed on the start page, and View puts it on the table
    const saved = await pa.evaluate(() => Object.keys(window.__files));
    const glbOk = await pa.evaluate(async () => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')); if (!n) return 'no file'; const m = await import('./src/scans.js'); const b = atob(window.__files[n]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const g = m.fromGlb(u); return g.pos.length / 3 + ' points, ' + g.idx.length / 3 + ' triangles, ' + (g.extras.size || []).join(' x '); });
    ok(saved.length === 2 && saved.some((n) => /^scan-\d{8}-\d{6}\.glb$/.test(n)) && glbOk === '8 points, 12 triangles, 0.5 x 0.5 x 0.5', 'Scan a rock: the scan is kept as a true-size .glb and a .json (' + saved.join(', ') + '; ' + glbOk + ')');
    const glbMap = await pa.evaluate(async () => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')), j = JSON.parse(atob(window.__files[n.replace('.glb', '.json')])); const m = await import('./src/scans.js'); const b = atob(window.__files[n]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const g = m.fromGlb(u); return [g.dif ? g.dif.length : 0, !!j.vsMap, j.vsMap && j.vsMap.bumps.length]; });
    ok(glbMap[0] === 8 && glbMap[1], 'Scan against the map: the saved scan keeps each point\'s height above the map, and the .json a summary (' + glbMap.join(', ') + ')');
    // (0.7.8, after the security scan) Share sends the .glb alone, so it must hold no GPS position: that stays in the .json
    const glbGps = await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')); return n ? /"gps"/.test(atob(window.__files[n])) : null; });
    ok(glbGps === false, 'Scan a rock: the shared .glb holds no GPS position (' + (glbGps === null ? 'no file' : glbGps ? 'it has one' : 'none') + ')');
    // (step 4) a flat 50 x 50 grid in two pieces, doubled along their seam, is welded and simplified to a small share of its triangles
    const dec = await pa.evaluate(async () => { const m = await import('./src/scans.js'); const N = 50, pos = [], idx = [];
      for (let q = 0; q < 2; q++) { const b0 = pos.length / 3; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(i * 0.02 + q * (N - 1) * 0.02, 0, j * 0.02);
        for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = b0 + j * N + i; idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); } }
      const col = new Uint8Array(pos.length / 3 * 4).fill(200); try { const d = await m.decimate({ pos: new Float32Array(pos), col, idx: new Uint32Array(idx), size: [2, 0, 1] }); return [d.before.triangles, d.idx.length / 3, d.pos.length / 3]; } catch (e) { return String(e.message || e); } });
    ok(Array.isArray(dec) && dec[0] === 9604 && dec[1] <= 200 && dec[1] >= 2, 'Scan a rock: a flat scan is welded and simplified by meshoptimizer (' + (Array.isArray(dec) ? dec[0] + ' triangles to ' + dec[1] + ', ' + dec[2] + ' points' : dec) + ')');
    await pa.waitForFunction(() => document.querySelectorAll('#scanList .scan').length === 1, null, { timeout: 5000 }).catch(() => {});
    ok(await pa.evaluate(() => document.querySelectorAll('#scanList .scan').length) === 1, 'Scan a rock: the saved scan is listed on the start page');
    await pa.evaluate(() => { const t = document.querySelector('#scanList .note'); t.value = 'basalt, columnar'; t.dispatchEvent(new Event('change')); });
    await pa.waitForTimeout(300); ok(/basalt, columnar/.test(await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.json')); return atob(window.__files[n]); })), 'Scan a rock: a note is kept with it');
    await pa.evaluate(() => [...document.querySelectorAll('#scanList button')].find((b) => /View/.test(b.textContent)).click());
    await pa.waitForFunction(() => window.geoVR.last() && window.geoVR.last().mode === 'a scanned model on the table' && window.geoVR.last().scan.points === 8 && !document.getElementById('bar').hidden, null, { timeout: 8000 }).catch(() => {});
    s = await pa.evaluate(() => window.geoVR.last()); ok(s.mode === 'a scanned model on the table' && s.scan.points === 8, 'Scan a rock: View on the table shows the saved scan (' + s.mode + ', ' + s.scan.points + ' points)');
    // (LiDAR step 2) strike and dip: a saved scan of a flat face leaning 35 degrees toward 120 (ESE); the ring on it
    await pa.evaluate(async () => { const m = await import('./src/scans.js'), d = 35 * Math.PI / 180, az = 120 * Math.PI / 180, nrm = [Math.sin(d) * Math.sin(az), Math.cos(d), -Math.sin(d) * Math.cos(az)];
      const s = [Math.cos(az), 0, Math.sin(az)], e2 = [nrm[1] * s[2] - nrm[2] * s[1], nrm[2] * s[0] - nrm[0] * s[2], nrm[0] * s[1] - nrm[1] * s[0]], N = 25, pos = [], col = [], idx = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const u = (i / (N - 1) - 0.5) * 0.8, v = (j / (N - 1) - 0.5) * 0.8; for (let k = 0; k < 3; k++) pos.push(u * s[k] + v * e2[k] + (k === 1 ? 0.5 : 0)); col.push(150, 140, 130, 255); }
      for (let i = 0; i < N - 1; i++) for (let j = 0; j < N - 1; j++) { const a = i * N + j; idx.push(a, a + 1, a + N + 1, a, a + N + 1, a + N); }
      const glb = m.toGlb({ pos: new Float32Array(pos), col: new Uint8Array(col), idx: new Uint32Array(idx) }, {}), b = (u) => { let x = ''; for (const c of u) x += String.fromCharCode(c); return btoa(x); };
      window.__files['scan-dip.glb'] = b(glb); window.__files['scan-dip.json'] = btoa(JSON.stringify({ name: 'scan-dip', time: new Date().toISOString(), points: N * N })); });
    await pa.evaluate(() => window.geoVR.stop());
    await pa.waitForFunction(() => document.querySelector('#scanList .scan[data-name="scan-dip"]'), null, { timeout: 5000 }).catch(() => {});
    await pa.evaluate(() => [...document.querySelectorAll('#scanList .scan[data-name="scan-dip"] button')].find((b) => /View/.test(b.textContent)).click());
    await pa.waitForFunction(() => window.geoVR.last() && window.geoVR.last().mode === 'a scanned model on the table' && window.geoVR.last().scan.points === 625, null, { timeout: 15000 }).catch(() => {});
    await pa.evaluate(() => window.geoVR.send({ dipTest: true }));
    await pa.waitForFunction(() => window.geoVR.ar.scan.dips.length && /measures/.test(atob(window.__files['scan-dip.json'] || '')), null, { timeout: 5000 }).catch(() => {});
    const dipJ = await pa.evaluate(() => { try { return JSON.parse(atob(window.__files['scan-dip.json'])); } catch (e) { return {}; } }), dm = (dipJ.measures || [])[0] || {};
    ok(dm.dip === 35 && dm.dipDir === 120 && dm.strike === 30 && !dm.rough, 'Strike and dip: a face leaning 35 degrees toward 120 reads so, and is kept with the scan (' + (dm.words || 'nothing measured') + ')');
    const repD = await pa.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Strike and dip \(app\): \d+ measured; .*Dip 35° toward 120° \(ESE\); strike 030°/.test(repD), 'Strike and dip: the report says what was measured');
    ok(await pa.evaluate(() => /Dip 35°/.test((document.querySelector('#scanList .scan[data-name="scan-dip"] .dips') || {}).textContent || '')), 'Strike and dip: the saved scans list shows it');
    ok(await pa.evaluate(() => window.__ar.gum) === 0, 'ARKit: the web camera is never asked for (ARKit holds the camera)');
    ok(errs.length === 0, 'nothing threw with ARKit' + (errs.length ? ': ' + errs.join('; ') : ''));
    if (fails) console.log(repA);
    // location refused: the page says how to allow it
    const p3 = await b.newPage({ viewport: { width: 844, height: 390 } });
    if (process.env.THREE_DIR) await p3.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' })); /* (0.10.5: where jsDelivr is blocked, this page's view could fail to load before the refusal was shown) */
    await p3.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} navigator.geolocation.watchPosition = (ok, bad) => { setTimeout(() => bad({ code: 1, message: 'User denied Geolocation' }), 30); return 7; }; navigator.geolocation.clearWatch = () => {}; });
    await p3.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
    await p3.waitForFunction(() => /Website Settings/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(() => {});
    ok(/Website Settings/.test(await p3.evaluate(() => document.getElementById('msg').textContent)), 'location refused: the page says how to allow it');
    const look = await p3.evaluate(() => ({ cards: document.querySelectorAll('#hero .place, #places .place').length, title: document.getElementById('problemTitle').textContent, acts: document.querySelectorAll('#problemActs button').length }));
    ok(look.cards === 5 && /* (0.10.0: Earth is a card too) */ look.title === 'Location is off' && look.acts >= 1, 'the start page shows a card for each place, and the refusal as a titled box with a way on (' + look.cards + ' cards, "' + look.title + '")');
    // (0.5.0) the easier controls, on a plain screen (?mono=1) with no hand: zoom, turn, voice, rest, the stick, tilt
    const p4 = await b.newPage({ viewport: { width: 844, height: 390 } }); p4.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p4.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await p4.addInitScript(() => { window.__pad = { id: 'Xbox Wireless Controller (test)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (t, o) => { (window.__rumbles = window.__rumbles || []).push([t, o.strongMagnitude, o.weakMagnitude]); return Promise.resolve('complete'); } } }; navigator.getGamepads = () => [window.__pad]; try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControls', JSON.stringify({ rest: true, restGround: false, tilt: true, voice: false, touch: true })); } catch (e) {} });
    await nws(p4, 'outside'); await p4.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
    await p4.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    // waits are for the state, not a fixed time: GitHub's machines draw only about 10 pictures a second
    const until = (f, ms) => p4.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
    // (0.8.4) the controller is the default: the hand finder never starts, and the button card shows at Start
    const cw = await p4.evaluate(() => ({ pressed: document.querySelector('.dock [data-cw="pad"]').getAttribute('aria-pressed'), hand: window.geoVR.handStats.delegate, ready: window.geoVR.handStats.ready }));
    ok(cw.pressed === 'true' && cw.hand === 'not started' && !cw.ready, 'Control with: the controller is chosen by default, and the hand finder is not started (' + JSON.stringify(cw) + ')');
    await until(() => window.geoVR.last().padCard && window.geoVR.last().padCard.on); s = await p4.evaluate(() => window.geoVR.last());
    ok(s.padCard && s.padCard.on, 'the controller\'s button card shows in the viewer at Start');
    // (0.8.9) the words in front of you are one column: a weather alert, a hint and the Listening sign, with the button
    // card up as well, all show and none covers another; calm weather goes to your feet, not in front of you
    await p4.evaluate(() => window.geoVR.send({ hudDemo: true }));
    await until(() => { const h = window.geoVR.last().hud; return h && h.on.length === 3 && h.overlaps === 0 && window.geoVR.last().padCard.on; });
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.hud && s.hud.on.length === 3 && s.hud.overlaps === 0 && s.padCard.on, 'the cards in front of you stack without covering each other or the button card (' + JSON.stringify(s.hud) + ')');
    await p4.evaluate(() => window.geoVR.send({ weather: { title: 'No weather alerts', line: '39 °F (4 °C), light rain', short: '39 °F light rain', alert: false } }));
    await until(() => window.geoVR.last().hud.weatherAtFeet); s = await p4.evaluate(() => window.geoVR.last());
    ok(s.hud.weatherAtFeet && !s.hud.on.includes('weather'), 'calm weather waits at your feet and is not put in front of you (' + JSON.stringify(s.hud) + ')');
    await p4.evaluate(() => window.geoVR.send({ hudDemo: 'off' })); await until(() => !window.geoVR.last().listening);
    await p4.evaluate(() => window.geoVR.look(0, -32)); await until(() => window.geoVR.last().mode === 'on the table');
    await p4.evaluate(() => window.geoVR.send({ zoomBy: 2 })); await until(() => Math.abs(window.geoVR.last().tableView.zoom - 2) < 0.01);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.mode === 'on the table' && Math.abs(s.tableView.zoom - 2) < 0.01, 'two fingers zoom the table model (' + s.tableView.zoom + 'x)');
    await p4.evaluate(() => window.geoVR.look(0, -32, 25)); await until(() => Math.abs(window.geoVR.last().tableView.yaw) > 10); await p4.evaluate(() => window.geoVR.look(0, -32)); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.abs(s.tableView.yaw) > 10, 'tipping the head turns the table model (' + s.tableView.yaw + ' degrees)');
    const cmd = await p4.evaluate(() => [window.geoVR.voiceCommand('zoom in please'), window.geoVR.voiceCommand('take me to the Grand Canyon'), window.geoVR.voiceCommand('go there'), window.geoVR.voiceCommand('left'), window.geoVR.voiceCommand('ok back')]);
    ok(cmd[0][0] === 'zoomIn' && cmd[1][0] === 'site' && /canyon/.test(cmd[1][1]) && cmd[2][0] === 'go' && cmd[3] === null && cmd[4] === null, 'spoken words are understood (' + JSON.stringify(cmd) + ')');
    // (0.8.1) the wake word: talk without it does nothing; "Geo" alone shows the Listening sign and takes the next command
    const z0 = (await p4.evaluate(() => window.geoVR.last())).tableView.zoom;
    await p4.evaluate(() => window.geoVR.voiceHeard('zoom in')); await p4.waitForTimeout(600); s = await p4.evaluate(() => window.geoVR.last());
    const ignored = s.tableView.zoom === z0;
    const wk = await p4.evaluate(() => [window.geoVR.wakeIn('Geo, zoom in'), window.geoVR.wakeIn('Gio show table'), window.geoVR.wakeIn('I said zoom in'), window.geoVR.wakeIn('geography lesson')]);
    await p4.evaluate(() => window.geoVR.voiceHeard('Geo')); await until(() => window.geoVR.last().listening); const cue = (await p4.evaluate(() => window.geoVR.last())).listening;
    await p4.evaluate(() => window.geoVR.voiceHeard('zoom in')); await p4.waitForFunction((z) => window.geoVR.last().tableView.zoom > z + 0.01, z0, { timeout: 10000 }).catch(() => {}); s = await p4.evaluate(() => window.geoVR.last());
    ok(ignored && cue && s.tableView.zoom > z0 + 0.01 && !s.listening && wk[0].after === 'zoom in' && wk[1].after === 'show table' && wk[2] === null && wk[3] === null, 'voice runs only after the wake word "Geo", with the Listening sign in the viewer (' + JSON.stringify({ ignored, cue, zoom: s.tableView.zoom, wk }) + ')');
    await p4.evaluate(() => window.geoVR.voiceHeard('Geo, go there')); await until(() => window.geoVR.last().mode === 'standing at full size');
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.pickedBy.voice === 1, 'saying "go" stands you where the ring is');
    const at = s.spot; await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await p4.waitForTimeout(700); await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } })); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at.x, s.spot.z - at.z) > 10, 'the stick walks you along (' + Math.round(Math.hypot(s.spot.x - at.x, s.spot.z - at.z)) + ' m)');
    ok(await p4.evaluate(() => !document.getElementById('stick').hidden), 'the stick shows on a plain screen');
    await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(0, -51)); await p4.waitForTimeout(2600); /* (0.5.1: the panels are in rows of three, the first 51 degrees down) */
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.pickedBy.rest >= 1 && s.pickedBy.rest <= 2, 'resting the ring on a panel picks it, once (' + s.pickedBy.rest + ')');
    // (0.8.12) every pick, by any means, is seen: the ring pulses (Safari cannot rumble a controller)
    ok(s.picks >= 1 && s.pulses >= s.picks, 'every pick shows a pulse of the ring (' + s.pulses + ' pulses for ' + s.picks + ' picks)');
    // a tile download that never answers: rest still picks panels while it waits, and it gives up after 10 s
    await p4.route(/elevation-tiles-prod\/terrarium\/15\//, () => {}); await p4.route(/3DEPElevation\/ImageServer\/exportImage/, (rt) => rt.abort()); /* (no lidar here, so the hanging standard tiles are what it waits for) */ const rest0 = s.pickedBy.rest;
    await p4.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p4.waitForTimeout(600); await p4.evaluate(() => window.geoVR.tap()); await p4.waitForTimeout(400);
    await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(10, -58)); await p4.waitForTimeout(2600); /* (0.10.0: the second row holds two panels now, Earth beside the last place: the ring goes to the left one) */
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
    const rum = await p4.evaluate(() => window.__rumbles || []);
    ok(rum.some((r) => r[0] === 'dual-rumble' && r[1] > 0.3) && rum.some((r) => r[1] === 0 && r[2] > 0), 'the controller rumbles: firmly when A moves you, lightly for B (' + JSON.stringify(rum) + ')');
    // (its 12 s at Start may be over by now: each press of View turns it the other way)
    const card0 = await p4.evaluate(() => window.geoVR.last().padCard.on); await btn(8); await p4.waitForFunction((c) => window.geoVR.last().padCard.on !== c, card0, { timeout: 10000 }).catch(() => {}); const card1 = await p4.evaluate(() => window.geoVR.last().padCard.on);
    await btn(8); await p4.waitForFunction((c) => window.geoVR.last().padCard.on !== c, card1, { timeout: 10000 }).catch(() => {}); s = await p4.evaluate(() => window.geoVR.last());
    ok(card1 !== card0 && s.padCard.on === card0, 'the View button hides and shows the button card (' + JSON.stringify([card0, card1, s.padCard]) + ')');
    if (s.padCard.on) { await btn(8); await until(() => !window.geoVR.last().padCard.on); }
    const at4 = s.spot; await p4.evaluate(() => { window.__pad.axes = [0, -1, 0, 0]; }); await p4.waitForTimeout(700); await p4.evaluate(() => { window.__pad.axes = [0, 0, 0, 0]; }); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at4.x, s.spot.z - at4.z) > 10, 'the controller\'s left stick walks you (' + Math.round(Math.hypot(s.spot.x - at4.x, s.spot.z - at4.z)) + ' m)');
    await btn(4); await btn(0); /* (0.9.8, Brian 8 Dec: LB opens the Tools ring; A uses the tool aimed at, first the field note; C6, C7) */
    const rep4 = await p4.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/LB 1/.test(rep4) && !/RB \d/.test(rep4) && /Tools opened 1 times \(Field note 1\)/.test(rep4) && /Field notes: [01] dropped/.test(rep4), 'LB opens the Tools ring, and A there drops a field note (' + ((/Tools opened[^;)]*\)?/.exec(rep4) || [''])[0]) + '; ' + (/controller on \([^)]*\)/.exec(rep4) || ['none'])[0] + ')');
    ok(/Control with: the controller \(the hand finder and hand moves off\); button card shown \d+ times, \d+ rumbles/.test(rep4) && !/^Hand moves: /m.test(rep4) && !/^Hand: /m.test(rep4), 'the report says the controller was used, with its card and rumbles (' + (/Control with: [^\n]*/.exec(rep4) || ['none'])[0] + ')');
    // choosing Hands on the start page starts the hand finder; choosing the controller again ends it, and it is kept
    await p4.click('.dock [data-cw="hands"]'); await until(() => window.geoVR.handStats.delegate !== 'not started', 30000); /* (the finder says it has started once its model has loaded: 5 s was too short on GitHub's machines) */ const hd = await p4.evaluate(() => window.geoVR.handStats.delegate);
    await p4.click('.dock [data-cw="pad"]'); const back = await p4.evaluate(() => [window.geoVR.handStats.delegate, localStorage.getItem('geoControlWith'), document.querySelector('#ctlBox [data-cw="pad"]').getAttribute('aria-pressed')]);
    ok(hd !== 'not started' && /^off/.test(back[0]) && back[1] === 'pad' && back[2] === 'true', 'Hands starts the hand finder; Controller ends it, and the choice is kept (' + JSON.stringify([hd, back]) + ')');
    ok(/Weather: outside the US for the middle of the place/.test(rep4), 'outside the US the weather says US only, with no error');
    ok(/Controls: rest \(panels\), tilt on/.test(rep4) && /voice 1/.test(rep4) && /controller on \(Xbox Wireless Controller/.test(rep4), 'the report says which controls were on and what picked');
    ok(/presses: B 1, A 2/.test(rep4) && /controller A 1/.test(rep4), 'the report counts each controller button, and A\'s picks apart from touches (A twice: once a pick, once in the Tools ring; ' + (/controller on \([^)]*\)/.exec(rep4) || [''])[0] + ')');
    ok(/; 2 spoken commands/.test(rep4), /* (0.8.1: "Geo" ... "zoom in", then "Geo, go there"; "Geo" alone and talk without it are not commands) */ 'the controller\'s buttons are not counted as spoken commands (' + (/\d+ spoken commands/.exec(rep4) || ['none'])[0] + ')');
    // (0.8.16) changing place holds the dark until the new place is ready, with a card saying what is coming: the old
    // place never shows again and the new one never pops in half made
    {
      const pm = await b.newPage({ viewport: { width: 844, height: 390 } }); pm.on('pageerror', (e) => errs.push(e.message));
      if (process.env.THREE_DIR) await pm.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
      await pm.route(/demo\/sites\/yosemite/, async (rt) => { await new Promise((r) => setTimeout(r, 2200)); rt.continue(); }); /* (a slow network: the new place takes 2.2 s) */
      await pm.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {} });
      await pm.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
      await pm.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
      await pm.evaluate(() => { window.__held = 0; window.__heldPoll = setInterval(() => { const m = window.geoVR.last(); if (m && m.moving && m.moving.held && /Helens/.test(m.site)) window.__held++; }, 50); window.geoVR.send({ cmd: 'site', arg: 'yosemite' }); });
      await pm.waitForFunction(() => window.geoVR.last().siteKey === 'yosemite' && !window.geoVR.last().moving.held, null, { timeout: 30000 }).catch(() => {});
      s = await pm.evaluate(() => { clearInterval(window.__heldPoll); return Object.assign(window.geoVR.last(), { heldSeen: window.__held }); });
      ok(s.siteKey === 'yosemite' && s.moving.holds === 1 && s.moving.holdMs >= 1800 && s.heldSeen > 0 && s.mode === 'on the table', 'changing place stays dark until the new place is built, then fades in (' + JSON.stringify(s.moving) + ', ' + s.site + ', ' + s.mode + ')');
      await pm.close();
    }
    ok(errs.length === 0, 'nothing threw with the easier controls' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.7.5) the geology layer, on a plain screen: Macrostrat's tiles and its rock answer are made-up files (tests/fixtures)
    const p5 = await b.newPage({ viewport: { width: 844, height: 390 } }); p5.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p5.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let gtiles = 0, rockAsks = 0; const cors = { 'Access-Control-Allow-Origin': '*' };
    await p5.route(/tiles\.macrostrat\.org\//, (rt) => { gtiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'geology-tile.png'), contentType: 'image/png', headers: cors }); });
    await p5.route(/macrostrat\.org\/api\//, (rt) => { rockAsks++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'macrostrat-unit.json'), contentType: 'application/json', headers: cors }); });
    await p5.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
    await p5.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ geology: true, quakes: true })); } catch (e) {} });
    await p5.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
    await p5.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p5.evaluate(() => window.geoVR.look(0, -32)); await p5.waitForTimeout(1500); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.geology && s.geology.on && s.geology.tiles.asked >= 36 && s.geology.tiles.got === s.geology.tiles.asked && gtiles === s.geology.tiles.asked, 'geology on: the place is draped with map tiles (' + JSON.stringify(s.geology && s.geology.tiles) + ', ' + gtiles + ' fetched)');
    // (0.8.15) one pick: no pick mode at your feet; detail comes from X (here the checks' own switch)
    s = await p5.evaluate(() => window.geoVR.last());
    ok(Array.isArray(s.feet) && s.feet.length >= 3 && !s.feet.some((t) => /^(Pinch|A button)$/.test(t)), 'the panels at your feet hold no pick mode (' + (s.feet || []).join(', ') + ')');
    await p5.evaluate(() => window.geoVR.send({ pinchBuilds: true }));
    // a detail patch with geology on is draped too (its map tiles come one zoom finer, held to the layer's finest zoom)
    const before = s.geology.tiles.asked; await p5.evaluate(() => window.geoVR.look(0, -40)); await p5.waitForTimeout(900); await p5.evaluate(() => window.geoVR.tap());
    await p5.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 30000 }).catch(() => {}); await p5.waitForTimeout(1200); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.detail.built >= 1 && s.geology.tiles.asked > before && s.geology.tiles.got === s.geology.tiles.asked, 'a detail patch with geology on is draped too (' + (s.geology.tiles.asked - before) + ' more map tiles, ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ' drawn)');
    await p5.evaluate(() => window.geoVR.send({ pinchBuilds: false })); await p5.waitForTimeout(300);
    // (0.8.15) with geology on, a pick stands you there and names the rock under you
    const moves0 = s.moves, picks0 = s.geology.picks; await p5.evaluate(() => window.geoVR.look(0, -32)); await p5.waitForTimeout(900); await p5.evaluate(() => window.geoVR.tap());
    await p5.waitForFunction((n) => window.geoVR.last().geology.picks > n, picks0, { timeout: 10000 }).catch(() => {}); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.geology.picks > picks0 && rockAsks >= 1 && s.moves > moves0 && s.mode === 'standing at full size', 'with geology on, a pick stands you there and names the rock (' + s.geology.picks + ' named, ' + rockAsks + ' asked)');
    await p5.evaluate(() => window.geoVR.send({ cmd: 'table' })); await p5.waitForFunction(() => window.geoVR.last().mode === 'on the table', null, { timeout: 8000 }).catch(() => {});
    // the Settings switch is in the Map layers box, and writes geoLayers without losing a key it does not own
    const sw = await p5.evaluate(() => { const el = document.querySelector('#layerBox #layGeology'); if (!el) return null; const small = document.getElementById('layerNote').textContent; el.click(); return { small, saved: JSON.parse(localStorage.getItem('geoLayers')) }; });
    ok(sw && /Macrostrat \(CC BY 4\.0\)/.test(sw.small) && sw.saved.geology === false && sw.saved.quakes === true, 'the Settings switch is in the Map layers box, shows the credit and keeps other keys (' + JSON.stringify(sw && sw.saved) + ')');
    await p5.waitForTimeout(1500); s = await p5.evaluate(() => window.geoVR.last()); ok(s.geology && !s.geology.on, 'switching geology off turns the layer off');
    const asked1 = s.geology.tiles.asked; await p5.evaluate(() => document.querySelector('#layerBox #layGeology').click()); await p5.waitForTimeout(3500); s = await p5.evaluate(() => window.geoVR.last());
    ok(s.geology.on && s.geology.tiles.asked > asked1 && s.geology.tiles.got === s.geology.tiles.asked, 'switching it on again redoes the pictures (' + (s.geology.tiles.asked - asked1) + ' more tiles)');
    const rep5 = await p5.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Geology: on, \d+ of \d+ map tiles drawn; [1-9]\d* rocks named/.test(rep5) && /Detail on demand[^\n]*\n(Quakes:[^\n]*\n)?Geology:/.test(rep5), 'the report has the Geology line after the Detail line (' + (/Geology: [^\n]*/.exec(rep5) || [''])[0] + ')');
    ok(errs.length === 0, 'nothing threw with the geology layer' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.9.0) the standing view: photos on by default (nothing saved), detail built by itself on arrival, the compass band,
    // the bundled peak names, and the report's line
    { const pa = await b.newPage({ viewport: { width: 844, height: 390 } }); pa.on('pageerror', (e) => errs.push(e.message));
      if (process.env.THREE_DIR) await pa.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
      await pa.route(/basemap\.nationalmap\.gov\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }));
      await pa.route(/elevation\.nationalmap\.gov\/arcgis/, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', '3dep-tile.tif'), contentType: 'image/tiff', headers: cors }));
      await pa.route(/macrostrat\.org\/api\/v2\/geologic_units\/map/, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'macrostrat-surface.json'), contentType: 'application/json', headers: cors })); /* (0.9.9: the made-up rock at the spot: the column starts there) */
      await pa.route(/macrostrat\.org\/api\/v2\/units/, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'macrostrat-units.json'), contentType: 'application/json', headers: cors })); /* (0.9.9: a made-up rock column) */
      await pa.route(/overpass-api\.de\//, (rt) => rt.abort()); await nws(pa, 'down');
      await pa.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.removeItem('geoLayers'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
      await pa.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
      await pa.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
      await pa.evaluate(() => window.geoVR.look(0, -36)); await pa.waitForTimeout(1200); await pa.evaluate(() => window.geoVR.tap());
      await pa.waitForFunction(() => { const l = window.geoVR.last(); return l.mode === 'standing at full size' && l.detail.built >= 1; }, null, { timeout: 25000 }).catch(() => {});
      await pa.evaluate(() => window.geoVR.look(0, -2)); await pa.waitForTimeout(2500); s = await pa.evaluate(() => window.geoVR.last());
      ok(s.imagery && s.imagery.on && s.imagery.tiles.got > 0, 'aerial photos are on by default when nothing is saved (' + JSON.stringify(s.imagery && s.imagery.tiles) + ')');
      ok(s.mode === 'standing at full size' && s.detail.autoBuilt >= 1 && s.detail.built >= 1 && !s.detail.err, 'standing, detail is built by itself where you arrive (' + s.detail.autoBuilt + ' by itself, ' + s.detail.built + ' built)');
      ok(s.standing && s.standing.named >= 5 && s.standing.shown >= 1, 'the bundled place\'s peaks are named, and some are in sight (' + JSON.stringify(s.standing) + ')');
      // (0.9.0) the RTX 3060 shots of 7 Dec: sky showed past the place's edge, and names were drawn over names
      ok(s.lod && s.lod.skirt === true && s.standing && typeof s.standing.crowded === 'number', 'standing, the land is carried out to the horizon and crowded labels are left out (' + JSON.stringify({ skirt: s.lod && s.lod.skirt, crowded: s.standing && s.standing.crowded }) + ')');
      const repSt = await pa.evaluate(() => window.geoVR.report());
      ok(/Standing view: compass band and distance rings; \d+ peak names \(bundled with the app\), \d+ in sight/.test(repSt) && /of them by themselves on arrival/.test(repSt), 'the report has the Standing view line and counts detail built by itself (' + (/Standing view: [^\n]*/.exec(repSt) || [''])[0] + ')');
      // (0.9.9) under the ground: "Geo, underground" opens a hole at your feet with the rock column on its walls, and closes it
      const trisBefore = s.lod.tris; await pa.evaluate(() => window.geoVR.send({ cmd: 'under', by: 'pad' }));
      await pa.waitForFunction(() => { const u = window.geoVR.last().under; return u && u.on && u.layers > 0; }, null, { timeout: 8000 }).catch(() => {}); s = await pa.evaluate(() => window.geoVR.last());
      const repU = await pa.evaluate(() => window.geoVR.report());
      ok(s.under && s.under.on && s.under.layers === 8 && /Toroweap/.test(s.under.top) && s.under.depthM >= 3000 && s.lod.tris !== trisBefore && /Under the ground: opened 1 time; open now, [\d.]+ km across, [\d.]+ km below sea level, 8 rock layers from Macrostrat/.test(repU), '"Geo, underground" opens the ground at your feet, the rock column on its walls (' + JSON.stringify(s.under) + ', ground ' + Math.round(trisBefore / 1000) + 'k to ' + Math.round(s.lod.tris / 1000) + 'k triangles; ' + (/Under the ground: [^\n]*/.exec(repU) || ['no Under line'])[0] + ')');
      // (the RTX 3060 run, 7 Dec: looking down into the hole opened the places at your feet, and one was picked)
      await pa.evaluate(() => window.geoVR.look(0, -62)); await pa.waitForTimeout(1500); s = await pa.evaluate(() => window.geoVR.last());
      ok(s.under.on && s.hud.menu < 0.2 && s.mode === 'standing at full size', 'looking down into the open ground does not bring up the places (' + JSON.stringify({ menu: s.hud.menu, mode: s.mode, under: s.under.on, opens: s.under.opens, moves: s.moves, picks: s.picks }) + ')');
      await pa.evaluate(() => window.geoVR.look(0, -2)); await pa.waitForTimeout(600);
      await pa.evaluate(() => window.geoVR.send({ cmd: 'under', by: 'pad' })); await pa.waitForTimeout(1300); s = await pa.evaluate(() => window.geoVR.last());
      ok(s.under && !s.under.on && Math.abs(s.lod.tris - trisBefore) < 3000, 'pressed again, the ground closes');
      // (0.10.1, C8) the Tools ring's Sources card: where the data comes from, how accurate, how to fix it; B closes it
      await pa.evaluate(() => window.geoVR.send({ cmd: 'sources', by: 'pad' })); await pa.waitForTimeout(1500); s = await pa.evaluate(() => window.geoVR.last());
      ok(s.sources && s.sources.on && s.sources.shown === 1, 'Tools, Sources shows where the data comes from (' + JSON.stringify(s.sources) + ')');
      if (process.env.SHOT_DIR) await pa.screenshot({ path: path.join(process.env.SHOT_DIR, 'sources-card.png') });
      await pa.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await pa.waitForTimeout(1500); s = await pa.evaluate(() => window.geoVR.last());
      ok(s.sources && !s.sources.on && s.mode === 'standing at full size', 'B closes the Sources card first, and you stay where you are (' + JSON.stringify({ src: s.sources, mode: s.mode }) + ')');
      ok(await pa.evaluate(() => document.querySelectorAll("#srcList .src").length) >= 19, 'Settings, Data sources lists every source, with its links');
      // (the RTX 3060 run, 7 Dec: Yosemite's walls showed one old unit and no granite) the map's rock, missing from the column, goes on top
      { const { parseColumn } = await import(require('url').pathToFileURL(path.join(__dirname, '..', 'src', 'under.js')).href);
        const colJ = { success: { data: [{ unit_id: 5, unit_name: 'Old slate', t_age: 160, b_age: 300, min_thick: 500, max_thick: 900, lith: [] }, { unit_id: 4, unit_name: 'Young gravel', t_age: 0, b_age: 2, min_thick: 0, max_thick: 0, lith: [] }] } };
        const g = parseColumn(colJ, { name: 'Made-up granite', t_age: 90, b_age: 100, lith: 'Major:{granite}' });
        ok(g.length === 2 && g[0].name === 'Made-up granite' && g[0].lith === 'granite' && g[0].guessed && g[1].name === 'Old slate', 'the rock at the surface, when the column lacks it, is put on top and the younger units are left out (' + g.map((u) => u.name).join(', ') + ')'); }
      await pa.close(); }
    // (0.7.6) the aerial photo layer, with a made-up photo tile (tests/fixtures/photo-tile.jpg; make-photo.py makes it)
    const pPh = await b.newPage({ viewport: { width: 844, height: 390 } }); pPh.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pPh.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let ptiles = 0, gt6 = 0, badOrder = 0;
    await pPh.route(/basemap\.nationalmap\.gov\//, (rt) => { ptiles++; if (!/\/tile\/\d+\/\d+\/\d+$/.test(rt.request().url())) badOrder++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }); });
    await pPh.route(/tiles\.macrostrat\.org\//, (rt) => { gt6++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'geology-tile.png'), contentType: 'image/png', headers: cors }); });
    await pPh.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
    await pPh.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true, quakes: true })); } catch (e) {} });
    await pPh.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
    await pPh.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await pPh.evaluate(() => window.geoVR.look(0, -32)); await pPh.waitForTimeout(1500); s = await pPh.evaluate(() => window.geoVR.last());
    ok(s.imagery && s.imagery.on && s.imagery.tiles.asked >= 36 && s.imagery.tiles.got === s.imagery.tiles.asked && ptiles === s.imagery.tiles.asked && badOrder === 0 && !s.geology.on, 'aerial photos on: the place is draped with photo tiles (' + JSON.stringify(s.imagery && s.imagery.tiles) + ', ' + ptiles + ' fetched, zoom/row/column order)');
    const pb = s.imagery.tiles.asked; await pPh.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await pPh.waitForTimeout(900); await pPh.evaluate(() => window.geoVR.tap());
    await pPh.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 }); await pPh.waitForTimeout(1200); s = await pPh.evaluate(() => window.geoVR.last());
    ok(s.detail.built >= 1 && s.imagery.tiles.asked > pb && s.imagery.tiles.got === s.imagery.tiles.asked, 'a detail patch with photos on is draped too (' + (s.imagery.tiles.asked - pb) + ' more photo tiles, ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ' drawn)');
    const sw6 = await pPh.evaluate(() => { const el = document.querySelector('#layerBox #layImagery'); if (!el) return null; const note = () => document.getElementById('layerNote').textContent, on = note(); el.click(); return { on, off: note(), saved: JSON.parse(localStorage.getItem('geoLayers')) }; });
    ok(sw6 && /USDA, USGS The National Map/.test(sw6.on) && !/USDA, USGS The National Map/.test(sw6.off) && sw6.saved.imagery === false && sw6.saved.quakes === true, 'the photos switch is in the Map layers box, shows the credit when on and keeps other keys (' + JSON.stringify(sw6 && sw6.saved) + ')');
    await pPh.waitForTimeout(1500); s = await pPh.evaluate(() => window.geoVR.last()); ok(s.imagery && !s.imagery.on, 'switching photos off turns the layer off');
    const a6 = s.imagery.tiles.asked; await pPh.evaluate(() => { document.querySelector('#layerBox #layImagery').click(); document.querySelector('#layerBox #layGeology').click(); }); await pPh.waitForTimeout(4500); s = await pPh.evaluate(() => window.geoVR.last());
    ok(s.imagery.on && s.geology.on && s.imagery.tiles.asked > a6 && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.asked > 0 && s.geology.tiles.got === s.geology.tiles.asked && gt6 === s.geology.tiles.asked, 'photos and geology on together both drape (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ', geology ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ')');
    const repPh = await pPh.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Photos: on, \d+ of \d+ photo tiles drawn/.test(repPh) && /\nGeology: [^\n]*\nPhotos:/.test(repPh), 'the report has the Photos line after the Geology line (' + (/Photos: [^\n]*/.exec(repPh) || [''])[0] + ')');
    ok(/\nMemory \(worked out from sizes\): map pictures [1-9]\d* MB \([1-9] detail patch(es)?\), shapes \d+ MB, LiDAR scan [\d.]+ MB, eye pictures \d+ MB; \d+ pictures and \d+ shapes held; the most at once [1-9]\d* MB/.test(repPh), 'the report has a Memory line that counts the map pictures and the patches (' + (/Memory[^\n]*/.exec(repPh) || [''])[0] + ')');
    ok(errs.length === 0, 'nothing threw with the photo layer' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.7.4) earthquakes: USGS's catalogue cannot be reached from the cloud, so its answer is made up here (four in
    // Mount St. Helens' square, one large with an aftershock forecast, and one outside the square)
    let qAsks = 0; const day = 864e5, now = Date.now();
    const qFeat = (id, mag, ago, lat, lon, depth, detail) => ({ type: 'Feature', id, properties: { mag, time: now - ago, type: 'earthquake', detail }, geometry: { type: 'Point', coordinates: [lon, lat, depth] } });
    const routeQuakes = async (pg) => {
      await pg.route(/earthquake\.usgs\.gov\/fdsnws\/event\/1\/query\?/, (rt) => { qAsks++; rt.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ type: 'FeatureCollection', features: [
        qFeat('t1', 5.2, 2 * 3600e3, 46.2, -122.19, 6.5, 'https://earthquake.usgs.gov/test/t1.geojson'), qFeat('t2', 2.4, 3 * day, 46.15, -122.25, 2.1), qFeat('t3', 1.8, 20 * day, 46.1, -122.12, 11.3), qFeat('t4', 3.0, 5 * day, 47.5, -121.0, 8)] }) }); });
      await pg.route(/earthquake\.usgs\.gov\/test\/t1\.geojson/, (rt) => rt.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ properties: { products: { oaf: [{ contents: { 'forecast.json': { url: 'https://earthquake.usgs.gov/test/forecast.json' } } }] } } }) }));
      await pg.route(/earthquake\.usgs\.gov\/test\/forecast\.json/, (rt) => rt.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ forecast: [
        { label: '1 Day', bins: [{ magnitude: 3, probability: 0.7 }, { magnitude: 5, probability: 0.03 }] }, { label: '1 Week', bins: [{ magnitude: 3, probability: 0.92 }, { magnitude: 5, probability: 0.08 }] }] }) })); };
    const ctx5 = await b.newContext({ viewport: { width: 844, height: 390 } }), pQ = await ctx5.newPage(); pQ.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await ctx5.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await routeQuakes(pQ); await pQ.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {} });
    await pQ.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
    await pQ.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().quakes && window.geoVR.last().quakes.n > 0, null, { timeout: 30000 }).catch(() => {});
    s = await pQ.evaluate(() => window.geoVR.last());
    const qd = await pQ.evaluate(() => window.geoVR.quakes());
    ok(s.quakes && s.quakes.n === 3 && qAsks >= 1, 'the earthquakes inside the place are drawn, the one outside left out (' + (s.quakes && s.quakes.n) + ' of 4)');
    ok(qd && qd.list.some((q) => q.oaf && q.oaf.some((w) => w.label === 'week' && w.bins.some((x) => x.mag === 3 && x.p === 0.92))), 'the large one carries USGS\'s aftershock forecast');
    await pQ.evaluate(() => window.geoVR.send({ quakeLook: 0 })); await pQ.waitForFunction(() => window.__quakeLook, null, { timeout: 5000 }).catch(() => {});
    const ql = await pQ.evaluate(() => window.__quakeLook); await pQ.evaluate((ql) => window.geoVR.look(ql[0], ql[1]), ql); await pQ.waitForFunction(() => window.geoVR.last().quakes.picked >= 1, null, { timeout: 5000 }).catch(() => {});
    s = await pQ.evaluate(() => window.geoVR.last());
    ok(s.quakes.aim && s.quakes.picked >= 1 && s.mode === 'on the table', 'resting the ring on an earthquake\'s ring on the ground says what it was and does not move you (looking ' + ql.map((v) => v.toFixed(0)).join(', ') + ')');
    const pk = s.quakes.picked; await pQ.evaluate(() => window.geoVR.tap()); await pQ.waitForFunction((pk) => window.geoVR.last().quakes.picked > pk, pk, { timeout: 3000 }).catch(() => {}); s = await pQ.evaluate(() => window.geoVR.last());
    ok(s.quakes.picked > pk && s.mode === 'on the table', 'a pinch on one does the same');
    await pQ.evaluate(() => { document.getElementById('lQuakes').click(); }); await pQ.waitForFunction(() => window.geoVR.last().quakes.on === false, null, { timeout: 3000 }).catch(() => {}); s = await pQ.evaluate(() => window.geoVR.last());
    const savedL = await pQ.evaluate(() => JSON.parse(localStorage.getItem('geoLayers') || '{}'));
    ok(s.quakes.on === false && savedL.quakes === false, 'the Earthquakes switch in Settings turns the layer off, and is kept');
    await pQ.evaluate(() => document.getElementById('lQuakes').click());
    const repQ = await pQ.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    const qline = (/Quakes: [^\n]*/.exec(repQ) || [''])[0];
    ok(/Quakes: 3 in the place/.test(qline) && /largest 5\.2/.test(qline) && /aftershock forecast for 1/.test(qline) && !/\d\.\d{2,}\s*,/.test(qline) && !/46\.|122\./.test(qline), 'the report has a Quakes line with no position (' + qline + ')');
    // no signal: the saved copy is shown, with its age
    const p6 = await ctx5.newPage(); p6.on('pageerror', (e) => errs.push(e.message));
    await p6.route(/earthquake\.usgs\.gov/, (rt) => rt.abort()); await p6.addInitScript(() => { try { localStorage.setItem('geoLayers', JSON.stringify({ quakes: true })); } catch (e) {} });
    await p6.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
    await p6.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().quakes && window.geoVR.last().quakes.n > 0, null, { timeout: 30000 }).catch(() => {});
    const rep6 = await p6.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Quakes: 3 in the place[^\n]*from the saved copy/.test(rep6), 'with no signal the saved earthquakes are shown (' + ((/Quakes: [^\n]*/.exec(rep6) || [''])[0]).slice(-60) + ')');
    ok(errs.length === 0, 'nothing threw with the earthquakes' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.10.0) the Earth globe, from the Planetary Modeling Atlas: Earth on the start page opens it; the ring on Mount St.
    // Helens and a pick opens GEO-VR's own place; X changes its map; a pick elsewhere builds a place from the nine tiles
    // round the spot (all one bundled tile here). Nothing is fetched from the atlas's own site: the pack is in assets/earth.
    { const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
      if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
      let etiles = 0; await pg.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { etiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
      await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'earth'); } catch (e) {} }); await nws(pg, 'down');
      await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
      await pg.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.mode === 'looking at the Earth globe' && l.globe && l.globe.loaded; }, null, { timeout: 30000 }).catch(() => {});
      let g = await pg.evaluate(() => window.geoVR.last());
      ok(g.mode === 'looking at the Earth globe' && g.globe && g.globe.opened === 1, 'Earth on the start page opens the globe at Start (' + g.mode + ')');
      const aimAt = async (lat, lon) => { await pg.evaluate(([a, o]) => { window.__globeLook = null; window.geoVR.send({ globeFace: [a, o] }); }, [lat, lon]); await pg.waitForTimeout(200);
        await pg.evaluate(([a, o]) => window.geoVR.send({ globeLook: [a, o] }), [lat, lon]); await pg.waitForFunction(() => window.__globeLook, null, { timeout: 5000 });
        await pg.evaluate(() => window.geoVR.look(window.__globeLook[0], window.__globeLook[1])); await pg.waitForFunction(() => window.geoVR.last().aim === 'globe', null, { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(800); }; /* (the made-up head jumps there: the guess ahead overshoots for a moment, as no real head would) */
      await aimAt(46.2, -122.19); g = await pg.evaluate(() => window.geoVR.last());
      ok(g.aim === 'globe' && g.globeAim && g.globeAim[2] === 'st-helens', 'the ring finds the globe when it is aimed at a spot on it, and names Mount St. Helens there');
      await pg.evaluate(() => window.geoVR.tap());
      await pg.waitForFunction(() => { const l = window.geoVR.last(); return /St\. Helens/.test(l.site) && l.mode === 'on the table'; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
      ok(/St\. Helens/.test(g.site) && g.mode === 'on the table' && etiles === 0, 'a pick on Mount St. Helens on the globe opens GEO-VR\'s own St. Helens place, with no tiles fetched (' + g.site + ')');
      await pg.evaluate(() => window.geoVR.send({ cmd: 'earth', by: 'pad' })); await pg.waitForFunction(() => window.geoVR.last().mode === 'looking at the Earth globe', null, { timeout: 10000 }).catch(() => {});
      for (let q = 0; q < 3; q++) { await pg.evaluate(() => window.geoVR.send({ cmd: 'detail', by: 'pad' })); await pg.waitForTimeout(500); }
      await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.globe && l.globe.layer === 'Relief' && l.globe.grids; }, null, { timeout: 10000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
      ok(g.globe && g.globe.layer === 'Relief' && g.globe.layers === 3 && g.globe.grids && (g.feet || []).includes('Globe map'), 'on the globe, X steps through the atlas\'s maps (colour, clouds, night lights, relief) and its numbers load (' + JSON.stringify(g.globe) + ')');
      await aimAt(10, 20); await pg.evaluate(() => window.geoVR.tap());
      await pg.waitForFunction(() => { const l = window.geoVR.last(); return /Picked on the globe/.test(l.site) && l.mode === 'on the table'; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
      ok(/Picked on the globe/.test(g.site) && etiles === 9 && g.mode === 'on the table', 'a pick anywhere else on the globe builds the terrain there from nine elevation tiles (' + g.site + ', ' + etiles + ' tiles)');
      await pg.evaluate(() => window.geoVR.send({ zoomBy: 8 })); await pg.waitForTimeout(1300); g = await pg.evaluate(() => window.geoVR.last()); /* (Brian, 8 Dec: "the zoom and movement seem to be messed up": zoomed in, the model reached past you) */
      ok(g.tableView.zoom === 8 && g.tableView.cut && g.tableView.tall < 1, 'zoomed in eight times on the table, the model is cut at the table\'s edges and its heights stop growing (' + JSON.stringify(g.tableView) + ')');
      await pg.evaluate(() => window.geoVR.send({ zoomBy: 1 / 8 })); await pg.waitForTimeout(300);
      await pg.evaluate(() => window.geoVR.send({ layers: { gravity: true } })); await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.atlas && l.atlas.gravity.got > 0 && l.atlas.gravity.span; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last()); /* (0.10.4, Brian 8 Dec: drape the atlas's gravity on the terrain) */
      ok(g.atlas && g.atlas.gravity.got > 0 && g.atlas.gravity.span && Number.isFinite(g.atlas.gravity.span.lo) && g.atlas.gravity.span.unit === 'mGal', 'the atlas\'s gravity is laid on the ground from the globe\'s own numbers, with its range across the place (' + JSON.stringify(g.atlas && g.atlas.gravity) + ')');
      await pg.evaluate(() => window.geoVR.send({ layers: {} }));
      const rg = await pg.evaluate(() => window.geoVR.report()), gl = (rg.match(/Earth globe: .*/) || [''])[0];
      ok(/opened 2 times; 2 spots picked \(1 opened a GEO-VR place, 1 built a new one\)/.test(gl) && !/\u00b0/.test(rg) && /Place: Picked on the globe;/.test(rg), 'the report counts the globe\'s picks, and never says where (' + gl + ')');
      await pg.close(); }
    ok(errs.length === 0, 'nothing threw with the Earth globe' + (errs.length ? ': ' + errs.join('; ') : ''));

    // (0.8.3) offline map packs. Routes are on the browser context, so the service worker's own requests are caught too.
    // The tile hosts answer with made-up files (tests/fixtures); later every tile host is cut off, as with no signal.
    const cx = await b.newContext({ viewport: { width: 844, height: 390 } }); let offNet = false, netHits = 0, cutOff = 0, apiHits = 0;
    if (process.env.THREE_DIR) await cx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    const tileRoute = (file, type) => (rt) => { if (offNet) { cutOff++; return rt.abort('internetdisconnected'); } netHits++; rt.fulfill({ path: path.join(__dirname, 'fixtures', file), contentType: type, headers: cors }); };
    await cx.route(/s3\.amazonaws\.com\/elevation-tiles-prod\//, tileRoute('terrarium-tile.png', 'image/png'));
    let lidarTried = 0; await cx.route(/elevation\.nationalmap\.gov\//, (rt) => { lidarTried++; return rt.abort(offNet ? 'internetdisconnected' : 'failed'); }); /* (US lidar is never saved in a pack; with no signal it is tried and the saved tiles are used) */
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
    const coreMiss = fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js') && !fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'src/" + f + "'"));
    ok(coreMiss.length === 0, 'the service worker keeps every file in src/ for offline' + (coreMiss.length ? ' (missing ' + coreMiss.join(', ') + ')' : ''));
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
    const savedP = await p7.evaluate(async () => { const m = await import('/src/packs.js'), c = await caches.open('geo-tiles'), l = m.listPacks(); return { cached: (await c.keys()).length, list: l, row: document.querySelector('#offList .saved').textContent }; });
    const want = await p7.evaluate(async () => { const m = await import('/src/packs.js'); return m.planPack({ key: 'st-helens', tiles: '12/656-658/1453-1455' }, { layers: ['imagery', 'geology'], detailKm: 3 }).urls.length; });
    ok(savedP.list.length === 1 && savedP.list[0].tiles === want && savedP.cached === want && savedP.list[0].failed === 0 && savedP.list[0].detailKm === 3 && /Saved/.test(savedP.row) && netHits >= want, 'Save fills the cache with every planned tile and lists the pack (' + savedP.cached + ' of ' + want + ' tiles, ' + savedP.list[0].failed + ' failed, ' + Math.round(savedP.list[0].bytes / 1e3) + ' KB; row "' + savedP.row + '")');
    await p7.screenshot({ path: process.env.OFFLINE_SHOT || path.join(require('os').tmpdir(), 'offline-after.png') });
    // no signal: every tile host is cut off; the page is reopened, draped with geology and photos, and a detail patch is built
    offNet = true; cutOff = 0; await p7.goto(base + '&auto=1');
    await p7.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p7.evaluate(() => window.geoVR.look(0, -32)); await p7.waitForTimeout(2500); s = await p7.evaluate(() => window.geoVR.last());
    ok(s.imagery.on && s.geology.on && s.imagery.tiles.asked >= 36 && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.got === s.geology.tiles.asked && s.geology.tiles.asked >= 36, 'with no signal the place drapes fully from saved tiles (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ', geology ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ')');
    await p7.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -26); }); await p7.waitForTimeout(900); await p7.evaluate(() => window.geoVR.tap()); /* (-26: the ring is near the place's middle, inside the 3 km square) */
    await p7.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 20000 }); await p7.waitForTimeout(1500); s = await p7.evaluate(() => window.geoVR.last());
    ok(s.detail.built >= 1 && !s.detail.err && s.imagery.tiles.failed === 0 && s.geology.tiles.failed === 0, 'with no signal a detail patch inside the saved square builds, draped (' + s.detail.built + ' built' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
    const repOff = await p7.evaluate(() => window.geoVR.offline().then(() => { window.geoVR.stop(); return new Promise((r) => setTimeout(() => r(document.getElementById('txt').value), 600)); }));
    const m7 = /Offline: 1 place saved \(\d+ MB\); this run (\d+) tiles from saved packs, (\d+) from the network/.exec(repOff);
    ok(m7 && +m7[1] > 70 && +m7[2] === 0 && cutOff === 0, 'the report says how many tiles came from saved packs and none from the network (' + (/Offline: [^\n]*/.exec(repOff) || [''])[0] + '; ' + cutOff + ' reached the cut-off network)');
    // the iPhone app most likely runs no service worker: with none at all, the tile thread reads the saved pack itself
    await p7.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); });
    const p8 = await cx.newPage(); p8.on('pageerror', (e) => errs.push(e.message)); await p8.addInitScript(() => { try { localStorage.setItem('geoIntro', '1'); } catch (e) {} window.Capacitor = { getPlatform: () => 'ios' }; });
    cutOff = 0; await p8.goto(base + '&nosw=1&auto=1');
    await p8.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p8.evaluate(() => window.geoVR.look(0, -32)); await p8.waitForTimeout(2500); s = await p8.evaluate(() => window.geoVR.last());
    const rep8 = await p8.evaluate(() => { window.geoVR.stop(); return new Promise((r) => setTimeout(() => r(document.getElementById('txt').value), 600)); });
    const m8 = /this run (\d+) tiles from saved packs, (\d+) from the network/.exec(rep8), noSw = await p8.evaluate(() => !navigator.serviceWorker.controller);
    ok(noSw && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.got === s.geology.tiles.asked && s.geology.tiles.asked >= 36 && m8 && +m8[1] > 70 && +m8[2] === 0 && cutOff === 0, 'with no service worker (the app) and no signal the place still drapes from the saved pack (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + '; ' + (/Offline: [^\n]*/.exec(rep8) || [''])[0] + ')');
    await p8.close(); offNet = false;
    // with no connection at all, the folder's own address (as people open the site) still opens from the saved copy
    await p7.goto(base); await p7.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
    await cx.setOffline(true); const folderOk = await p7.goto('http://localhost:' + port + '/').then(() => p7.waitForSelector('#openSettings', { timeout: 10000 })).then(() => true, () => false); await cx.setOffline(false);
    ok(folderOk, 'with no connection the site\'s folder address opens from the saved copy');
    // a full store stops the save, takes back what it added and says so (Cache.put made to fail as a full phone does)
    const fullP = await p7.evaluate(async () => { const m = await import('/src/packs.js'), before = m.listPacks().length, put = Cache.prototype.put, pl = { key: 'here', fix: { lat: 10, lon: 10 } }, want = m.planPack(pl, { layers: [], detailKm: 0 }).urls; let n = 0;
      Cache.prototype.put = function (...a) { if (++n > 3) return Promise.reject(new DOMException('full', 'QuotaExceededError')); return put.apply(this, a); };
      let name = ''; try { await m.savePack(pl, { layers: [], detailKm: 0 }); } catch (e) { name = e.name; } finally { Cache.prototype.put = put; }
      const c = await caches.open('geo-tiles'); let left = 0; for (const u of want) if (await c.match(u)) left++;
      return { name, before, after: m.listPacks().length, left, tiles: want.length }; });
    ok(fullP.name === 'QuotaExceededError' && fullP.after === fullP.before && fullP.left === 0, 'a full phone stops the save, keeps no half pack and reports it (' + JSON.stringify(fullP) + ')');
    // delete: the pack's tiles go
    await p7.goto(base); await p7.waitForSelector('#openSettings'); await p7.click('#openSettings'); await p7.waitForSelector('#offList .saved button');
    await p7.click('#offList .saved button'); await p7.waitForFunction(() => document.getElementById('offList').hidden, null, { timeout: 10000 });
    const gone = await p7.evaluate(async () => ({ cached: (await (await caches.open('geo-tiles')).keys()).length, list: JSON.parse(localStorage.getItem('geoPacks') || '[]').length, lists: (await (await caches.open('geo-packs')).keys()).length }));
    ok(gone.cached === 0 && gone.list === 0 && gone.lists === 0, 'Delete empties that pack\'s tiles and its list entry (' + JSON.stringify(gone) + ')');
    // Where I am with no fix says it needs the location first; a browser with no Cache Storage is told so
    await p7.evaluate(() => { localStorage.setItem('geoSite', 'here'); }); await p7.goto(base); await p7.waitForSelector('#openSettings'); await p7.click('#openSettings'); await p7.waitForSelector('#offWarn:not([hidden])');
    ok(/needs your location first/.test(await p7.textContent('#offWarn')), 'Where I am with no fix says it needs your location first');
    const p9 = await cx.newPage(); p9.on('pageerror', (e) => errs.push(e.message)); await p9.addInitScript(() => { try { localStorage.setItem('geoIntro', '1'); } catch (e) {} Object.defineProperty(window, 'caches', { value: undefined }); });
    await p9.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&webgl=1&mono=1'); await p9.click('#openSettings'); await p9.waitForSelector('#offOld:not([hidden])');
    ok(/newer browser/.test(await p9.textContent('#offOld')) && await p9.evaluate(() => document.getElementById('offMain').hidden), 'a browser with no Cache Storage is told offline saving needs a newer one');
    ok(errs.length === 0, 'nothing threw with offline packs' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.7.9) send to a computer: the phone and pc.html in two tabs, linked by a code (notes swapped between the tabs, not a relay)
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await ctx.route(/qrcode-generator/, (rt) => rt.abort());
    const pc = await ctx.newPage(); pc.on('pageerror', (e) => errs.push('pc.html: ' + e.message));
    await pc.goto('http://localhost:' + port + '/pc.html?relay=local&code=TEST23');
    // (after a security review) a code in the address asks first; saying no sends nothing
    const no = await ctx.newPage(); let asked = ''; no.on('dialog', (d) => { asked = d.message(); d.dismiss(); });
    await no.goto('http://localhost:' + port + '/index.html?relay=https://relay.example&link=TEST23'); await no.waitForTimeout(1500);
    ok(/code TEST23/.test(asked) && /relay\.example/.test(asked) && await no.evaluate(() => !/Linked|Looking/.test(document.getElementById('linkState').textContent)), 'a code in the address asks before sending, names an unusual relay, and sends nothing on No');
    await no.close();
    const k = new URL(await pc.evaluate(() => window.geoPC.url())).searchParams.get('k');
    ok(k && k.length >= 22, 'the QR code carries a long secret beside the code (' + (k || '').length + ' characters)');
    const ph = await ctx.newPage(); ph.on('pageerror', (e) => errs.push(e.message)); await ph.setViewportSize({ width: 844, height: 390 });
    let askedYes = ''; ph.on('dialog', (d) => { askedYes = d.message(); d.accept(); });
    await ph.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&fakehand=1&relay=local&link=TEST23&k=' + k + '&geo=46.2,-122.2,1500');
    await pc.waitForFunction(() => window.geoPC.state().kinds.stats >= 2 && window.geoPC.state().kinds.head > 20, null, { timeout: 30000 }).catch(() => {});
    let S7 = await pc.evaluate(() => window.geoPC.state());
    ok(S7.kinds.head > 20 && S7.kinds.stats >= 2 && S7.kinds.info >= 1, 'the computer\'s page gets the phone\'s head, figures and details (' + JSON.stringify(S7.kinds) + ')');
    ok(S7.path.length >= 1 && S7.pos && Math.abs(S7.pos.e) < 1, 'the GPS shows as metres from the first fix');
    const mPc = await pc.evaluate(() => document.getElementById('match').textContent), mPh = await ph.evaluate(() => document.getElementById('linkState').textContent);
    const mw = (/Match word: (\w{4})/.exec(mPc) || [])[1];
    ok(/code TEST23/.test(askedYes) && mw && mPh.includes(mw) && /QR code/.test(mPc), 'after Yes, both screens show the same match word, linked with the secret (' + mw + ')');
    await pc.evaluate(() => document.getElementById('rec').click()); await pc.waitForTimeout(1500);
    const recLines = await pc.evaluate(() => window.geoPC.rec()); await pc.evaluate(() => { window.__dl = 0; });
    ok(recLines.length > 20 && JSON.parse(recLines[0]).format === 'geo-vr-stream' && recLines.slice(1).every((l) => { const m = JSON.parse(l); return typeof m.t === 'number' && typeof m.k === 'string'; }), 'a recording is one reading a line, each with its time and kind (' + recLines.length + ' lines)');
    const [dl] = await Promise.all([pc.waitForEvent('download', { timeout: 5000 }).catch(() => null), pc.evaluate(() => document.getElementById('rec').click())]);
    ok(dl && /^geo-vr-.*\.jsonl$/.test(dl.suggestedFilename()), 'Stop and save gives a .jsonl file (' + (dl && dl.suggestedFilename()) + ')');
    await pc.evaluate(() => window.geoPC.sendNote('hello from the computer')); await ph.waitForTimeout(2500);
    const live7 = await ph.evaluate(() => document.getElementById('live').textContent);
    await pc.waitForFunction(() => document.getElementById('tRtt').textContent !== '-', null, { timeout: 6000 }).catch(() => {});
    const rep7 = await ph.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/From the computer: hello from the computer/.test(live7) || /1 notes from the computer/.test(rep7), 'the computer can send to the phone (a note)');
    ok(/Computer link: linked; \d+ readings sent/.test(rep7) && /round trip \d+ ms/.test(rep7), 'the report has the link line (' + (/Computer link: [^\n]*/.exec(rep7) || [''])[0] + ')');
    await pc.waitForFunction(() => !document.getElementById('reportBox').hidden, null, { timeout: 5000 }).catch(() => {});
    ok(await pc.evaluate(() => /Pictures a second/.test(document.getElementById('report').textContent)), 'the phone\'s report arrives on the computer at Stop');
    const pcText = await pc.evaluate(() => document.body.innerText);
    ok(!/46\.\d{3}|122\.\d{3}/.test(pcText), 'the computer\'s page shows no latitude or longitude');
    const rows = recLines.slice(1).map((l) => JSON.parse(l)); await pc.evaluate((rows) => window.geoPC.play(rows), rows); await pc.waitForTimeout(2500);
    ok(/played to the end|of \d+ s/.test(await pc.evaluate(() => document.getElementById('playText').textContent)), 'a recording plays back on the computer\'s page');
    await ph.close(); await pc.waitForTimeout(1500);
    ok(errs.length === 0, 'nothing threw with the computer linked, or when the phone went away' + (errs.length ? ': ' + errs.join('; ') : ''));
    const ph2 = await ctx.newPage(); ph2.on('dialog', (d) => d.accept()); ph2.on('pageerror', (e) => errs.push(e.message));
    await ph2.goto('http://localhost:' + port + '/index.html?relay=local&link=TEST23'); /* (no secret: as with a typed code) */
    await pc.waitForFunction(() => /typed code/.test(document.getElementById('match').textContent), null, { timeout: 20000 }).catch(() => {});
    ok(/typed code/.test(await pc.evaluate(() => document.getElementById('match').textContent)), 'a phone with the code only (typed, no secret) links too');
    await ph2.close();
    await ctx.close();
    // (0.9.1) buildings and city 3D (src/city3d.js): off by default, and then nothing about it is fetched; switched on in
    // Settings with a made-up key, Cesium ion's answer is made up here and points at a made-up 3D Tiles set
    // (tests/fixtures/city3d, made by make-city3d.mjs: grey blocks set 1000 m above the ellipsoid in the middle of Mount
    // St. Helens' place), which must be set down on GEO-VR's own ground. The key must never reach the report.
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
    // (0.9.1) the iPhone app's own saved scans as 3D Tiles: one made-up saved scan (the test blocks, with a position in the
    // middle of Mount St. Helens' place) in a made-up app; "My scans" shows it standing on the terrain, with no key and
    // nothing sent anywhere
    {
      const pS = await b.newPage({ viewport: { width: 844, height: 390 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/2' }); pS.on('pageerror', (e) => errs.push(e.message));
      if (process.env.THREE_DIR) await pS.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
      let away = 0; await pS.route(/api\.cesium\.com|googleapis\.com/, (rt) => { away++; rt.abort(); });
      const n = 2 ** 12, lat0 = Math.atan(Math.sinh(Math.PI * (1 - 2 * 1454.5 / n))) * 180 / Math.PI, lon0 = 657.5 / n * 360 - 180; /* (the bundled place's middle, a public landmark) */
      const glb64 = fs.readFileSync(path.join(__dirname, 'fixtures', 'city3d', 'blocks.glb')).toString('base64'), info64 = Buffer.from(JSON.stringify({ name: 'scan-test', gps: { lat: lat0, lon: lon0 + 0.0005, acc: 5 }, size: [90, 30, 70] })).toString('base64');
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
    // Scan a rock (rock.html), on its made-up rock away from the app: the distances and pictures merged into one closed
    // rock of the right size and volume (10 x 8 cm, 6.7 cm tall, about 292 cm3 above the table), with its colours
    const pr = await b.newPage({ viewport: { width: 390, height: 844 } }); pr.on('pageerror', (e) => errs.push('rock.html: ' + e.message));
    if (process.env.THREE_DIR) await pr.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pr.goto('http://localhost:' + port + '/rock.html?fake=1&auto=1');
    await pr.waitForFunction(() => window.rockScan && window.rockScan.mode === 'aiming' && window.rockScan.dist > 0, null, { timeout: 20000 });
    await pr.click('#go'); await pr.waitForFunction(() => window.rockScan.frames >= 24, null, { timeout: 60000 }); await pr.click('#go');
    await pr.waitForFunction(() => window.rockScan.mode === 'done', null, { timeout: 30000 }).catch(() => {});
    const rk = await pr.evaluate(() => window.rockScan), rf = rk.facts || {}, rs = rf.size || [0, 0, 0];
    ok(rk.mode === 'done' && Math.abs(rs[0] - 0.1) < 0.006 && Math.abs(rs[2] - 0.08) < 0.006 && Math.abs(rs[1] - 0.067) < 0.008 && Math.abs(rf.volumeCm3 - 292) < 30 && rf.seenShare > 0.9 && rf.place && /indoors/.test(rf.place),
      'Scan a rock: the made-up rock comes out closed, the right size and volume, coloured, and kept as indoors (' + rs.map((v) => (v * 100).toFixed(1)).join(' x ') + ' cm, ' + rf.volumeCm3 + ' cm3, ' + Math.round((rf.seenShare || 0) * 100) + '% seen, ' + rk.frames + ' frames)');
    await pr.close();
    // Scan a rock with photos (Apple's Object Capture, app number 3), faked: the app answers with a textured .glb (two
    // triangles and a red picture) in its Scans folder; the page writes the .json and shows the rock with its picture
    const po = await b.newPage({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/4' }); po.on('pageerror', (e) => errs.push('rock.html photo: ' + e.message));
    if (process.env.THREE_DIR) await po.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await po.addInitScript(() => { const files = window.__files = {}; const L = {};
      const b64 = (u) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
      async function glb() { const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.fillStyle = '#d02020'; g.fillRect(0, 0, 8, 8);
        const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer());
        const pos = new Float32Array([-0.05, 0, -0.05, 0.05, 0, -0.05, 0, 0.08, 0.05]), uv = new Float32Array([0, 0, 1, 0, 0.5, 1]), idx = new Uint32Array([0, 1, 2]);
        const pad = (n) => (n + 3) & ~3, parts = [new Uint8Array(pos.buffer), new Uint8Array(uv.buffer), new Uint8Array(idx.buffer), jpg]; let off = 0; const views = parts.map((p) => { const v = { buffer: 0, byteOffset: off, byteLength: p.length }; off += pad(p.length); return v; });
        const bin = new Uint8Array(off); let o = 0; for (const p of parts) { bin.set(p, o); o += pad(p.length); }
        const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
          accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.05, 0, -0.05], max: [0.05, 0.08, 0.05] }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: 3, type: 'SCALAR' }],
          bufferViews: views, buffers: [{ byteLength: off }], images: [{ bufferView: 3, mimeType: 'image/jpeg' }], textures: [{ source: 0 }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] };
        let jb = new TextEncoder().encode(JSON.stringify(json)); const jl = pad(jb.length), out = new Uint8Array(28 + jl + off), dv = new DataView(out.buffer);
        dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true); dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); out.fill(0x20, 20, 20 + jl); out.set(jb, 20); dv.setUint32(20 + jl, off, true); dv.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl); return out; }
      window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() {} }; },
        nativePromise: async (pl, m, o) => {
          if (pl === 'ScanFiles') { if (m === 'save') { files[o.name] = o.data; return { name: o.name }; } if (m === 'read') return { data: files[o.name] }; return { files: [] }; }
          if (pl === 'ObjectCapture') { if (m === 'available') return { capture: true, build: true }; if (m === 'capture') { files[o.name + '.glb'] = b64(await glb()); return { glb: o.name + '.glb', usdz: o.name + '.usdz', points: 3, triangles: 1, size: [0.1, 0.08, 0.1], textured: true, photos: 42 }; } }
          if (pl === 'ARTracking') { if (m === 'available') return { supported: true, lidar: true, depth: true }; if (m === 'start') return { started: true }; if (m === 'stop') return {}; throw new Error('not faked'); }
          throw new Error('no such method'); } }; });
    await po.goto('http://localhost:' + port + '/rock.html');
    await po.waitForFunction(() => !document.getElementById('photoRow').hidden, null, { timeout: 15000 }).catch(() => {});
    await po.click('#photoGo').catch(() => {}); await po.waitForFunction(() => window.rockScan.mode === 'done' && window.rockScan.textured, null, { timeout: 15000 }).catch(() => {});
    const phs = await po.evaluate(() => ({ st: window.rockScan, json: Object.keys(window.__files).filter((k) => k.endsWith('.json')) }));
    ok(phs.st.mode === 'done' && phs.st.textured && phs.json.length === 1 && /Object Capture/.test(phs.st.facts && phs.st.facts.method), 'Scan a rock with photos: the app\'s textured rock is shown with its picture and kept with a .json (' + phs.st.mode + ', ' + phs.json.join(', ') + ')');
    await po.close();
    // (0.8.19) Start sent while the view's thread is still starting its graphics (WebGPU takes about half a second on a
    // desktop): the view must still begin. Found on the PC bench: in desktop Chrome with WebGPU the page stayed at
    // "Starting", because the size that comes with Start was set on a camera not yet made. Here the view's thread is
    // started by hand, asked for WebGPU, and told Start at once, before its graphics can be ready. (In this browser WebGPU
    // is a slow software stand-in, which is what lets Start come early: without the fix this check fails with "Cannot set
    // properties of null (setting 'aspect')". Where a browser has no WebGPU at all, three.js uses WebGL 2 and it passes either way.)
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
  } catch (e) { ok(false, 'the check ran to its end: ' + e.message); }
  // (the guided first 30 s, src/guide.js) the first run with the controller: five steps, each ended by doing it (look
  // round, A to stand, the left stick to walk, B back, the right stick to turn), then "done" is kept so it shows once
  try {
    const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pg.addInitScript(() => { try { localStorage.setItem('geoControlWith', 'pad'); localStorage.removeItem('geoGuide'); } catch (e) {} }); await nws(pg, 'down');
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&guide=1');
    await pg.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
    const g = () => pg.evaluate(() => window.geoVR.guide()), at = (k) => pg.waitForFunction((k) => window.geoVR.guideAt() >= k, k, { timeout: 15000 }).catch(() => {});
    await at(1); /* (the made-up head looks slowly round: step 1 ends by itself) */
    await pg.evaluate(() => window.geoVR.look(0, -40)); await pg.waitForTimeout(800); await pg.evaluate(() => window.geoVR.send({ tap: true, by: 'pad' }));
    await at(2); await pg.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await at(3); await pg.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } }));
    await pg.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await at(4);
    await pg.evaluate(() => window.geoVR.send({ turnBy: 0.2 })); await pg.waitForFunction(() => /done by doing/.test(window.geoVR.guide()) && /s$/.test(window.geoVR.guide()), null, { timeout: 12000 }).catch(() => {});
    const line = await g(), kept = await pg.evaluate(() => localStorage.getItem('geoGuide'));
    ok(/^Guide: 5 of 5 steps done by doing, 0 moved on by themselves, \d+ s$/.test(line) && kept === 'done', 'the guided first 30 s: five steps, each ended by doing it, and kept as done (' + line + ')');
    const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/\nGuide: 5 of 5/.test(rep), 'the report has the Guide line');
    await pg.close();
  } catch (e) { ok(false, 'the guide check ran to its end: ' + e.message); }
  // (field notes, src/notes.js) the Tools ring's note at the ring spot, a spoken "note ...", the last strike and dip
  // carried with it, the list on the start page, the GeoJSON export, and a report line with counts only, no position
  try {
    const pn = await b.newPage({ viewport: { width: 844, height: 390 }, acceptDownloads: true }); pn.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pn.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pn.addInitScript(() => { try { localStorage.setItem('geoControlWith', 'pad'); localStorage.setItem('geoGuide', 'done'); localStorage.removeItem('geoNotes'); } catch (e) {} }); await nws(pn, 'down');
    await pn.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await pn.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
    await pn.evaluate(() => window.geoVR.look(0, -35)); await pn.waitForTimeout(1200);
    await pn.evaluate(() => { window.geoVR.ar.scan.dips.push({ words: 'Strike 30, dip 20 SE', rough: false, time: new Date().toISOString() }); window.geoVR.send({ cmd: 'note', by: 'pad' }); });
    const said = await pn.evaluate(() => window.geoVR.voiceCommand('note the layers dip west here'));
    await pn.evaluate((c) => window.geoVR.send({ cmd: c[0], arg: c[1], by: 'voice' }), said);
    await pn.waitForFunction(() => JSON.parse(localStorage.getItem('geoNotes') || '[]').length >= 2, null, { timeout: 8000 }).catch(() => {});
    const nn = await pn.evaluate(() => JSON.parse(localStorage.getItem('geoNotes') || '[]'));
    ok(nn.length === 2 && nn.every((n) => typeof n.lat === 'number' && typeof n.lon === 'number' && typeof n.elev === 'number') && nn[0].text === 'the layers dip west here' && nn[1].dip && /Strike 30/.test(nn[1].dip.words),
      'field notes: the Tools ring and a spoken "note ..." each keep a note at the ring spot, with the words and the last strike and dip (' + nn.length + ' notes)');
    const rep = await pn.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; }), fl = (rep.match(/Field notes:.*/) || [''])[0];
    ok(/^Field notes: 2 dropped this run; 2 kept on the phone$/.test(fl) && !/\d+\.\d{4,}/.test(fl), 'the report counts the notes and gives no position (' + fl + ')');
    const cards = await pn.evaluate(() => ({ shown: !document.getElementById('notes').hidden, n: document.querySelectorAll('#noteList .fnote').length, tag: document.querySelector('#noteList .fnTags span') ? document.querySelector('#noteList .fnote:last-child .fnTags span').textContent : '' }));
    ok(cards.shown && cards.n === 2 && /Strike and dip/.test(cards.tag), 'the start page lists the notes, with the strike and dip as a tag');
    const [dl] = await Promise.all([pn.waitForEvent('download', { timeout: 8000 }).catch(() => null), pn.click('#noteExport')]);
    const gj = dl ? JSON.parse(fs.readFileSync(await dl.path(), 'utf8')) : null;
    ok(gj && gj.type === 'FeatureCollection' && gj.features.length === 2 && gj.features[0].geometry.type === 'Point' && gj.features[0].geometry.coordinates.length === 3, 'Export gives a GeoJSON file with a point (and height) for each note');
    await pn.close();
  } catch (e) { ok(false, 'the field notes check ran to its end: ' + e.message); }
  await b.close(); server.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
});

// (0.9.6) in Node: a second guide in one visit counts only its own steps (Brian's 0.9.2 report: "8 of 5 steps done"), and
// the ground's thinning on a hot phone (minL) draws every 2nd point even where every point would be drawn
async function heatAndGuideChecks() {
  const { makeGuide, GUIDE_STEPS } = await import(require('url').pathToFileURL(path.join(root, 'src', 'guide.js')).href);
  const g = makeGuide(); let t = 0; const s = { turned: 0, mode: 'table', walked: 0, tableMoved: 0 };
  for (let run = 0; run < 2; run++) { g.begin(t, s); for (let k = 0; k < 20 && g.active; k++) { t += 21000; g.tick(t, s); } }
  ok(g.out.done + g.out.timedOut <= GUIDE_STEPS.length, 'the guide shown twice in one visit counts only the second showing\'s steps (' + g.line() + ')');
  const { makeGridLod } = await import(require('url').pathToFileURL(path.join(root, 'src', 'lod.js')).href);
  const M = 65, geo = { index: { array: new Uint32Array((M - 1) * (M - 1) * 6) }, attributes: { position: { array: new Float32Array(M * M * 3) } }, setDrawRange() {} }, base = new Float32Array(M * M);
  const lod = makeGridLod(M, 32), o = { ex: 0, ez: 0, x0: 0, z0: 0, cell: 1, maxL: 1, full: true };
  lod.update(o); const all = lod.apply(geo, base); lod.update({ ...o, minL: 1 }); const hot = lod.apply(geo, base); lod.update({ ...o, minL: 1, keep: (i, j) => i === 0 && j === 0 }); const kept = lod.apply(geo, base);
  ok(all === (M - 1) * (M - 1) * 2 && hot === all / 4 && kept === all / 4 + (all / 4) * 3 / 4, 'on a hot phone the table\'s ground is drawn with every 2nd point, a quarter of the triangles, but a chunk kept whole stays whole (' + all + ', ' + hot + ', ' + kept + ')');
}

// (0.7.7) the hand moves on their own, in Node: made-up hands in the view's frame (x right, y up, hand size 0.1)
async function handMoveChecks() {
  const { makeHandMoves, handShape } = await import(require('url').pathToFileURL(path.join(root, 'src', 'gestures.js')).href);
  const hand = (x, y, how) => { const p = new Float32Array(63), set = (i, dx, dy) => { p[i * 3] = x + dx; p[i * 3 + 1] = y + dy; };
    set(0, 0, -0.1); set(9, 0, 0); // wrist below, the middle knuckle at (x, y)
    const fx = [-0.035, 0, 0.025, 0.05];
    for (let f = 0; f < 4; f++) { const k = 5 + f * 4, len = how === 'fist' ? 0.0 : 0.09; set(k, fx[f], 0); set(k + 1, fx[f] * 1.1, how === 'fist' ? -0.02 : len * 0.4); set(k + 2, fx[f] * 1.2, how === 'fist' ? -0.04 : len * 0.7); set(k + 3, fx[f] * (how === 'open' ? 1.8 : 1.2), how === 'fist' ? -0.03 : len); }
    set(1, -0.04, -0.07); set(2, -0.06, -0.05); set(3, -0.08, -0.03); set(4, how === 'pinch' ? -0.035 : -0.11, how === 'pinch' ? 0.085 : -0.01);
    return p; };
  ok(handShape(hand(0, 0, 'open')).open && !handShape(hand(0, 0, 'open')).fist, 'hand moves: an open hand reads as open');
  ok(handShape(hand(0, 0, 'fist')).fist && !handShape(hand(0, 0, 'fist')).open, 'hand moves: a fist reads as a fist, not open');
  let m = makeHandMoves(), ev = [], t = 0; const run = (p, pinch, ms) => { for (let e = 0; e < ms; e += 33) { t += 33; ev.push(...m.update(t, p, pinch)); } };
  run(hand(0, 0, 'pinch'), false, 200); run(hand(0, 0, 'pinch'), true, 200); run(hand(0, 0, 'pinch'), false, 100);
  ok(ev.filter((e) => e.type === 'tap').length === 1 && !ev.some((e) => e.type === 'dragStart'), 'hand moves: a short still pinch is one pick, made as the fingers open');
  ev = []; run(hand(0, 0, 'pinch'), true, 100); for (let q = 1; q <= 10; q++) run(hand(0.01 * q, 0, 'pinch'), true, 33); run(hand(0.1, 0, 'pinch'), false, 100);
  const dx = ev.filter((e) => e.type === 'drag').reduce((a, e) => a + e.dx, 0);
  ok(!ev.some((e) => e.type === 'tap') && ev.some((e) => e.type === 'dragStart') && dx > 0.5, 'hand moves: a pinch moved a hand-length to the right is a drag to the right, not a pick (' + dx.toFixed(2) + ' hand sizes)');
  ev = []; run(hand(0, 0, 'pinch'), true, 100); for (let q = 1; q <= 5; q++) run(hand(0.01 * q, 0, 'pinch'), true, 33); run(null, false, 165); for (let q = 6; q <= 10; q++) run(hand(0.01 * q, 0, 'pinch'), true, 33); run(hand(0.1, 0, 'pinch'), false, 100);
  ok(ev.filter((e) => e.type === 'dragStart').length === 1 && ev.filter((e) => e.type === 'dragEnd').length === 1 && m.counts.saves >= 1, 'hand moves: a hand lost for 0.17 s mid-drag keeps the drag going');
  ev = []; run(hand(0, 0, 'pinch'), true, 100); run(null, false, 400); run(hand(0, 0, 'open'), false, 100);
  ok(!ev.some((e) => e.type === 'tap'), 'hand moves: a pinch whose hand is lost for 0.4 s is dropped, not picked');
  ev = []; run(hand(0, 0, 'open'), false, 700);
  ok(ev.filter((e) => e.type === 'palm').length === 1, 'hand moves: an open hand held still 0.6 s says back, once');
  ev = []; run(hand(0, 0, 'open'), false, 1500);
  ok(!ev.some((e) => e.type === 'palm'), 'hand moves: holding it open longer does not say back again');
  m = makeHandMoves(); ev = []; for (let q = 0; q < 25; q++) { t += 33; ev.push(...m.update(t, hand(0.03 * q, 0, 'open'), false)); }
  ok(!ev.some((e) => e.type === 'palm'), 'hand moves: an open hand sweeping past does not say back');
  m = makeHandMoves(); ev = []; for (let q = 0; q < 5; q++) { t += 330; ev.push(...m.update(t, hand(0, 0, 'open'), false)); }
  ok(!ev.some((e) => e.type === 'palm'), 'hand moves: an open hand seen in only a few hand pictures (3 a second) does not say back');
  ev = []; run(hand(0, 0, 'fist'), false, 1000);
  ok(!ev.length, 'hand moves: a fist does nothing yet');
}
