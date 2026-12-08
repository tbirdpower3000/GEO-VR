// (0.11.12) Ring run and how fast the app answers (Brian, 8 Dec: "add in code to measure reaction time", "maybe create a
// small game for the plane"). The sums in Node first (a made-up pilot flies a round; nobody at the stick misses every
// ring; the delay counts), then in the view: Tools, Ring run takes off and shows a ring, a stick move toward it is timed,
// B ends the round, and the report has both lines.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, nws, root }) => {
  const imp = (f) => import(require('url').pathToFileURL(path.join(root, 'src', f)).href);
  { const { flight } = await imp('flight.js'), { ringRun, ringLine, RINGS } = await imp('ring-run.js');
    const hills = (x, z) => 200 + 120 * Math.sin(x / 900) * Math.cos(z / 700), half = 10000;
    // a made-up pilot who waits 0.3 s, then steers for the ring
    const fly = (pilot) => { const f = flight(), g = ringRun(7); f.start(0, 0, hills(0, 0), 0); g.start(); let t = 0, low = 0;
      for (let i = 0; i < 60 * 600 && g.on; i++) { t += 1000 / 60; let sx = 0, sy = 0; const R = g.ring;
        if (pilot && R && t - R.shownAt > 300) { const want = Math.atan2(-(R.x - f.x), -(R.z - f.z)), d = Math.atan2(Math.sin(want - f.hdg), Math.cos(want - f.hdg)); /* (roll toward the ring, pull what the bank needs and what the climb to it needs) */
          sx = Math.max(-1, Math.min(1, (Math.max(-1.2, Math.min(1.2, -d * 10)) - f.bank) * 4)); sy = -Math.max(-0.8, Math.min(0.8, (1 / Math.cos(f.bank) - 1) * 0.5 + (Math.atan2(R.y - f.y, Math.hypot(R.x - f.x, R.z - f.z)) - f.pitch) * 12)); }
        if (R && R.y - 45 < hills(R.x, R.z) + 40) low++;
        f.step(1 / 60, { sx, sy }, hills, half); g.step(1 / 60, f, { sx, sy }, hills, half, t); }
      return { g, s: g.sum(), low, f }; };
    const a = fly(true), r = a.s.now, f = a.f;
    ok(!a.g.on && r.rings === RINGS && r.through >= 8 && r.timed >= 9 && r.mid >= 300 && r.mid < 340 && a.low === 0 && f.stalls === 0, 'Ring run: a made-up pilot who steers 0.3 s after each ring shows flies at least 8 of ' + RINGS + ' through in the real flight model, without a stall; each reaction timed at about 0.3 s; no ring low over the hills (' + f.stalls + ' stalls, '  + JSON.stringify(r) + ')');
    const n = fly(false).s.now; ok(n.through === 0 && n.rings === RINGS && n.timed === 0, 'with nobody at the stick every ring is missed and no reaction is made up (' + n.through + ' through, ' + n.timed + ' timed)');
    ok(/Your reactions: Ring run: (8|9|10) of 10 rings flown through; reaction to a ring 0\.3\d s/.test(ringLine(a.s)), 'the report line reads plainly (' + ringLine(a.s) + ')');
    const w = ringRun(1); w.start(); w.warn('STALL', {}, 1000); w.warn('STALL', { sx: 0.1 }, 1200); w.warn('STALL', { thr: 0.8 }, 1450); w.warn('', {}, 2000); w.warn('PULL UP', {}, 3000); w.warn('', {}, 4000);
    /* (0.11.16, Brian's 0.11.12 run: 0.02 s answers were the stick already pulled) a warning that comes with the stick held is timed only from a fresh move */
    w.warn('STALL', { sy: -1 }, 5000); w.warn('STALL', { sy: -1 }, 5100); w.warn('SPEED', { sy: 0 }, 5200); w.warn('SPEED', { sy: -0.9 }, 5500); w.warn('', {}, 6000);
    const ws = w.sum(); ok(ws.warns === 4 && ws.warnTimed === 2 && ws.warnSlow === 500 && ws.warnMissed === 1 && ws.warnBusy === 1, 'a flight warning is timed to the first fresh stick or trigger move, not one already held as it came ('  + JSON.stringify(ws) + ')'); }
  { const mainSrc = require('fs').readFileSync(path.join(root, 'src', 'main.js'), 'utf8'); /* (0.11.16: the iPhone's controller time is on another clock: a press read off it came out at 2000 ms) */
    ok(/padStamp = ts > nw - 100 && ts <= nw \? ts : 0/.test(mainSrc), 'a press is timed by the controller only when its time is on this page\'s clock, from the last 0.1 s; else by when it was read'); }
  { const { lagCount, lagLine } = await imp('lag.js'), l = lagCount(); [5, 12, 9, 30, 150, -3, NaN].forEach((v) => l.add(v));
    const s = l.sum(); ok(s.n === 5 && s.mid === 12 && s.worst === 150 && s.over === 1, 'the delay count gives the middle and the worst, and drops readings from a clock that went wrong (' + JSON.stringify(s) + ')');
    ok(/controller press to the next picture drawn 12 ms \(middle\), worst 150 ms over 5, 1 over 100 ms/.test(lagLine({ press: s, head: { n: 0 } })), 'its report line'); }

  const pj = await b.newPage({ viewport: { width: 844, height: 390 } }); pj.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pj.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pj.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\//, (rt) => rt.abort()); await nws(pj, 'down');
  await pj.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await pj.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pj.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms) => pj.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
  // a press: its time sent as the controller's own would be, then the next picture drawn
  for (let i = 0; i < 3; i++) { await pj.evaluate(() => window.geoVR.send({ pressT: performance.timeOrigin + performance.now() })); await pj.waitForTimeout(150); }
  await until(() => window.geoVR.last().lag && window.geoVR.last().lag.press.n >= 3 && window.geoVR.last().lag.head.n > 0, 8000);
  const lag = (await pj.evaluate(() => window.geoVR.last())).lag || { press: {}, head: {} };
  ok(lag.press.n >= 3 && lag.press.mid < 500 && lag.head.n > 0, 'how fast the app answers is measured: presses and head readings to the picture (' + JSON.stringify(lag) + ')');
  await pj.evaluate(() => window.geoVR.look(0, -10)); await pj.evaluate(() => window.geoVR.send({ cmd: 'rings', by: 'pad' }));
  await until(() => { const l = window.geoVR.last(); return l.flight && l.flight.on && l.rings && l.rings.on && l.rings.side; }, 15000);
  let s = await pj.evaluate(() => window.geoVR.last());
  ok(s.flight.on && s.rings.on && s.rings.rounds === 1 && Math.abs(s.rings.side) === 1, 'Tools, Ring run takes off and shows the first ring (' + JSON.stringify(s.rings) + ')');
  await pj.waitForTimeout(400); await pj.evaluate((sd) => window.geoVR.send({ walk: { x: sd, y: 0 } }), s.rings.side);
  await until(() => window.geoVR.last().rings.now && window.geoVR.last().rings.now.timed === 1, 8000); s = await pj.evaluate(() => window.geoVR.last());
  ok(s.rings.now && s.rings.now.timed === 1 && s.rings.now.mid >= 300, 'a stick move toward the ring is timed as your reaction (' + (s.rings.now && s.rings.now.mid) + ' ms)');
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } })); await pj.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' }));
  await until(() => !window.geoVR.last().flight.on && !window.geoVR.last().rings.on); await pj.waitForTimeout(1200);
  const rep = await pj.evaluate(() => window.geoVR.report()); s = await pj.evaluate(() => window.geoVR.last());
  ok(!s.rings.on && /Your reactions: Ring run: landed before the first ring was reached; reaction to it \d\.\d\d s/.test(rep), 'B lands and ends the round; the report keeps it (' + ((/Your reactions:.*/.exec(rep) || [''])[0]) + ')');
  ok(/How fast the app answers: controller press to the next picture drawn \d+ ms \(middle\)/.test(rep) && /"pressMs":\d+/.test(rep), 'the report says how fast the app answers, and the log line has it (' + ((/How fast the app answers:.*/.exec(rep) || [''])[0]) + ')');
  await pj.close();
};
