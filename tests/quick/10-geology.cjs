// (0.7.5) the geology layer, on a plain screen: Macrostrat's tiles and its rock answer are made-up files (tests/fixtures)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir }) => {
  let s;
  const p5 = await b.newPage({ viewport: { width: 844, height: 390 } }); p5.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await p5.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  let gtiles = 0, rockAsks = 0; const cors = { 'Access-Control-Allow-Origin': '*' };
  await p5.route(/tiles\.macrostrat\.org\//, (rt) => { gtiles++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'geology-tile.png'), contentType: 'image/png', headers: cors }); });
  await p5.route(/macrostrat\.org\/api\//, (rt) => { rockAsks++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'macrostrat-unit.json'), contentType: 'application/json', headers: cors }); });
  await p5.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
  await p5.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ geology: true, quakes: true })); } catch (e) {} });
  await p5.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0'); /* (0.10.10: nothing fetched ahead, so every tile fetched is one asked for) */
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
};
