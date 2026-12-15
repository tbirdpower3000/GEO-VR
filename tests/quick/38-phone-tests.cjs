// (GEO-VR 2.0 step 1, Brian 10 Dec 2026: prove what is there before adding more) the phone test tour and the heat test,
// src/tour.js: the tour moves on when a tool is used or after a minute, and never counts a tool it did not show; the
// heat test's rung and the tour reach the report
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, root, nws }) => {
  const { makeTour, TOUR, heatLine, TRY_MS, WAIT_MS } = await import(require('url').pathToFileURL(path.join(root, 'src', 'tour.js')).href);
  const { TOOLS } = await import(require('url').pathToFileURL(path.join(root, 'src', 'padmap.js')).href);
  ok(TOUR.every((s) => TOOLS.some((t) => t.id === s.id)), 'the test tour names only tools that are in the Tools wheel');
  const t = makeTour(), used = {}; let now = 0; t.begin(0, used);
  now = 10000; t.tick(now, used); used.note = 1; t.tick(now, used); now += TRY_MS; const c = t.tick(now, used); /* (Field note used: on to Sources after 15 s) */
  now += WAIT_MS; t.tick(now, used); /* (Sources never opened: passed over after a minute) */
  t.stop(now + 1000); const line = t.line();
  ok(c && c.title === TOUR[1].name && /^Test tour: 1 of 12 tools tried \(Field note\); not reached: Sources; 10 not shown \(stopped before them\); \d+ s$/.test(line), 'the test tour: a used tool counts as tried, an unopened one is passed over after a minute, the rest count as not shown (' + line + ')');
  ok(/the full 5 minutes/.test(heatLine('noar', 300)) && /not a fair rung/.test(heatLine('noar', 120)) && heatLine('', 300) === null, 'the heat test line says whether the run lasted the 5 minutes');
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await nws(pg, 'down');
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&guide=0&tour=1&heattest=eyes85');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
  const has = await pg.evaluate(() => !!document.getElementById('tourOn') && document.getElementById('heatTest').options.length === 5);
  ok(has, 'Settings has Phone tests: the Test tour switch and the Heat test choice');
  await pg.waitForTimeout(1500);
  const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/\nTest tour: 0 of 12 tools tried; 12 not shown/.test(rep) && /\nHeat test: eyes 85% \(each eye held at 85% across\); ran \d+ s, short of the 5 minutes/.test(rep), 'the report has the Test tour and Heat test lines');
  await pg.close();
};
