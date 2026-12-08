// (0.7.4) earthquakes: USGS's catalogue cannot be reached from the cloud, so its answer is made up here (four in
// Mount St. Helens' square, one large with an aftershock forecast, and one outside the square)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  let s;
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
};
