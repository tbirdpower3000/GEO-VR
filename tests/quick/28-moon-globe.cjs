// The Moon globe (Tools ring: Moon globe): the same globe with the atlas's Moon pack (assets/moon/): its colour picture and
// relief, the landing sites by name, the credit; no map tiles, no GEO-VR places. Earth's own checks are in 14-globe.cjs.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, nws }) => {
  const errs0 = errs.length;
  { const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let tiles = 0; await pg.route(/gibs\.earthdata\.nasa\.gov\/|elevation-tiles-prod\//, (rt) => { tiles++; rt.abort('internetdisconnected'); }); /* (the Moon asks for no map tiles at all) */
    await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'earth'); } catch (e) {} }); await nws(pg, 'down');
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
    await pg.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.mode === 'looking at the Earth globe' && l.globe && l.globe.loaded; }, null, { timeout: 30000 }).catch(() => {});
    await pg.evaluate(() => window.geoVR.send({ cmd: 'moon', by: 'pad' }));
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.mode === 'looking at the Moon globe' && l.moonGlobe && l.moonGlobe.loaded; }, null, { timeout: 20000 }).catch(() => {});
    let g = await pg.evaluate(() => window.geoVR.last());
    ok(g.mode === 'looking at the Moon globe' && g.moonGlobe && g.moonGlobe.body === 'moon' && g.moonGlobe.loaded && g.moonGlobe.opened === 1 && g.globeNow === 'moon', 'the Tools ring\'s Moon globe opens the Moon pack, not Earth (' + g.mode + ', ' + JSON.stringify(g.moonGlobe && { body: g.moonGlobe.body, loaded: g.moonGlobe.loaded, layer: g.moonGlobe.layer }) + ')');
    ok(g.moonGlobe.layer === 'Colour' && g.moonGlobe.layers === 0 && g.globe.opened === 1 && g.globe.body === 'earth', 'it starts on the Moon\'s colour map, and Earth\'s globe is left as it was (' + g.moonGlobe.layer + ')');
    ok(/Planetary Modeling Atlas/.test(g.moonGlobe.credit) && /assets\/moon\/SOURCES\.md/.test(g.moonGlobe.credit) && !/Blue Marble|EIGEN|ETOPO/.test(g.moonGlobe.credit), 'the Moon globe\'s credit names the Planetary Modeling Atlas and assets/moon/SOURCES.md (' + g.moonGlobe.credit + ')');
    await pg.waitForTimeout(1200); const pics = (await pg.evaluate(() => window.geoVR.last())).pictures;
    await pg.waitForTimeout(1500); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.pictures > 0 && g.pictures !== pics || g.pictures > 5, 'a picture of the Moon was drawn (' + g.pictures + ' pictures)');
    await pg.evaluate(() => window.geoVR.send({ cmd: 'detail', by: 'pad' }));
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.moonGlobe && l.moonGlobe.layer === 'Relief' && l.moonGlobe.grids; }, null, { timeout: 10000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.moonGlobe.layer === 'Relief' && g.moonGlobe.grids && g.moonGlobe.tiles.asked === 0 && tiles === 0, 'on the Moon X steps to the relief map and its heights load, with no map tiles asked (' + JSON.stringify({ layer: g.moonGlobe.layer, grids: g.moonGlobe.grids, tiles }) + ')');
    await pg.evaluate(() => window.geoVR.send({ cmd: 'moon', by: 'pad' })); await pg.waitForFunction(() => window.geoVR.last().mode === 'on the table', null, { timeout: 10000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.mode === 'on the table', 'Moon globe again goes back to the table (' + g.mode + ')');
    await pg.evaluate(() => window.geoVR.send({ cmd: 'earth', by: 'pad' })); await pg.waitForFunction(() => window.geoVR.last().mode === 'looking at the Earth globe', null, { timeout: 10000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.mode === 'looking at the Earth globe' && g.globeNow === 'earth', 'Earth globe still opens Earth after the Moon (' + g.mode + ')');
    await pg.close(); }
  ok(errs.length === errs0, 'nothing threw with the Moon globe' + (errs.length > errs0 ? ': ' + errs.slice(errs0).join('; ') : ''));
};
