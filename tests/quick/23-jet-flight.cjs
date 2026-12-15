// (0.10.11) jet flight: the Tools ring's Jet flight lifts you off; the right trigger speeds you up, the left stick banks
// and turns (the view leans a little), a dive never takes you into the ground, the map's edge turns you back, B lands
// you. Only the camera moves (Brian, 8 Dec, C10): nothing is added round you.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, pace, errs, path, testsDir, nws, cors, root }) => {
  // the sums alone (src/flight.js), in Node: flat out toward the edge of a 20 km place for two minutes, then a dive
  // into a 3 km wall ahead, a picture every 1/60 s
  { const { flight, LEAN_MAX } = await import(require('url').pathToFileURL(path.join(root, 'src', 'flight.js')).href);
    const f = flight(), half = 10000, flat = () => 0; f.start(0, 0, 0, 0); let outside = 0, under = 0;
    for (let i = 0; i < 7200; i++) { f.step(1 / 60, { thr: 1 }, flat, half); if (Math.max(Math.abs(f.x), Math.abs(f.z)) > half) outside++; }
    ok(f.edgeTurns > 0 && outside === 0 && f.v > 300 && f.v <= 400 * 1.15, 'flat out, the map\'s edge turns the nose home and you never leave the place (' + f.edgeTurns + ' turns home)');
    const wall = (x, z) => Math.max(0, 7000 - z); f.start(0, 9000, 0, 0); f.v = 400; /* (a slope of 45 degrees, 7 km long) */
    for (let i = 0; i < 600; i++) { f.step(1 / 60, { sy: 1 }, wall, half); if (f.y < wall(f.x, f.z) + 2 - 1e-6) under++; }
    ok(under === 0 && f.snaps === 0 && f.lifted > 2000, 'diving at a 45 degree mountainside at full speed, you are lifted smoothly over it, never into it (lifted ' + Math.round(f.lifted) + ' m, ' + f.snaps + ' jumps)');
    f.start(0, 0, 0, 0); for (let i = 0; i < 600; i++) f.step(1 / 60, { sx: 1 }, flat, half);
    ok(Math.abs(f.lean() - LEAN_MAX) < 1e-6 && f.hdg < -1, 'a full bank turns you right, the view leaning no more than ' + Math.round(LEAN_MAX * 180 / Math.PI) + ' degrees');
    // (0.11.9, Brian 8 Dec: "I want it to bleed in turns, stall and have cockpit warnings"; C11)
    const t = flight(); t.start(0, 0, 0, 0); t.v = 300; for (let i = 0; i < 90; i++) t.step(1 / 60, { sx: 1 }, flat, half); const v0 = t.v, h0 = t.hdg;
    for (let i = 0; i < 300; i++) t.step(1 / 60, { sx: 0.001, sy: -0.85 }, flat, half);
    ok(t.v < v0 - 25 && t.n > 5 && t.stalls === 0 && h0 - t.hdg > 1, 'a hard turn pulls over 5 g and bleeds speed (' + Math.round(v0) + ' to ' + Math.round(t.v) + ' m/s in 5 s, ' + t.n.toFixed(1) + ' g, no stall)');
    const s = flight(); s.start(0, 0, 0, 0); s.v = 125; s.thr = 0.2; let sawSpeed = false; for (let i = 0; i < 120; i++) { s.step(1 / 60, { sy: -1 }, flat, half); sawSpeed = sawSpeed || s.warn.text === 'SPEED'; }
    const stalled = s.stalled && s.warn.text === 'STALL'; for (let i = 0; i < 900; i++) s.step(1 / 60, { thr: 1 }, flat, half);
    ok(stalled && s.stalls === 1 && !s.stalled, 'a full yank when slow stalls (STALL shown), and letting go with the throttle up flies out of it (' + Math.round(s.v) + ' m/s after)');
    // (0.11.14, Brian's 0.11.9 phone run: 77 stalls and 106 SPEED warnings) a full pull at speed is a hard turn, not a
    // stall, and a warning that flickers at its edge stays up as one warning
    const h = flight(); h.start(0, 0, 0, 0); h.v = 250; h.thr = 1; let hs = 0; for (let i = 0; i < 180; i++) { h.step(1 / 60, { sy: -1 }, flat, half); if (h.warn.text === 'SPEED' || h.warn.text === 'STALL') hs++; }
    ok(h.stalls === 0 && hs === 0 && h.n > 5, 'a full pull at 250 m/s for 3 s turns hard (' + h.n.toFixed(1) + ' g) with no stall and no SPEED warning');
    const k = flight(); k.start(0, 0, 0, 0); k.v = 95; k.step(1 / 60, {}, flat, half); const k0 = k.warn.text; let held = 0;
    for (let i = 0; i < 180; i++) { k.v = 220; k.step(1 / 60, {}, flat, half); if (k.warn.text === 'SPEED') held++; }
    ok(k0 === 'SPEED' && held >= 80 && held < 100 && k.warn.text === '' && k.warned.SPEED === 1, 'a warning stays up about 1.5 s, then goes, counted once (' + held + ' pictures)');
    { const src = require('fs').readFileSync(path.join(root, 'src', 'view', 'jet-plane.js'), 'utf8'), dw = require('fs').readFileSync(path.join(root, 'src', 'draw-worker.js'), 'utf8');
      /* (three.js keys every object's program on the scene's lights: hiding or adding the plane's lights remade them all,
         2.6 s frozen on the phone as a flight began) */
      ok(!/rig\.visible\s*=/.test(src) && /planeLights\(world\)/.test(dw) && /planeWarm\(/.test(dw), 'the plane\'s lights are in the scene from the start and never hidden, and its programs are made before Start'); }
    const p = flight(); p.start(0, 0, 0, 0); p.v = 300; let pull = false; for (let i = 0; i < 400 && !pull; i++) { p.step(1 / 60, { sy: 1 }, flat, half); pull = p.warn.text === 'PULL UP'; }
    ok(pull && p.y > 2, 'diving at the ground, PULL UP warns while there is still room (' + Math.round(p.y) + ' m up)');
    const o = flight(); o.start(0, 0, 0, 0); o.v = 395; o.thr = 1; o.pitch = -0.5; for (let i = 0; i < 240; i++) o.step(1 / 60, { thr: 1 }, () => -20000, half);
    ok(o.warned.OVERSPEED >= 1, 'past the top speed, OVERSPEED is shown');
    // (0.11.22) OVER G only at the very limit: a 1 s full pull at speed does not warn; the top g held over 2 s does
    const q = flight(); q.start(0, 0, 0, 0); q.v = 300; q.thr = 1; for (let i = 0; i < 60; i++) q.step(1 / 60, { sy: -1 }, flat, half); const q1 = !q.warned['OVER G'];
    for (let i = 0; i < 120; i++) q.step(1 / 60, { sy: -1 }, flat, half);
    ok(q1 && q.warned['OVER G'] === 1, 'OVER G only at the very limit: none after a 1 s full pull, once after 3 s held (' + q.n.toFixed(1) + ' g)'); }

  const pj = await b.newPage({ viewport: { width: 844, height: 390 } }); pj.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pj.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pj.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\//, (rt) => rt.abort()); await nws(pj, 'down');
  await pj.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await pj.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pj.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms, arg) => pj.waitForFunction(f, arg === undefined ? null : arg, { timeout: ms || 10000 }).catch(() => {});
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
  // the right trigger: throttle up (it stays where it is left), and the jet speeds up
  const v1 = f.v; await pj.evaluate(() => window.geoVR.send({ thr: [0, 1] })); await until(() => window.geoVR.last().flight.thr >= 100, 15000); await pj.evaluate(() => window.geoVR.send({ thr: [0, 0] }));
  await until((v) => window.geoVR.last().flight.v > v + 10, 15000, v1);
  await until(() => window.geoVR.last().flight.km > 0.1, 15000); /* (waits for the state, not a set time: a slow machine draws few pictures, each at most 0.1 s of flight) */ f = await fl();
  ok(f.thr === 100, 'the right trigger opens the throttle, which stays open (' + f.thr + ')'); pace(f.v > v1 && f.km > 0.1, 'with the throttle open you speed up and fly forward (' + v1 + ' to ' + f.v + ' m/s, ' + f.km + ' km)');
  // the left stick: a bank, the view leaning into it
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 1, y: 0 } })); await until(() => Math.abs(window.geoVR.last().flight.lean) >= 5, 5000); f = await fl();
  ok(f.lean >= 5 && f.lean <= 10, 'the left stick banks you and the view leans a little into the turn, at most 10 degrees (' + f.lean + ')');
  // (0.11.16, the owner's 0.11.12 run: the phone hot for 414 s of 471) flying on a hot phone, the far ground is drawn with
  // every 2nd point, as on the table
  { const t0 = (await pj.evaluate(() => window.geoVR.last())).lod.tris; await pj.evaluate(() => window.geoVR.send({ heat: 'serious' }));
    await until((t) => window.geoVR.last().lod.tris < t * 0.7, 8000, t0); const t1 = (await pj.evaluate(() => window.geoVR.last())).lod.tris; await pj.evaluate(() => window.geoVR.send({ heat: 'nominal' }));
    ok(t1 < t0 * 0.7, 'flying on a hot phone, the ground is drawn with fewer triangles (' + t0 + ' to ' + t1 + ')'); }
  // a dive at speed: lifted over the ground, never into it
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await until(() => window.geoVR.last().flight.lifted > 0, 20000); f = await fl();
  ok(f.above >= 2 && f.lifted > 0 && f.warned['PULL UP'] >= 1, 'a long dive warns PULL UP and never takes you into the ground (' + f.above + ' m above it, lifted ' + f.lifted + ' m, ' + JSON.stringify(f.warned) + ')');
  // (0.11.20, the PC controller test) flying, A (a pick) and D-pad down (the next place) do nothing: only flight's controls act
  { const site0 = (await pj.evaluate(() => window.geoVR.last())).siteKey; await pj.evaluate(() => { window.geoVR.send({ tap: true, by: 'pad' }); window.geoVR.send({ cmd: 'site', arg: 'grand-canyon', by: 'pad' }); window.geoVR.send({ cmd: 'detail', by: 'pad' }); });
    await until(() => window.geoVR.last().flight.blocked >= 3, 5000); await pj.waitForTimeout(800); const s2 = await pj.evaluate(() => window.geoVR.last());
    ok(s2.flight.on && s2.flight.blocked >= 3 && s2.siteKey === site0, 'flying, A, X and D-pad down are ignored: still flying over the same place (' + JSON.stringify({ on: s2.flight.on, blocked: s2.flight.blocked, site: s2.siteKey }) + ')'); }
  // B lands you where you are
  await pj.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await until(() => !window.geoVR.last().flight.on); await pj.waitForTimeout(800);
  const s = await pj.evaluate(() => window.geoVR.last()), rep = await pj.evaluate(() => window.geoVR.report());
  ok(!s.flight.on && s.flight.lands === 1 && s.mode === 'standing at full size', 'B lands you on the ground where you were flying (' + s.mode + ')');
  ok(/Jet flight: 1 flight, top speed \d+ m\/s \(\d+ km\/h\), [\d.]+ km flown/.test(rep), 'the report has the Jet flight line (' + ((/Jet flight:.*/.exec(rep) || [''])[0]) + ')');
  await pj.close();
};
