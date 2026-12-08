// (0.7.6) the aerial photo layer, with a made-up photo tile (tests/fixtures/photo-tile.jpg; make-photo.py makes it)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, cors }) => {
  let s;
  const pPh = await b.newPage({ viewport: { width: 844, height: 390 } }); pPh.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pPh.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  let ptiles = 0, gt6 = 0, badOrder = 0;
  await pPh.route(/basemap\.nationalmap\.gov\//, (rt) => { ptiles++; if (!/\/tile\/\d+\/\d+\/\d+$/.test(rt.request().url())) badOrder++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }); });
  await pPh.route(/tiles\.macrostrat\.org\//, (rt) => { gt6++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'geology-tile.png'), contentType: 'image/png', headers: cors }); });
  await pPh.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
  await pPh.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true, quakes: true })); } catch (e) {} });
  await pPh.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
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
  // (0.10.10) fetched ahead: on the table, the ring resting on a spot for 0.6 s fetches its detail's heights and photos
  const w0 = (s.loading && s.loading.warmed) || 0, pt0 = ptiles; await pPh.evaluate(() => { window.geoVR.send({ ahead: true }); window.geoVR.send({ cmd: 'table' }); });
  await pPh.waitForFunction(() => window.geoVR.last().mode === 'on the table', null, { timeout: 8000 }).catch(() => {}); await pPh.evaluate(() => window.geoVR.look(5, -30)); await pPh.waitForTimeout(2500); s = await pPh.evaluate(() => window.geoVR.last());
  ok(s.loading && s.loading.warmed >= w0 + 9 + 36 && ptiles > pt0, 'resting the ring on a spot of the table fetches its detail ahead (' + ((s.loading && s.loading.warmed) - w0) + ' tiles asked ahead, ' + (ptiles - pt0) + ' photo tiles fetched)');
  const repPh = await pPh.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/Photos: on, \d+ of \d+ photo tiles drawn/.test(repPh) && /\nGeology: [^\n]*\nPhotos:/.test(repPh), 'the report has the Photos line after the Geology line (' + (/Photos: [^\n]*/.exec(repPh) || [''])[0] + ')');
  ok(/\nMemory \(worked out from sizes\): map pictures [1-9]\d* MB \([1-9] detail patch(es)?\), shapes \d+ MB, LiDAR scan [\d.]+ MB, eye pictures \d+ MB; \d+ pictures and \d+ shapes held; the most at once [1-9]\d* MB/.test(repPh), 'the report has a Memory line that counts the map pictures and the patches (' + (/Memory[^\n]*/.exec(repPh) || [''])[0] + ')');
  ok(errs.length === 0, 'nothing threw with the photo layer' + (errs.length ? ': ' + errs.join('; ') : ''));
};
