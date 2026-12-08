// (0.11.2) deep time: Tools, Deep time steps back through the ages at the ring's spot. Macrostrat's rock column and the
// GPlates Web Service are made up here (never the real services): sea at 66 million years, desert dunes at 150, no
// rock of that age at 252, and the spot's place then and that time's coastlines. It shows the card and the sea are
// made from those answers, B closes it, and the report counts it; not that the real services answer from a phone.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, cors, fs, testsDir }) => {
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  const asked = { units: 0, point: [], coast: 0 };
  const units = { success: { data: [ /* (MADE UP, shaped like Macrostrat's /api/v2/units?response=long) */
    { unit_id: 1, strat_name_long: 'Made-up Chalk', t_age: 60, b_age: 70, lith: [{ name: 'limestone', prop: 1 }], environ: [{ name: 'shallow subtidal', type: 'carbonate', class: 'marine' }] },
    { unit_id: 2, strat_name_long: 'Made-up Sandstone', t_age: 140, b_age: 160, lith: [{ name: 'sandstone', prop: 1 }], environ: [{ name: 'eolian', type: 'eolian', class: 'non-marine' }] },
    { unit_id: 3, strat_name_long: 'Made-up Shale', t_age: 300, b_age: 320, lith: [{ name: 'shale', prop: 1 }], environ: [{ name: 'offshore', type: 'siliciclastic', class: 'marine' }] } ] } };
  await pg.route(/macrostrat\.org\/api\/v2\/units/, (rt) => { asked.units++; rt.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(units) }); });
  await pg.route(/gws\.gplates\.org\/reconstruct\/reconstruct_points/, (rt) => { asked.point.push(rt.request().url()); rt.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify({ type: 'MultiPoint', coordinates: [[-30.5, -8.2]] }) }); });
  await pg.route(/gws\.gplates\.org\/reconstruct\/coastlines/, (rt) => { asked.coast++; rt.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-60, -30], [20, -30], [20, 40], [-60, 40], [-60, -30]]] } }] }) }); });
  await pg.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
  await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {} });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const tools = await pg.evaluate(async () => (await import('./src/padmap.js')).TOOLS.map((t) => t.id));
  ok(tools.includes('deeptime') && tools.indexOf('deeptime') === tools.indexOf('under') + 1, 'Deep time is in the Tools ring, after Under the ground (' + tools.join(', ') + ')');
  const deep = async (want) => { await pg.waitForFunction((w) => { const d = window.geoVR.last().deep; return d && d.ma === w.ma && d.state === w.state && d.placedNow && d.coastNow; }, want, { timeout: 10000 }).catch(() => {}); return (await pg.evaluate(() => window.geoVR.last().deep)) || {}; };
  await pg.evaluate(() => window.geoVR.look(0, -32)); await pg.waitForTimeout(600);
  await pg.evaluate(() => window.geoVR.send({ cmd: 'deeptime' })); let d = await deep({ ma: 66, state: 'sea' });
  ok(d.on && d.ma === 66 && d.state === 'sea' && d.seaDrawn && d.seaTop != null && d.placedNow && d.coastNow, '66 million years: the made-up rock says sea, the sea is drawn and the spot is placed on that time\'s map (' + JSON.stringify({ state: d.state, sea: d.seaDrawn, top: d.seaTop, placed: d.placedNow, coast: d.coastNow }) + ')');
  ok(asked.point.length === 1 && /points=-?\d+\.\d,-?\d+\.\d&time=66&model=PALEOMAP$/.test(asked.point[0]), 'the plate model is asked with the spot rounded to 0.1 degree (' + (asked.point[0] || '').split('?')[1] + ')');
  await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(process.env.SHOTS || require('os').tmpdir(), 'deep-time-sea.png') }).catch(() => {});
  await pg.evaluate(() => window.geoVR.send({ cmd: 'deeptime' })); d = await deep({ ma: 150, state: 'land' });
  ok(d.ma === 150 && d.state === 'land' && !d.seaDrawn, '150 million years: desert dunes, land, and no sea drawn (' + d.state + ')');
  await pg.evaluate(() => window.geoVR.send({ cmd: 'deeptime' })); d = await deep({ ma: 252, state: 'gap' });
  ok(d.ma === 252 && d.state === 'gap' && !d.seaDrawn, '252 million years: no rock of that age, said as such (' + d.state + ')');
  ok(asked.units === 1, 'the rock column is asked once for the spot, not once a step (' + asked.units + ')');
  await pg.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await pg.waitForFunction(() => { const x = window.geoVR.last().deep; return x && !x.on; }, null, { timeout: 5000 }).catch(() => {}); d = await pg.evaluate(() => window.geoVR.last().deep); /* (the view reports once a second) */
  ok(d && !d.on && !d.seaDrawn, 'B closes deep time and takes the sea away');
  const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  const line = (/Deep time: [^\n]*/.exec(rep) || [''])[0];
  ok(/Deep time: 3 steps back, furthest 252 million years; the rock record said sea 1, land 1, no rock of that age 1/.test(line) && !/\d+\.\d{3,}/.test(line), 'the report has a Deep time line with counts only (' + line.slice(0, 120) + ')');
  ok(errs.length === 0, 'nothing threw in deep time' + (errs.length ? ': ' + errs.join('; ') : ''));
  await pg.close();
};
