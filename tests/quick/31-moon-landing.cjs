// Moon landing (easy mode): the Tools ring's Moon landing opens the lunar module over the Moon; the autopilot flies the
// approach, you fly the last part (the triggers change the way down, the stick leans), and it lands; again goes back to the table.
// SHOTS=folder saves the approach and the landing there. (A part of the quick check: tests/quick.test.cjs runs every file here.)
module.exports = async ({ b, port, ok, errs, path, root }) => {
  const errs0 = errs.length, pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pg.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\/|api\.weather\.gov/, (rt) => rt.abort());
  await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms, arg) => pg.waitForFunction(f, arg === undefined ? null : arg, { timeout: ms || 10000 }).catch(() => {}), ml = async () => (await pg.evaluate(() => window.geoVR.last())).moonLanding || {};
  const shot = async (n) => { if (!process.env.SHOTS) return; await pg.evaluate(() => window.geoVR.send({ hudDemo: 'off', padCard: 'hide' })); await pg.waitForTimeout(700); await pg.screenshot({ path: path.join(process.env.SHOTS, n) }); };
  { const { TOOLS } = await import(require('url').pathToFileURL(path.join(root, 'src', 'padmap.js')).href); const t = TOOLS.find((x) => x.id === 'moonland'); ok(t && t.name === 'Moon landing' && /Apollo 11/.test(t.sub), 'the Tools ring has Moon landing (Apollo 11, easy)'); }
  await pg.evaluate(() => window.geoVR.look(0, 0)); await pg.evaluate(() => window.geoVR.send({ cmd: 'moonland', by: 'pad' }));
  await until(() => { const l = window.geoVR.last(); return l.mode === 'flying the Moon lander' && l.moonLanding && l.moonLanding.loaded && l.moonLanding.phase; }, 30000);
  let m = await ml(), g = await pg.evaluate(() => window.geoVR.last());
  ok(g.mode === 'flying the Moon lander' && m.loaded && !m.err && m.tris > 1000 && m.phase === 'P64' && m.t > 450 && m.t < 560, 'Moon landing loads the lunar module and starts at the approach, about 507 s into the burn (' + JSON.stringify({ phase: m.phase, t: m.t, tris: m.tris, err: m.err }) + ')');
  const p0 = g.pictures; await pg.waitForTimeout(1500); g = await pg.evaluate(() => window.geoVR.last()); ok(g.pictures > 5 || g.pictures !== p0, 'pictures of the lander over the Moon were drawn (' + g.pictures + ')');
  await shot('moon-landing-approach.png');
  await pg.evaluate(() => window.geoVR.send({ moonSpeed: 20 })); await until(() => window.geoVR.last().moonLanding.phase === 'P66', 60000); m = await ml();
  ok(m.phase === 'P66' && m.h > 20 && m.h < 400, 'the autopilot brings it to the last part, where you fly (P66, ' + m.h + ' m up)');
  // the triggers: one click each
  const r0 = m.rate; await pg.evaluate(() => window.geoVR.send({ moonSpeed: 1, thr: [0, 1] })); await until((r) => window.geoVR.last().moonLanding.rate > r + 0.2, 10000, r0); await pg.evaluate(() => window.geoVR.send({ thr: [0, 0] })); const r1 = (await ml()).rate;
  await pg.waitForTimeout(600); await pg.evaluate(() => window.geoVR.send({ thr: [1, 0] })); await until((r) => window.geoVR.last().moonLanding.rate < r - 0.2, 10000, r1); await pg.evaluate(() => window.geoVR.send({ thr: [0, 0] })); m = await ml();
  ok(r1 >= r0 + 0.3 - 0.05 && m.rate <= r1 - 0.3 + 0.05, 'the right trigger makes the wanted way down slower in 0.3 m/s clicks, the left faster (' + r0 + ', ' + r1 + ', ' + m.rate + '; a slow machine can hold a trigger long enough for more than one click)');
  await pg.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await until(() => window.geoVR.last().moonLanding.tiltDeg === 15, 10000); m = await ml(); ok(m.tiltDeg === 15, 'the left stick leans it, at most 15 degrees (' + m.tiltDeg + ')'); await pg.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } }));
  await pg.evaluate(() => window.geoVR.send({ moonSpeed: 25 })); await until(() => window.geoVR.last().moonLanding.landed || window.geoVR.last().moonLanding.crashed, 90000); m = await ml(); await pg.waitForTimeout(900);
  ok(m.landed && !m.crashed && m.vh > -3, 'letting go, the lander comes down and lands gently (' + m.vh + ' m/s down, ' + m.vx + ' m/s along, ' + m.fuelPct + ' % fuel)');
  await shot('moon-landing-down.png');
  await pg.evaluate(() => window.geoVR.send({ cmd: 'moonland', by: 'pad' })); await until(() => window.geoVR.last().mode === 'on the table'); g = await pg.evaluate(() => window.geoVR.last());
  ok(g.mode === 'on the table' && !g.moonLanding.on, 'Moon landing again goes back to the table (' + g.mode + ')');
  await pg.close(); ok(errs.length === errs0, 'nothing threw with Moon landing' + (errs.length > errs0 ? ': ' + errs.slice(errs0).join('; ') : ''));
};
