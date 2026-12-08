// (0.11.8) The Sextant: the sky sums on their own in node (the stars and the Sun, sight reduction, a star fix made with
// no GPS), then in the view: Tools, Sextant, a made-up head held on three stars in turn, A for each sight, and the star
// fix against a made-up GPS spot in mid-ocean (no real place). The sky's clock is set to a fixed night; it runs on while
// the sights are taken, so the head (aimed for that one moment) is a few km off by the third sight, as it should be.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, root, testsDir, cors }) => {
  const S = await import(require('url').pathToFileURL(path.join(root, 'src', 'sky.js')).href);
  const T = Date.UTC(2026, 11, 8, 3, 0, 0), AT = { lat: 30, lon: -40 }; /* (a night, a spot in the middle of the Atlantic) */
  // ---- the sums
  ok(S.STARS.length === 58 && S.BODIES[0].name === 'Sun' && S.BODIES[1].name === 'Sirius', 'sextant: 57 navigational stars and Polaris, the Sun first, then brightest first (' + S.STARS.length + ')');
  const sol = S.sunPlace(Date.UTC(2026, 5, 21, 8, 25)), eqx = S.sunPlace(Date.UTC(2026, 2, 20, 14, 46));
  ok(Math.abs(sol.dec - 23.436) < 0.02 && Math.abs(eqx.dec) < 0.02, 'sextant: the Sun stands 23.44 degrees north at the June solstice and on the equator at the March equinox (' + sol.dec.toFixed(3) + ', ' + eqx.dec.toFixed(3) + ')');
  const pol = [10, 35, 60].map((lat) => S.skyAt('Polaris', T, lat, -40).trueH - lat);
  ok(pol.every((d) => Math.abs(d) < 0.8), 'sextant: Polaris stands about as high as the latitude, as navigators use it (off by ' + pol.map((d) => d.toFixed(2)).join(', ') + ' degrees)');
  ok(Math.abs(S.refrSeen(0) * 60 - 34.5) < 1 && S.refrSeen(45) * 60 < 1.1, "sextant: the air lifts a body on the level by about 34', at 45 degrees by about 1' (" + (S.refrSeen(0) * 60).toFixed(1) + "', " + (S.refrSeen(45) * 60).toFixed(2) + "')");
  const up = S.BODIES.map((x) => ({ name: x.name, ...S.skyAt(x.name, T, AT.lat, AT.lon) })).filter((x) => x.h > 15 && x.h < 70);
  const pickThree = () => { const out = [up[0]]; for (const x of up) if (out.length < 3 && out.every((o) => Math.abs(((x.z - o.z + 540) % 360) - 180) > 50)) out.push(x); return out; };
  const three = pickThree(), sights = three.map((x) => ({ name: x.name, ms: T, seen: x.h, az: null }));
  let f = S.starFix(sights);
  ok(three.length === 3 && f && S.distKm(f, AT) < 1 && !f.twin, 'sextant: three perfect sights (' + three.map((x) => x.name).join(', ') + ') make a fix within 1 km, searched over the whole Earth with no starting guess (' + (f ? S.distKm(f, AT).toFixed(2) : '-') + ' km)');
  const noisy = sights.map((s, i) => ({ ...s, seen: s.seen + [0.5, -0.4, 0.3][i] }));
  f = S.starFix(noisy); const nk = f ? S.distKm(f, AT) : 1e9;
  ok(nk > 10 && nk < 120, 'sextant: heights off by half a degree put the fix tens of km off, as a phone would (' + Math.round(nk) + ' km)');
  f = S.starFix(sights.slice(0, 2));
  ok(f && f.twin && (S.distKm(f, AT) < 1 || S.distKm(f.twin, AT) < 1), 'sextant: two heights and no compass give two spots, and it says so');
  // ---- in the view
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); const e0 = errs.length; pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pg.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
  await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {} });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const last = () => pg.evaluate(() => window.geoVR.last()), until = (fn, a, ms) => pg.waitForFunction(fn, a, { timeout: ms || 8000 }).catch(() => {});
  await pg.evaluate(([T, AT]) => { window.geoVR.send({ cmd: 'skyclock', arg: T }); window.geoVR.send({ geo: { lat: AT.lat, lon: AT.lon, acc: 8, alt: 0, altAcc: 5, speed: 0, t: Date.now() } }); window.geoVR.send({ cmd: 'sextant', by: 'pad' }); }, [T, AT]);
  await until(() => window.geoVR.last().sextant && window.geoVR.last().sextant.on); let s = await last();
  ok(s.sextant && s.sextant.on && s.sextant.from === 'gps', 'sextant: Tools, Sextant turns it on, the stars drawn for the GPS spot (' + JSON.stringify(s.sextant && { on: s.sextant.on, from: s.sextant.from }) + ')');
  const north = s.compass ? s.compass.yaw : 0;
  for (const [i, x] of three.entries()) {
    await pg.evaluate(([y, p]) => window.geoVR.look(y, p), [north - x.z, x.h]);
    await until((n) => window.geoVR.last().sextant.target === n, x.name);
    s = await last(); const named = s.sextant.target;
    await pg.evaluate(() => window.geoVR.tap()); /* (A, as the controller sends it) */
    await until((n) => window.geoVR.last().sextant.taken >= n, i + 1, 6000); s = await last();
    ok(named === x.name && s.sextant.taken === i + 1, 'sextant: the ring on ' + x.name + ' names it, and A takes a 2 s sight (' + named + ', ' + s.sextant.taken + ' taken)');
    if (i === 1) ok(s.sextant.fix && s.sextant.fix.twin, 'sextant: after two sights with no compass the card asks for a third (two spots fit)');
  }
  const fx = s.sextant.fix || {};
  ok(fx.n === 3 && !fx.twin && fx.km != null && fx.km < 5, 'sextant: three sights make a star fix within 5 km of the GPS when the head is held exactly on the stars (' + JSON.stringify(fx) + ')');
  await until(() => window.geoVR.last().sextant.card, null, 20000); s = await last();
  ok(s.sextant.card, 'sextant: the card is up under the ring');
  // A with no star near the ring: no sight, said so
  await pg.evaluate(() => window.geoVR.look(0, -60)); await pg.waitForTimeout(700); await pg.evaluate(() => window.geoVR.tap());
  await until(() => window.geoVR.last().sextant.none >= 1); s = await last();
  ok(s.sextant.none === 1 && s.sextant.taken === 3, 'sextant: A with no star near the ring takes no sight');
  await pg.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await until(() => !window.geoVR.last().sextant.on); s = await last();
  ok(!s.sextant.on, 'sextant: B closes it');
  const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; }), line = (/Sextant: [^\n]*/.exec(rep) || [''])[0];
  ok(/^Sextant: opened 1 time; 3 bodies sighted \(3 sights, 1 with no star near the ring\), drawn stars \(practice\); fix [\d.]+ km \(\d+ nm\) [NESW]{1,2} of GPS, heights miss by [\d.]+'$/.test(line), 'sextant: the report has a Sextant line (' + line + ')');
  ok(!/\b30\b|-40|lat|lon/.test(line), 'sextant: the report line holds no position');
  ok(errs.length === e0, 'nothing threw with the Sextant' + (errs.length > e0 ? ': ' + errs.slice(e0).join('; ') : ''));
  await pg.close();
};
