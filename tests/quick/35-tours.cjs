// The virtual wearer's tours (tests/sim/tour.cjs): the fake phone plays tests/tours/stand-and-walk.tour (look down, press A
// to stand, look round, walk, B back to the table) and jet-flight.tour (Jet flight opened from the Tools wheel by its
// name, throttle, climb, roll, B to land) and flight-clashes.tour (A, X, Y and D-pad down do nothing while flying), and
// each move's check must hold. Every tour
// file in tests/tours/ must also read without a mistake, and none may use RB. (The page's side only: not a phone test.)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir }) => {
  const T = require(path.join(testsDir, 'sim', 'tour.cjs'));
  for (const name of T.list()) { let why = ''; try { T.parse(T.tourFile(name).text); } catch (e) { why = e.message; } ok(!why, 'tours: ' + name + '.tour reads with no mistake' + (why ? ' (' + why + ')' : '')); }
  let refused = ''; try { T.parse('press RB'); } catch (e) { refused = e.message; } ok(/never used/.test(refused), 'tours: a tour cannot press RB');
  // the tours played here, each on a fresh page (flight-clashes: A, X, Y and the D-pad do nothing while flying, C6)
  for (const [name, want] of [['stand-and-walk', ['A', 'B']], ['jet-flight', ['LB', 'A', 'RT', 'B']], ['flight-clashes', ['A', 'Down', 'X', 'Y', 'B']]]) {
    const pm = await b.newPage({ viewport: { width: 844, height: 390 } }); const e0 = errs.length; pm.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pm.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    if (process.env.MESHOPT_DIR) await pm.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
    await pm.addInitScript(() => { window.__simOpts = { script: 'none' }; });
    await pm.addInitScript({ path: path.join(testsDir, 'sim', 'fake-phone.js') });
    await pm.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
    const res = await T.play(pm, T.parse(T.tourFile(name).text), { errs });
    for (const r of res.rows.filter((x) => !x.ok || /^(expect|tool)/.test(x.line))) ok(r.ok, 'tours: ' + name + ' line ' + r.n + ', ' + r.line + (r.note ? ' (' + r.note + ')' : ''));
    ok(!res.end.presses.RB && want.every((k) => res.end.presses[k] >= 1), 'tours: ' + name + ' pressed ' + want.join(', ') + ' and never RB (' + JSON.stringify(res.end.presses) + ')');
    ok(errs.length === e0, 'tours: ' + name + ', no page errors' + (errs.length > e0 ? ' (' + errs.slice(e0).join(' | ') + ')' : ''));
    await pm.close();
  }
};
