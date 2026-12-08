// (the guided first 30 s, src/guide.js) the first run with the controller: five steps, each ended by doing it (look
// round, A to stand, the left stick to walk, B back, the right stick to turn), then "done" is kept so it shows once
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, nws }) => {
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pg.addInitScript(() => { try { localStorage.setItem('geoControlWith', 'pad'); localStorage.removeItem('geoGuide'); } catch (e) {} }); await nws(pg, 'down');
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&guide=1');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
  const g = () => pg.evaluate(() => window.geoVR.guide()), at = (k) => pg.waitForFunction((k) => window.geoVR.guideAt() >= k, k, { timeout: 15000 }).catch(() => {});
  await at(1); /* (the made-up head looks slowly round: step 1 ends by itself) */
  await pg.evaluate(() => window.geoVR.look(0, -40)); await pg.waitForTimeout(800); await pg.evaluate(() => window.geoVR.send({ tap: true, by: 'pad' }));
  await at(2); await pg.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await at(3); await pg.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } }));
  await pg.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await at(4);
  await pg.evaluate(() => window.geoVR.send({ turnBy: 0.2 })); await pg.waitForFunction(() => /done by doing/.test(window.geoVR.guide()) && /s$/.test(window.geoVR.guide()), null, { timeout: 12000 }).catch(() => {});
  const line = await g(), kept = await pg.evaluate(() => localStorage.getItem('geoGuide'));
  ok(/^Guide: 5 of 5 steps done by doing, 0 moved on by themselves, \d+ s$/.test(line) && kept === 'done', 'the guided first 30 s: five steps, each ended by doing it, and kept as done (' + line + ')');
  const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/\nGuide: 5 of 5/.test(rep), 'the report has the Guide line');
  await pg.close();
};
