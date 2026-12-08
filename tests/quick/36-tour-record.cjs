// Recording a tour (tests/sim/fake-phone.js __sim.record, scripts/sim.cjs --record=name): what the virtual wearer does in
// the simulator (head turns and steps, presses, holds, sticks) is written as a tour that reads with no mistake and plays
// back. Also: with pad 'real' the fake controller steps aside, so a real one plugged into the computer is the one read.
// (The page's side only: nothing here was tried on a phone.)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir }) => {
  const T = require(path.join(testsDir, 'sim', 'tour.cjs'));
  const open = async (opts) => { const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    if (process.env.MESHOPT_DIR) await pg.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
    await pg.addInitScript((o) => { window.__simOpts = o; }, opts); await pg.addInitScript({ path: path.join(testsDir, 'sim', 'fake-phone.js') });
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
    await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 }).catch(() => {}); return pg; };
  const e0 = errs.length;
  // with a real controller asked for, the fake one is not what the page reads (no controller here: none at all)
  const pr = await open({ script: 'none', pad: 'real' }); const real = await pr.evaluate(() => ({ now: window.__sim.padNow(), ids: window.__sim.realPads() })); await pr.close();
  ok(!real.now || real.now.id !== 'Xbox Wireless Controller (simulated)', 'tour recording: with --pad=real the page reads the real controller, not the fake (' + (real.now ? real.now.id : 'none plugged in here') + ')');
  // record a short session done by the made-up wearer, then play the recording on a fresh page
  const p1 = await open({ script: 'none' }); await p1.evaluate(() => window.__sim.record());
  await T.play(p1, T.parse('look 0 -35 over 1\nwait 1\npress A\nwait 3\nlook 50 -10 over 1.5\nwait 0.5\nwalk 2 over 2\nstick rx 0.7 for 1\nhold LT 1\nwait 1\npress B\nwait 1'), {});
  const txt = await p1.evaluate(() => window.__sim.recorded()); await p1.close();
  let steps = [], why = ''; try { steps = T.parse(txt); } catch (e) { why = e.message; }
  const has = (re) => steps.some((s) => re.test(s.line));
  ok(!why && has(/^press A$/) && has(/^press B$/) && has(/^hold LT 1(\.\d)?$/) && has(/^stick rx 0\.7 for/) && has(/^walk /) && has(/^look 50 -10 /) && !/RB/.test(txt),
    'tour recording: the session is written as a tour with its look, walk, presses, hold and stick, and no RB (' + (why || steps.map((s) => s.line).join(' | ')) + ')');
  const p2 = await open({ script: 'none' }); const res = await T.play(p2, steps.concat(T.parse('expect mode has table within 15')), { errs }); await p2.close();
  ok(res.ok && res.end.presses.A >= 1 && res.end.presses.B >= 1, 'tour recording: the recorded tour plays back and ends on the table (' + res.rows.filter((r) => !r.ok).map((r) => r.line + ': ' + r.note).join('; ') + ')');
  ok(errs.length === e0, 'tour recording: no page errors' + (errs.length > e0 ? ' (' + errs.slice(e0).join(' | ') + ')' : ''));
};
