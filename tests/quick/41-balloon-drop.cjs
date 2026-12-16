// (hab) Balloon drop: the space project's balloon-launched glider in the headset. From the Tools ring the card comes up
// ahead and the glider climbs under the balloon at 20 times real speed; X skips the climb and lets go at 28 km; the
// left stick takes over from the autopilot and 5 s let go hands it back; B stops; A lets go early; nothing throws.
// The whole flight's numbers (drift, glide, motor, landing) are checked without a browser in tests/hab.test.cjs.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, nws }) => {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  const pj = await ctx.newPage(); pj.on('pageerror', (e) => errs.push('balloon drop: ' + e.message));
  await pj.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\//, (rt) => rt.abort()); await nws(pj, 'down');
  await pj.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await pj.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pj.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms) => pj.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
  const hb = async () => (await pj.evaluate(() => window.geoVR.last())).hab || {};
  await pj.evaluate(() => window.geoVR.send({ cmd: 'balloon', by: 'pad' }));
  await until(() => { const h = window.geoVR.last().hab; return h && h.on && h.h > 50; }, 15000);
  let h = await hb(); ok(h.on && h.stage === 'climb' && h.h > 50 && h.fromHome >= 0 && ['winter', 'summer'].includes(h.season), 'Balloon drop in the Tools ring: the glider climbs under the balloon, fast (' + h.h + ' m, ' + h.season + ' winds)');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'detail', by: 'pad' })); await until(() => window.geoVR.last().hab.stage === 'glide', 5000); h = await hb();
  ok(h.stage === 'glide' && h.releasedM === 28000 && h.fromHome > 40000 && h.skips === 1 && h.auto, 'X skips the climb: let go at 28 km, ' + Math.round(h.fromHome / 1000) + ' km downwind, the autopilot flying');
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 1, y: 0 } })); await until(() => window.geoVR.last().hab.takeovers === 1, 5000); h = await hb();
  ok(!h.auto && h.takeovers === 1, 'the left stick takes over from the autopilot');
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } })); await until(() => window.geoVR.last().hab.auto, 20000); h = await hb();
  ok(h.auto && h.takeovers === 1, 'let go for 5 s, the autopilot has it back');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await until(() => !window.geoVR.last().hab.on, 5000); h = await hb();
  ok(!h.on && h.stops === 1, 'B stops the balloon drop');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'balloon', by: 'pad' })); await until(() => { const x = window.geoVR.last().hab; return x.on && x.h > 50; }, 15000);
  await pj.evaluate(() => window.geoVR.send({ tap: true, by: 'pad' })); await until(() => window.geoVR.last().hab.stage === 'glide', 5000); h = await hb();
  ok(h.stage === 'glide' && h.releasedM > 0 && h.releasedM < 28000 && h.releases === 1, 'A lets go early (at ' + h.releasedM + ' m)');
  const s = await pj.evaluate(() => window.geoVR.last());
  ok(s.mode === 'standing at full size' || s.mode === 'on the table', 'the place stays as it was underneath (' + s.mode + ')');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'balloon', by: 'pad' })); await until(() => !window.geoVR.last().hab.on, 5000);
  ok(!errs.some((e) => /^balloon drop/.test(e)), 'Balloon drop: nothing threw' + (errs.filter((e) => /^balloon drop/.test(e)).length ? ' (' + errs.filter((e) => /^balloon drop/.test(e)).join('; ') + ')' : ''));
  await ctx.close();
};
