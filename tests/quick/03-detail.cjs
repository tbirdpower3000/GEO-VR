// (step 3, 0.6.0) detail on demand: first from US lidar (the 3DEP address answers with a made-up TIFF picture and the
// zoom-15 tiles must not be asked for); then, with 3DEP refused, from nine standard tiles (all one bundled tile)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ p, ok, pace, path, testsDir }) => {
  let s;
  let dtiles = 0, lidar = 0, lidarUp = true, lidarUrl = '';
  await p.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => { dtiles++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
  await p.route(/elevation\.nationalmap\.gov\/arcgis\/rest\/services\/3DEPElevation\/ImageServer\/exportImage/, (rt) => { lidar++; lidarUrl = rt.request().url(); const give = () => rt.fulfill({ path: path.join(testsDir, 'fixtures', '3dep-lzw.tif'), contentType: 'image/tiff', headers: { 'Access-Control-Allow-Origin': '*' } }); if (lidarUp === 'slow') setTimeout(() => give().catch(() => {}), 6000); else if (lidarUp) give(); else rt.abort(); }); /* (0.8.11: LZW-packed, as the service really sends it) */
  await p.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p.waitForTimeout(900);
  const pipes0 = (await p.evaluate(() => window.geoVR.last())).loading.pipes;
  await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 });
  s = await p.evaluate(() => window.geoVR.last());
  { await p.waitForTimeout(2600); const l = (await p.evaluate(() => window.geoVR.last())).loading; ok(pipes0 > 0 && l.pipes === pipes0, 'placing a detail patch builds no new shader program (' + pipes0 + ' before, ' + l.pipes + ' after: one built then stops the pictures; 528 ms on the phone in 0.11.4)'); }
  ok(lidar >= 1 && /bbox=-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+&bboxSR=3857&imageSR=3857&size=1024,1024&format=tiff&pixelType=F32/.test(lidarUrl), 'a pinch with Builds detail asks the 3DEP service for one 1024 x 1024 picture of heights (' + lidar + ' asks)');
  ok(dtiles === 0 && s.detail.built >= 1 && s.detail.src['3DEP'] === s.detail.built && s.detail.src.tiles === 0 && !s.detail.err, 'the patch is built from US lidar, with no zoom-15 tiles fetched (' + Math.round(s.detail.ms) + ' ms' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
  lidarUp = false; await p.evaluate(() => window.geoVR.send({ forgetTiles: true })); /* (0.10.10: a lidar map already fetched this run is kept, so the refusal is only seen once it is let go) */ await p.evaluate(() => window.geoVR.look(0, -41)); await p.waitForTimeout(900);
  await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().detail.src.tiles >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 }); await p.waitForTimeout(1500); /* (the made-up hand may pinch more than once) */
  s = await p.evaluate(() => window.geoVR.last());
  ok(dtiles > 0 && dtiles % 9 === 0 && s.detail.src.tiles >= 1 && s.detail.last === 'tiles' && s.detail.why && !s.detail.err, 'with 3DEP refused, nine zoom-15 tiles build the patch instead (' + dtiles + ' tiles; ' + s.detail.why + ')');
  // (0.8.21) slow USGS lidar map (6 s): the standard detail shows first (well before the map comes), then the map sharpens that
  // (the page waits 1.5 s for the map, then builds from tiles: about 2 s more on GitHub's machines, so the map is held back 6 s and
  // the standard detail must come within 5 s; with 3.5 s and 3.5 s it failed on GitHub at 3518 to 3724 ms)
  // patch (the made-up hand may pinch twice, so the latest patch can be a second standard one still waiting)
  lidarUp = 'slow'; await p.evaluate(() => window.geoVR.send({ forgetTiles: true })); const was = s.detail; await p.evaluate(() => window.geoVR.look(0, -42)); await p.waitForTimeout(900);
  await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction((n) => window.geoVR.last().detail.built > n, was.built, { timeout: 15000 }).catch(() => {});
  const early = await p.evaluate(() => window.geoVR.last().detail);
  await p.waitForFunction(() => window.geoVR.last().detail.lidarMs > 0, null, { timeout: 15000 }).catch(() => {}); s = await p.evaluate(() => window.geoVR.last());
  pace(early.built > was.built && early.ms < 5000 && early.last === 'tiles' && s.detail.lidarMs > early.ms && /* (0.10.10: not > 5.5 s: a second pinch nearby shares the first's download of the same map, so it can sharpen sooner; 0.11.4: only after the standard detail, not a full second after: on 8 Dec GitHub's runner had them 920 ms apart, 2586 then 3506 ms) */ s.detail.src['3DEP'] > was.src['3DEP'] && !s.detail.err, 'a slow USGS lidar map: standard detail shows first (' + Math.round(early.ms) + ' ms), then the map sharpens it (' + Math.round(s.detail.lidarMs) + ' ms)');
  // (0.10.10) the patch the lidar map sharpened draws the map's picture and heights, after gliding in (before 0.10.10 its
  // picture was let go, so it was drawn black, and the next far-ground step put the standard heights back)
  await p.waitForFunction(() => { const l = window.geoVR.last().loading; return l && l.gliding === 0; }, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1200); s = await p.evaluate(() => window.geoVR.last());
  ok(s.loading && s.loading.true === true && s.loading.glides >= 3, 'each detail patch glides in, and the one the late lidar map sharpened shows its picture and heights (' + JSON.stringify(s.loading) + ')');
  lidarUp = true;
  // (0.9.0) the far ground with fewer triangles: standing among two detail patches, the ground drawn is well under every point of it
  ok(s.mode === 'standing at full size' && s.lod && s.lod.on && s.lod.tris > 20000 && s.lod.tris < s.lod.full * 0.8, 'standing, the far ground is drawn with fewer triangles (' + (s.lod && Math.round(s.lod.tris / 1000)) + ' of ' + (s.lod && Math.round(s.lod.full / 1000)) + ' thousand)');
};
