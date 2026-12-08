// (0.10.0) the Earth globe, from the Planetary Modeling Atlas: Earth on the start page opens it; the ring on Mount St.
// Helens and a pick opens GEO-VR's own place; X changes its map; a pick elsewhere builds a place from the nine tiles
// round the spot (all one bundled tile here). Nothing is fetched from the atlas's own site: the pack is in assets/earth.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, nws }) => {
  { const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let gtiles = 0; await pg.route(/gibs\.earthdata\.nasa\.gov\//, (rt) => { gtiles++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'gibs-tile.jpg'), contentType: 'image/jpeg', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    let etiles = 0; await pg.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { etiles++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    let rtiles = 0; await pg.route(/elevation-tiles-prod\/terrarium\/(6|7|8|9|10|11)\//, (rt) => { rtiles++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); }); /* (the zoomed globe's heights for shading; 12 is counted above) */
    await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'earth'); } catch (e) {} }); await nws(pg, 'down');
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
    await pg.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.mode === 'looking at the Earth globe' && l.globe && l.globe.loaded; }, null, { timeout: 30000 }).catch(() => {});
    let g = await pg.evaluate(() => window.geoVR.last());
    ok(g.mode === 'looking at the Earth globe' && g.globe && g.globe.opened === 1, 'Earth on the start page opens the globe at Start (' + g.mode + ')');
    const aimAt = async (lat, lon) => { await pg.evaluate(([a, o]) => { window.__globeLook = null; window.geoVR.send({ globeFace: [a, o] }); }, [lat, lon]); await pg.waitForTimeout(200);
      await pg.evaluate(([a, o]) => window.geoVR.send({ globeLook: [a, o] }), [lat, lon]); await pg.waitForFunction(() => window.__globeLook, null, { timeout: 5000 });
      await pg.evaluate(() => window.geoVR.look(window.__globeLook[0], window.__globeLook[1])); await pg.waitForFunction(() => window.geoVR.last().aim === 'globe', null, { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(800); }; /* (the made-up head jumps there: the guess ahead overshoots for a moment, as no real head would) */
    await aimAt(46.2, -122.19); /* (on a slow runner the head's guess ahead can still be settling after 0.8 s: wait up to 4 s more for the ring to come to rest on the spot) */
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.aim === 'globe' && l.globeAim && l.globeAim[2] === 'st-helens'; }, null, { timeout: 4000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.aim === 'globe' && g.globeAim && g.globeAim[2] === 'st-helens', 'the ring finds the globe when it is aimed at a spot on it, and names Mount St. Helens there (' + (g.aim || 'nothing') + ', ' + JSON.stringify(g.globeAim) + ')');
    await pg.evaluate(() => window.geoVR.tap());
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return /St\. Helens/.test(l.site) && l.mode === 'on the table'; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(/St\. Helens/.test(g.site) && g.mode === 'on the table' && etiles === 0, 'a pick on Mount St. Helens on the globe opens GEO-VR\'s own St. Helens place, with no tiles fetched (' + g.site + ')');
    await pg.evaluate(() => window.geoVR.send({ cmd: 'earth', by: 'pad' })); await pg.waitForFunction(() => window.geoVR.last().mode === 'looking at the Earth globe', null, { timeout: 10000 }).catch(() => {});
    await pg.evaluate(() => window.geoVR.send({ zoomBy: Math.sqrt(400) })); await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.globe && l.globe.tiles && l.globe.tiles.shown > 0 && l.globe.tiles.shaded > 0 && l.globe.zoom > 300; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last()); /* (0.10.5, Brian 8 Dec: "a more detailed version of atlas") */
    ok(g.globe.zoom > 300 && g.globe.tiles.level >= 9 && g.globe.tiles.shown > 0 && gtiles > 0 && g.globe.tiles.failed === 0, 'zoomed in on the globe, NASA\'s close-up map tiles are laid on the patch in front of you (' + JSON.stringify(g.globe.tiles) + ', ' + gtiles + ' asked)');
    ok(g.globe.tiles.shaded > 0 && etiles + rtiles > 0, 'past NASA\'s finest zoom the globe is hill-shaded and lifted from the elevation tiles (' + g.globe.tiles.shaded + ' shaded, ' + (etiles + rtiles) + ' height tiles asked)');
    await pg.evaluate(() => window.geoVR.send({ zoomBy: 1 / Math.sqrt(400) })); await pg.waitForTimeout(1500);
    for (let q = 0; q < 3; q++) { await pg.evaluate(() => window.geoVR.send({ cmd: 'detail', by: 'pad' })); await pg.waitForTimeout(500); }
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.globe && l.globe.layer === 'Relief' && l.globe.grids; }, null, { timeout: 10000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.globe && g.globe.layer === 'Relief' && g.globe.layers === 3 && g.globe.grids && (g.feet || []).includes('Globe map'), 'on the globe, X steps through the atlas\'s maps (colour, clouds, night lights, relief) and its numbers load (' + JSON.stringify(g.globe) + ')');
    const e0 = etiles; /* (the zoomed globe asked for some zoom-12 heights above) */
    await aimAt(10, 20); await pg.evaluate(() => window.geoVR.tap());
    await pg.waitForFunction(() => { const l = window.geoVR.last(); return /Picked on the globe/.test(l.site) && l.mode === 'on the table'; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(/Picked on the globe/.test(g.site) && etiles - e0 === 9 && g.mode === 'on the table', 'a pick anywhere else on the globe builds the terrain there from nine elevation tiles (' + g.site + ', ' + (etiles - e0) + ' tiles)');
    await pg.evaluate(() => window.geoVR.send({ zoomBy: 8 })); await pg.waitForTimeout(1300); g = await pg.evaluate(() => window.geoVR.last()); /* (Brian, 8 Dec: "the zoom and movement seem to be messed up": zoomed in, the model reached past you) */
    ok(g.tableView.zoom === 8 && g.tableView.cut && g.tableView.tall < 1, 'zoomed in eight times on the table, the model is cut at the table\'s edges and its heights stop growing (' + JSON.stringify(g.tableView) + ')');
    await pg.evaluate(() => window.geoVR.send({ zoomBy: 1 / 8 })); await pg.waitForTimeout(300);
    await pg.evaluate(() => window.geoVR.send({ layers: { gravity: true } })); await pg.waitForFunction(() => { const l = window.geoVR.last(); return l.atlas && l.atlas.gravity.got > 0 && l.atlas.gravity.span; }, null, { timeout: 15000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last()); /* (0.10.4, Brian 8 Dec: drape the atlas's gravity on the terrain) */
    ok(g.atlas && g.atlas.gravity.got > 0 && g.atlas.gravity.span && Number.isFinite(g.atlas.gravity.span.lo) && g.atlas.gravity.span.unit === 'mGal', 'the atlas\'s gravity is laid on the ground from the globe\'s own numbers, with its range across the place (' + JSON.stringify(g.atlas && g.atlas.gravity) + ')');
    ok(g.atlas && g.atlas.gravity.span && g.atlas.gravity.span.fine === true, 'the gravity on the ground comes from the finer grid, every sixth of a degree (' + JSON.stringify(g.atlas && g.atlas.gravity.span) + ')');
    await pg.evaluate(() => window.geoVR.send({ layers: {} }));
    const rg = await pg.evaluate(() => window.geoVR.report()), gl = (rg.match(/Earth globe: .*/) || [''])[0];
    ok(/opened 2 times; 2 spots picked \(1 opened a GEO-VR place, 1 built a new one\)/.test(gl) && !/\u00b0/.test(rg) && /Place: Picked on the globe;/.test(rg), 'the report counts the globe\'s picks, and never says where (' + gl + ')');
    // (0.10.9) on the globe's Gravity map the ring's value comes from the finer grid, every sixth of a degree
    await pg.evaluate(() => window.geoVR.send({ cmd: 'earth', by: 'pad' })); await pg.waitForFunction(() => window.geoVR.last().mode === 'looking at the Earth globe', null, { timeout: 10000 }).catch(() => {});
    await pg.evaluate(() => window.geoVR.send({ cmd: 'detail', by: 'pad' })); await pg.waitForFunction(() => window.geoVR.last().globe.layer === 'Gravity', null, { timeout: 5000 }).catch(() => {});
    await aimAt(46.2, -122.19); await pg.waitForFunction(() => (window.geoVR.last().globe.fine || []).includes('fa'), null, { timeout: 10000 }).catch(() => {}); g = await pg.evaluate(() => window.geoVR.last());
    ok(g.globe.layer === 'Gravity' && (g.globe.fine || []).includes('fa') && g.aim === 'globe', 'on the globe\'s Gravity map the ring reads the finer grid, every sixth of a degree (' + g.globe.layer + ', fine: ' + JSON.stringify(g.globe.fine) + ')');
    await pg.close(); }
  ok(errs.length === 0, 'nothing threw with the Earth globe' + (errs.length ? ': ' + errs.join('; ') : ''));

};
