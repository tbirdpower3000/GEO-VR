// (0.10.11) jet flight: the Tools ring's Jet flight lifts you off; the right trigger speeds you up, the left stick banks
// and turns (the view leans a little), a dive never takes you into the ground, the map's edge turns you back, B lands
// you. Only the camera moves (Brian, 8 Dec, C10): nothing is added round you.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, nws, cors, root }) => {
  // the sums alone (src/flight.js), in Node: flat out toward the edge of a 20 km place for two minutes, then a dive
  // into a 3 km wall ahead, a picture every 1/60 s
  { const { flight, LEAN_MAX } = await import(require('url').pathToFileURL(path.join(root, 'src', 'flight.js')).href);
    const f = flight(), half = 10000, flat = () => 0; f.start(0, 0, 0, 0); let outside = 0, under = 0;
    for (let i = 0; i < 7200; i++) { f.step(1 / 60, { thr: 1 }, flat, half); if (Math.max(Math.abs(f.x), Math.abs(f.z)) > half) outside++; }
    ok(f.edgeTurns > 0 && outside === 0 && f.v === 400, 'flat out, the map\'s edge turns the nose home and you never leave the place (' + f.edgeTurns + ' turns home)');
    const wall = (x, z) => Math.max(0, 7000 - z); f.start(0, 9000, 0, 0); f.v = 400; /* (a slope of 45 degrees, 7 km long) */
    for (let i = 0; i < 600; i++) { f.step(1 / 60, { sy: -1 }, wall, half); if (f.y < wall(f.x, f.z) + 2 - 1e-6) under++; }
    ok(under === 0 && f.snaps === 0 && f.lifted > 2000, 'diving at a 45 degree mountainside at full speed, you are lifted smoothly over it, never into it (lifted ' + Math.round(f.lifted) + ' m, ' + f.snaps + ' jumps)');
    f.start(0, 0, 0, 0); for (let i = 0; i < 300; i++) f.step(1 / 60, { sx: 1 }, flat, half);
    ok(Math.abs(f.lean() - LEAN_MAX) < 1e-6 && f.hdg < -1, 'a full bank turns you right, the view leaning no more than ' + Math.round(LEAN_MAX * 180 / Math.PI) + ' degrees'); }

  const pj = await b.newPage({ viewport: { width: 844, height: 390 } }); pj.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pj.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pj.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\//, (rt) => rt.abort()); await nws(pj, 'down');
  await pj.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await pj.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pj.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms) => pj.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
  const fl = async () => (await pj.evaluate(() => window.geoVR.last())).flight || {};
  // from the table: the tool takes you to full size, flying
  await pj.evaluate(() => window.geoVR.look(0, -10)); await pj.evaluate(() => window.geoVR.send({ cmd: 'jet', by: 'pad' }));
  await until(() => { const l = window.geoVR.last(); return l.flight && l.flight.on && l.mode === 'standing at full size'; });
  let f = await fl(); ok(f.on && f.starts === 1 && f.above > 50, 'Jet flight in the Tools ring lifts you off over the place (' + JSON.stringify(f) + ')');
  // (0.11.7, Brian 8 Dec: "it doesn't start, we are still stuck walking") in the iPhone app ARKit sends the head's
  // position many times a second; each small step used to land the jet at once. Now the step moves the jet with it.
  for (let i = 1; i <= 12; i++) { await pj.evaluate((k) => window.geoVR.send({ pos: [0.01 * k, 1.6, -0.02 * k], track: 'normal' }), i); await pj.waitForTimeout(80); }
  await pj.waitForTimeout(600); f = await fl(); ok(f.on && f.lands === 0, 'ARKit\'s small head steps do not land the jet (' + JSON.stringify({ on: f.on, lands: f.lands }) + ')');
  { const { TOOLS } = await import(require('url').pathToFileURL(path.join(root, 'src', 'padmap.js')).href); ok(TOOLS[0].id === 'jet', 'Jet flight is first in the Tools ring: LB then A takes off'); }
  // the right trigger: faster; let go and the speed holds
  await pj.evaluate(() => window.geoVR.send({ thr: [0, 1] })); await until(() => window.geoVR.last().flight.v > 150, 15000); await pj.evaluate(() => window.geoVR.send({ thr: [0, 0] }));
  await until(() => window.geoVR.last().flight.km > 0.1, 15000); /* (waits for the state, not a set time: a slow machine draws few pictures, each at most 0.1 s of flight) */ f = await fl();
  ok(f.v > 150 && f.km > 0.1, 'the right trigger speeds you up and you fly forward (' + f.v + ' m/s, ' + f.km + ' km)');
  // the left stick: a bank, the view leaning into it
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 1, y: 0 } })); await until(() => Math.abs(window.geoVR.last().flight.lean) >= 5, 5000); f = await fl();
  ok(f.lean >= 5 && f.lean <= 10, 'the left stick banks you and the view leans a little into the turn, at most 10 degrees (' + f.lean + ')');
  // a dive at speed: lifted over the ground, never into it
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: -1 } })); await pj.waitForTimeout(3000); f = await fl();
  ok(f.above >= 2 && f.lifted > 0, 'a long dive never takes you into the ground (' + f.above + ' m above it, lifted ' + f.lifted + ' m)');
  // B lands you where you are
  await pj.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await until(() => !window.geoVR.last().flight.on); await pj.waitForTimeout(800);
  const s = await pj.evaluate(() => window.geoVR.last()), rep = await pj.evaluate(() => window.geoVR.report());
  ok(!s.flight.on && s.flight.lands === 1 && s.mode === 'standing at full size', 'B lands you on the ground where you were flying (' + s.mode + ')');
  ok(/Jet flight: 1 flight, top speed \d+ m\/s \(\d+ km\/h\), [\d.]+ km flown/.test(rep), 'the report has the Jet flight line (' + ((/Jet flight:.*/.exec(rep) || [''])[0]) + ')');
  await pj.close();
};
