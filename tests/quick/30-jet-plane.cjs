// (F-104) jet flight's plane: flying, the F-104 from assets/models is loaded and drawn ahead of you (3rd person, behind
// it); D-pad up puts you in its seat (1st person) and back; the right trigger past half lights the afterburner; landing
// puts it away. Brian, 8 Dec 2026: "can we add a model in for the plane", "1st and 3rd person view", "can we add the jet
// exhaust". SHOTS=folder saves a picture of each view there.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, root }) => {
  const pj = await b.newPage({ viewport: { width: 844, height: 390 } }); pj.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pj.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pj.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\/|api\.weather\.gov/, (rt) => rt.abort());
  await pj.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await pj.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pj.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms) => pj.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
  const fl = async () => (await pj.evaluate(() => window.geoVR.last())).flight || {};
  const shot = async (name) => { if (process.env.SHOTS) { await pj.evaluate(() => window.geoVR.send({ hudDemo: 'off', padCard: 'hide' })); await pj.waitForTimeout(900); } if (process.env.SHOTS) await pj.screenshot({ path: path.join(process.env.SHOTS, name) }); };
  await pj.evaluate(() => window.geoVR.look(0, -6)); await pj.evaluate(() => window.geoVR.send({ cmd: 'jet', by: 'pad' }));
  await until(() => { const l = window.geoVR.last(); return l.flight && l.flight.on && l.flight.plane && l.flight.plane.loaded; }, 15000);
  let f = await fl();
  ok(f.on && f.plane && f.plane.loaded && f.plane.tris > 500 && !f.plane.err && f.plane.view === 'third', 'flying, the F-104 is loaded and you fly behind it (' + JSON.stringify(f.plane) + ')');
  await pj.evaluate(() => window.geoVR.send({ thr: [0, 1] })); await pj.waitForTimeout(2200); await shot('app-f104-behind-afterburner.png');
  await pj.evaluate(() => window.geoVR.send({ thr: [0, 0] })); await until(() => window.geoVR.last().flight.plane.afterburnerS > 0.5, 4000); f = await fl();
  ok(f.plane.afterburnerS > 0.5, 'the right trigger past half lights the afterburner (' + f.plane.afterburnerS + ' s)');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'jetView', by: 'pad' })); await until(() => window.geoVR.last().flight.plane.view === 'first', 4000); await pj.waitForTimeout(600); await shot('app-f104-seat.png');
  f = await fl(); ok(f.on && f.plane.view === 'first', 'D-pad up while flying puts you in its seat, still flying (' + f.plane.view + ')');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'jetView', by: 'pad' })); await until(() => window.geoVR.last().flight.plane.view === 'third', 4000);
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 0.8, y: 0.2 } })); await pj.waitForTimeout(1500); await shot('app-f104-behind-banking.png'); await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } }));
  f = await fl(); ok(f.plane.view === 'third' && f.plane.views.first >= 1, 'and again behind it (' + JSON.stringify(f.plane.views) + ')');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await until(() => !window.geoVR.last().flight.on);
  f = await fl(); ok(!f.on && f.lands === 1, 'B lands you and the plane is put away');
  await pj.close();
};
