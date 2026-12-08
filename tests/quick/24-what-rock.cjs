// (0.10.12) What rock: aim the ring at a spot and the card under it names the rock there (name, age, kind, source).
// Macrostrat's answers are made-up files (tests/fixtures). The Geology layer is left off: the card is its own reading.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, cors }) => {
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); const e0 = errs.length; pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  let units = 0, srcs = 0, down = false;
  await pg.route(/macrostrat\.org\/api\/v2\/geologic_units\/map/, (rt) => { units++; if (down) return rt.fulfill({ status: 503, headers: cors, body: 'down' }); rt.fulfill({ path: path.join(testsDir, 'fixtures', 'macrostrat-rock.json'), contentType: 'application/json', headers: cors }); });
  await pg.route(/macrostrat\.org\/api\/v2\/defs\/sources/, (rt) => { srcs++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'macrostrat-source.json'), contentType: 'application/json', headers: cors }); });
  await pg.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
  await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ geology: false })); } catch (e) {} });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const last = () => pg.evaluate(() => window.geoVR.last()), until = (f, a, ms) => pg.waitForFunction(f, a, { timeout: ms || 8000 }).catch(() => {});
  await pg.evaluate(() => window.geoVR.look(0, -32)); await pg.waitForTimeout(600);
  await pg.evaluate(() => window.geoVR.send({ cmd: 'rock' })); /* (as the Tools ring sends it) */
  await until(() => window.geoVR.last().rockLens && window.geoVR.last().rockLens.named >= 1 && window.geoVR.last().rockLens.card, null, 20000); /* (the controller card, up for its first 12 s, has the card wait) */ let s = await last(), r = s.rockLens || {};
  ok(r.on && r.card && r.named === 1 && units === 1 && srcs === 1, 'What rock: with the Geology layer off, the ring resting on the ground names the rock on a card (' + JSON.stringify({ on: r.on, card: r.card, named: r.named, units, srcs }) + ')');
  const L = r.last || {};
  ok(L.name === 'Test andesite flows' && L.age === 'Miocene to Pliocene, 20 to 3 million years old' && L.type === 'Andesite, with some basalt' && /igneous/.test(L.family), 'the card takes the finest map\'s unit and says its name, age and kind (' + [L.name, L.age, L.type, L.family].join(' | ') + ')');
  ok(/Made-up test geologic map \(2001\)/.test(L.from || '') && /about 10 m off.*1:24,000/.test(L.edge || ''), 'the card names the map it is from and how far off its edges can be (rule C8: ' + L.from + '; ' + L.edge + ')');
  // a new spot is asked once the ring rests there; back to the first spot comes from memory, with no question
  await pg.evaluate(() => window.geoVR.look(8, -36)); await until((n) => window.geoVR.last().rockLens.asked > n, r.asked); s = await last();
  ok(s.rockLens.asked === 2 && units === 2 && srcs === 1, 'a new spot is asked when the ring rests on it, the map\'s details are not asked again (' + s.rockLens.asked + ' asked, ' + units + ' unit questions, ' + srcs + ' map questions)');
  await pg.evaluate(() => window.geoVR.look(0, -32)); await until(() => window.geoVR.last().rockLens.fromMemory >= 1); s = await last();
  ok(s.rockLens.fromMemory >= 1 && units === 2, 'back on the first spot the answer comes from memory (' + s.rockLens.fromMemory + ' from memory, ' + units + ' questions)');
  // the map down: the card says so, and nothing throws
  down = true; await pg.evaluate(() => window.geoVR.look(-8, -36)); await until(() => window.geoVR.last().rockLens.failed >= 1); s = await last();
  ok(s.rockLens.failed === 1 && /503/.test(s.rockLens.err) && s.rockLens.card, 'when the rock map is down the card says so (' + s.rockLens.err + ')');
  // again: off
  await pg.evaluate(() => window.geoVR.send({ cmd: 'rock' })); await until(() => !window.geoVR.last().rockLens.on && !window.geoVR.last().rockLens.card); s = await last();
  ok(!s.rockLens.on && !s.rockLens.card, 'What rock again turns the card off');
  const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/\nWhat rock: opened 1 time; 3 spots asked, 2 rocks named \(1 from memory\), 1 failed/.test(rep), 'the report has a What rock line (' + (/What rock: [^\n]*/.exec(rep) || [''])[0] + ')');
  ok(errs.length === e0, 'nothing threw with What rock' + (errs.length > e0 ? ': ' + errs.slice(e0).join('; ') : ''));
  await pg.close();
};
