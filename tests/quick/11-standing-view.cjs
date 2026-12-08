// (0.9.0) the standing view: photos on by default (nothing saved), detail built by itself on arrival, the compass band,
// the bundled peak names, and the report's line
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, nws, cors }) => {
  let s;
  { const pa = await b.newPage({ viewport: { width: 844, height: 390 } }); pa.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pa.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pa.route(/basemap\.nationalmap\.gov\//, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }));
    await pa.route(/elevation\.nationalmap\.gov\/arcgis/, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', '3dep-tile.tif'), contentType: 'image/tiff', headers: cors }));
    await pa.route(/macrostrat\.org\/api\/v2\/geologic_units\/map/, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'macrostrat-surface.json'), contentType: 'application/json', headers: cors })); /* (0.9.9: the made-up rock at the spot: the column starts there) */
    await pa.route(/macrostrat\.org\/api\/v2\/units/, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'macrostrat-units.json'), contentType: 'application/json', headers: cors })); /* (0.9.9: a made-up rock column) */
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
    { const { parseColumn } = await import(require('url').pathToFileURL(path.join(testsDir, '..', 'src', 'under.js')).href);
      const colJ = { success: { data: [{ unit_id: 5, unit_name: 'Old slate', t_age: 160, b_age: 300, min_thick: 500, max_thick: 900, lith: [] }, { unit_id: 4, unit_name: 'Young gravel', t_age: 0, b_age: 2, min_thick: 0, max_thick: 0, lith: [] }] } };
      const g = parseColumn(colJ, { name: 'Made-up granite', t_age: 90, b_age: 100, lith: 'Major:{granite}' });
      ok(g.length === 2 && g[0].name === 'Made-up granite' && g[0].lith === 'granite' && g[0].guessed && g[1].name === 'Old slate', 'the rock at the surface, when the column lacks it, is put on top and the younger units are left out (' + g.map((u) => u.name).join(', ') + ')'); }
    await pa.close(); }
};
