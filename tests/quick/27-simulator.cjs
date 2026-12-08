// The phone simulator (tests/sim/fake-phone.js): the page runs with the fake iPhone app and fake Xbox controller, on its
// own scripted walk, with the phone's heat climbing. It must draw, take its head from the fake ARKit (never the web
// camera), see the controller's A, draw the fake LiDAR scan, cut its load when the heat reaches serious, and not throw.
// (It shows the page's side only; nothing here was tried on a phone.)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  const pm = await b.newPage({ viewport: { width: 844, height: 390 } }); const e0 = errs.length; pm.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pm.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await pm.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  await pm.addInitScript(() => { window.__simOpts = { script: 'walk', heat: 'ramp', rampFair: 2, rampSerious: 4 }; });
  await pm.addInitScript({ path: path.join(__dirname, '..', 'sim', 'fake-phone.js') });
  await pm.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
  await pm.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 }).catch(() => {});
  await pm.waitForFunction(() => window.__sim.heat === 'serious' && window.geoVR.last().heat.now >= 2, null, { timeout: 12000 }).catch(() => {});
  const s = await pm.evaluate(() => window.geoVR.last()); const sim = await pm.evaluate(() => ({ poses: window.__sim.poses, gum: window.__sim.gum, heat: window.__sim.heat, presses: window.__sim.pad.presses, arPoses: window.geoVR.ar.poses }));
  ok(s.pictures > 0, 'simulator: the page draws pictures (' + s.pictures + ' in the last second)');
  ok(s.ar && sim.arPoses > 20 && sim.arPoses <= sim.poses && sim.gum === 0, 'simulator: the page takes its head from the fake ARKit and never asks for the web camera (' + sim.arPoses + ' poses, ' + sim.gum + ' camera asks)');
  await pm.evaluate(() => window.__sim.tap('A')); await pm.waitForTimeout(400);
  ok(await pm.evaluate(() => window.__sim.pad.presses.A >= 1), 'simulator: the controller\'s A press is made and the page keeps going (' + JSON.stringify(await pm.evaluate(() => window.__sim.pad.presses)) + ')');
  ok(sim.heat === 'serious' && s.heat.now >= 2 && s.heat.s[2] > 0, 'simulator: the heat rises to serious and the page cuts its load (fake ' + sim.heat + ', page level ' + s.heat.now + ', seconds ' + JSON.stringify(s.heat.s) + ')');
  await pm.waitForFunction(() => window.geoVR.last().scan.pieces >= 4, null, { timeout: 8000 }).catch(() => {}); const sc = (await pm.evaluate(() => window.geoVR.last())).scan;
  ok(sc.pieces >= 4 && sc.tris > 1000, 'simulator: the fake LiDAR scan is sent in pieces and drawn (' + sc.pieces + ' pieces, ' + sc.tris + ' triangles)');
  ok(errs.length === e0, 'simulator: no page errors' + (errs.length > e0 ? ' (' + errs.slice(e0).join(' | ') + ')' : ''));
  await pm.close();
};
