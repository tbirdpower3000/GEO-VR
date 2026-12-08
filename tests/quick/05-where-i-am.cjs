// (step 2) Where you are: a made-up GPS position and height; the elevation tiles are all one bundled tile
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, testsDir, nws, nwsAsked }) => {
  let s;
  const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await p2.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  let tiles = 0; await p2.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { tiles++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
  await p2.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} }); await nws(p2, 'alert');
  await p2.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&geo=46.2,-122.2,9000');
  await p2.waitForFunction(() => window.geoVR && window.geoVR.last() && /Where you are/.test(window.geoVR.last().site), null, { timeout: 30000 });
  await p2.waitForTimeout(1200); s = await p2.evaluate(() => window.geoVR.last());
  ok(tiles === 9, 'nine elevation tiles are fetched round the GPS position (' + tiles + ')');
  ok(s.mode === 'standing at full size' && s.gps && s.gps.following, 'Where I am stands you at your own spot, following the GPS');
  ok(s.gps && s.gps.above > 3, 'a GPS height well above the ground lifts you (' + Math.round(s.gps && s.gps.above) + ' m above)');
  await p2.waitForFunction(() => window.geoVR.weatherShown() >= 1, null, { timeout: 10000 }).catch(() => {});
  ok(await p2.evaluate(() => window.geoVR.weatherShown() === 1 && window.geoVR.weather().alerts.length === 1), 'a weather alert shows as a banner in the viewer, once');
  // the top bar redraws once a second, so on a fast computer the banner can come before the bar names it
  await p2.waitForFunction(() => /Winter Storm Warning/.test(document.getElementById('live').textContent), null, { timeout: 5000 }).catch(() => {});
  ok(/Winter Storm Warning/.test(await p2.evaluate(() => document.getElementById('live').textContent)), 'the bar at the top names the alert');
  const pts = nwsAsked.filter((u) => /\/points\/|point=/.test(u)).map((u) => decodeURIComponent(u).match(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)).filter(Boolean);
  ok(pts.length >= 2 && pts.every((m) => !/\.\d{4}/.test(m[1]) && !/\.\d{4}/.test(m[2])), 'the weather service is asked for the GPS spot, rounded to 3 decimals at most');
  const repW = await p2.evaluate(() => window.geoVR.report());
  const wl = (repW.match(/Weather: .*/) || [''])[0];
  ok(/for the GPS spot; 1 alert \(Winter Storm Warning, Severe\); reading observed /.test(wl), 'the report has the weather (' + wl + ')');
  ok(!/TST|Test County|46\.2|122\.2/.test(wl), 'the report\'s weather line holds no station, area or position');
  // (0.6.0) standing still, a GPS that wanders by 8 m leaves you where you are; a real 60 m move still moves you
  const at2 = s.spot;
  for (let q = 0; q < 12; q++) { await p2.evaluate((q) => window.geoVR.send({ geo: { lat: 46.2 + (q % 2 ? 7e-5 : -7e-5), lon: -122.2 + (q % 3 ? 1e-4 : -1e-4), acc: 10, alt: 9000, altAcc: 4, speed: 0, t: Date.now() + q * 1000 } }), q); await p2.waitForTimeout(80); }
  await p2.waitForTimeout(1500); s = await p2.evaluate(() => window.geoVR.last());
  ok(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z) < 3, 'standing still, an 8 m GPS wobble does not slide you (' + Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z).toFixed(1) + ' m)');
  for (let q = 0; q < 6; q++) { await p2.evaluate((q) => window.geoVR.send({ geo: { lat: 46.2 + 54e-5, lon: -122.2, acc: 5, alt: 9000, altAcc: 4, speed: 1.4, t: Date.now() + 20000 + q * 1000 } }), q); await p2.waitForTimeout(80); }
  await p2.waitForFunction((a) => { const l = window.geoVR.last(); return l && Math.hypot(l.spot.x - a.x, l.spot.z - a.z) > 40; }, at2, { timeout: 10000 }).catch(() => {}); s = await p2.evaluate(() => window.geoVR.last()); /* (wait for the walk to arrive, not a fixed 3 s: on GitHub's slower machine it had come 37 m by then) */
  ok(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z) > 40, 'a real 60 m walk still moves you (' + Math.round(Math.hypot(s.spot.x - at2.x, s.spot.z - at2.z)) + ' m)');
  const live2 = await p2.evaluate(() => document.getElementById('live').textContent);
  const rep2 = await p2.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(!/46\.\d|122\.\d/.test(rep2 + live2) && /Where you are/.test(rep2) && await p2.evaluate(() => window.geoVR.noPos('at 46.1912, -122.1944 now') === 'at (position left out) now'), 'the report and the live bar hold no latitude or longitude');
  const decl = await p2.evaluate(async () => (await import('/src/wmm.js')).declination(46.2, -122.2, 0, new Date(Date.UTC(2026, 11, 7))));
  ok(decl > 13.5 && decl < 15.5, 'the magnetic model puts north 14 to 15 degrees east of true at Mount St. Helens (' + decl.toFixed(1) + ')');
  ok(/Worst gaps:/.test(rep2), 'the report lists the worst gaps');
  await p2.unrouteAll(); await nws(p2, 'down'); await p2.evaluate(() => window.geoVR.weatherAgain());
  const wl2 = (await p2.evaluate(() => window.geoVR.report())).match(/Weather: .*/)[0];
  ok(/Winter Storm Warning/.test(wl2) && /saved copy/.test(wl2), 'with no signal, the saved weather is used and says so (' + wl2 + ')');
  ok(/GPS: \d+ fixes/.test(rep2) && /Compass:/.test(rep2), 'the report has the GPS and the compass');
  ok(errs.length === 0, 'nothing threw with the GPS' + (errs.length ? ': ' + errs.join('; ') : ''));
};
