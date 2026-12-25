// (0.11.13) Fly drone: a drone kept in My drones flies over the place from the Tools ring. It lands ahead of you on the
// ground, the left stick lifts it and it holds its height when let go, the right stick flies it, D-pad up shows its own
// camera, B stops the flight and puts you back where you stood, and nothing throws. Also: a drone of 600,000 triangles
// is simplified when it is kept, so it flies smoothly (the spec's example 6; its frame rate is measured on the PC).
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, nws }) => {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  // a made-up drone as an indexed .glb: a flat grid of n by n squares (two triangles each), w metres across, 2 cm thick in the middle
  function grid(n, w) { const pos = new Float32Array((n + 1) * (n + 1) * 3), idx = new Uint32Array(n * n * 6); let k = 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * w, z = (j / n - 0.5) * w; pos.set([x, 0.02 * Math.max(0, 1 - Math.hypot(x, z) / (w / 4)), z], k); k += 3; }
    k = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.set([a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2], k); k += 6; }
    const lo = [-w / 2, 0, -w / 2], hi = [w / 2, 0.02, w / 2], pb = pos.byteLength, bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idx.buffer)]);
    const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.2, 0.1, 1] } }],
      accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5125, count: idx.length, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pb }, { buffer: 0, byteOffset: pb, byteLength: idx.byteLength }], buffers: [{ byteLength: bin.length }] }));
    const jl = (json.length + 3) & ~3, out = Buffer.alloc(28 + jl + bin.length, 0x20); out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
    out.writeUInt32LE(jl, 12); out.writeUInt32LE(0x4e4f534a, 16); json.copy(out, 20); out.writeUInt32LE(bin.length, 20 + jl); out.writeUInt32LE(0x004e4942, 24 + jl); bin.copy(out, 28 + jl); return out; }
  const pd = await ctx.newPage(); pd.on('pageerror', (e) => errs.push('drones.html: ' + e.message));
  await pd.goto('http://localhost:' + port + '/drones.html'); await pd.waitForFunction(() => window.dronePage, null, { timeout: 15000 });
  const keep = async (name, buf) => { await pd.setInputFiles('#file', { name, mimeType: 'model/gltf-binary', buffer: buf }); await pd.waitForFunction(() => ['ready', 'problem'].includes(window.dronePage.mode), null, { timeout: 20000 }).catch(() => {});
    await pd.click('#save').catch(() => {}); await pd.waitForFunction(() => window.dronePage.mode === 'saved', null, { timeout: 60000 }).catch(() => {}); return pd.evaluate(() => ({ ...window.dronePage, msg: document.getElementById('msg').textContent })); };
  const big = await keep('big-test.glb', grid(550, 0.6));
  ok(big.mode === 'saved' && big.flyTris <= 500000 && /simplified/.test(big.msg), 'My drones: a 605,000-triangle drone is simplified when kept, to ' + big.flyTris + ' triangles to fly smoothly');
  const small = await keep('test-flyer.glb', grid(4, 0.4)); /* (kept last: the one to fly) */
  ok(small.mode === 'saved' && small.flyTris === 32 && /Fly drone/.test(small.msg), 'My drones: keeping a drone makes it the one to fly and says how (' + small.msg.slice(-70) + ')');
  await pd.close();

  const pj = await ctx.newPage(); pj.on('pageerror', (e) => errs.push('fly drone: ' + e.message));
  await pj.route(/basemap\.nationalmap\.gov\/|elevation\.nationalmap\.gov\/arcgis|macrostrat\.org|overpass-api\.de\//, (rt) => rt.abort()); await nws(pj, 'down');
  await pj.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); localStorage.setItem('geoDroneWind', 'calm'); } catch (e) {} });
  await pj.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1&photos=0&autodetail=0');
  await pj.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const until = (f, ms) => pj.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
  const dr = async () => (await pj.evaluate(() => window.geoVR.last())).drone || {};
  await pj.evaluate(() => window.geoVR.look(0, -10)); await pj.evaluate(() => window.geoVR.send({ cmd: 'drone', by: 'pad' }));
  await until(() => { const l = window.geoVR.last(); return l.drone && l.drone.on && l.mode === 'standing at full size'; }, 15000);
  let d = await dr(); ok(d.on && d.name === 'test flyer' && d.tris === 32 && d.landed && d.above === 0 && d.cam === 'chase' && Math.abs(d.span - 0.4) < 0.01,
    'Fly drone in the Tools ring puts your drone on the ground ahead of you, at its true size, seen from behind (' + JSON.stringify({ name: d.name, span: d.span, above: d.above, cam: d.cam }) + ')');
  await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await until(() => window.geoVR.last().drone.above > 14, 30000); /* (high enough for the hillside ahead, which rises about 7 m in 26: at 7.3 m, with a slow machine letting it fly on, it met the hill and the crash was rightly counted) */ await pj.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } }));
  await until(() => window.geoVR.last().drone.v < 0.05, 10000); await pj.waitForTimeout(1100); const a1 = (await dr()).above; /* (by what it does, not by the clock: a slow test machine draws few pictures a second) */ await pj.waitForTimeout(2000); d = await dr();
  ok(a1 > 14 && Math.abs(d.above - a1) < 0.5 && d.takeoffs === 1, 'the left stick lifts it off, and let go it holds its height (' + a1 + ' m, then ' + d.above + ' m)');
  await pj.evaluate(() => window.geoVR.send({ stick2: [0, 1] })); await until(() => window.geoVR.last().drone.flown > 15, 15000); await pj.evaluate(() => window.geoVR.send({ stick2: [0, 0] })); d = await dr(); /* (until it has gone 15 m: a slow test machine draws fewer pictures a second) */
  ok(d.flown > 15 && d.top > 8, 'the right stick flies it forward (' + d.flown + ' m, top ' + d.top + ' m/s)');
  ok(d.windBy === 'calm' && d.wind === 0 && d.battery < 100 && d.battery > 95 && Math.abs(d.twr - 2.42) < 0.02 && d.typical === false && !d.crashed,
    'it flies on its own figures (thrust ' + d.twr + ' times its weight), in the calm test wind, and its battery runs down (' + d.battery + ' %)');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'droneCam', arg: 'fpv', by: 'pad' })); await until(() => window.geoVR.last().drone.cam === 'fpv', 3000); d = await dr();
  ok(d.cam === 'fpv' && d.views.fpv === 1, 'D-pad up shows its own camera');
  await pj.evaluate(() => window.geoVR.send({ cmd: 'table', by: 'pad' })); await until(() => !window.geoVR.last().drone.on); await pj.waitForTimeout(900);
  const s = await pj.evaluate(() => window.geoVR.last());
  ok(!s.drone.on && s.drone.stops === 1 && s.mode === 'standing at full size', 'B stops the flight and puts you back where you stood (' + s.mode + ')');
  // (0.11.13) the flight report: a line in the run report, and the flight kept with the drone (My drones shows it)
  const rep = await pj.evaluate(() => window.geoVR.report()), line = (/Fly drone:.*/.exec(rep) || [''])[0];
  ok(/Fly drone: 1 flight of test flyer \(its own figures, thrust 2\.42 times its weight\); \d+ m flown, top [\d.]+ m\/s .* 1 takeoff, 0 landings, 0 crashes; wind: test wind calm/.test(line), 'the report has the Fly drone line (' + line + ')');
  const pd2 = await ctx.newPage(); await pd2.goto('http://localhost:' + port + '/drones.html'); await pd2.waitForFunction(() => window.dronePage && window.dronePage.count === 2, null, { timeout: 15000 }).catch(() => {});
  const listed = await pd2.evaluate(() => document.getElementById('list').textContent); await pd2.close();
  ok(/Flown 1 time: \d+ m, \d+ (s|min) in the air, top \d+ km\/h, 0 crashes/.test(listed), 'My drones keeps the flight with the drone (' + ((/Flown[^.]*\./.exec(listed) || [''])[0]) + ')');
  ok(!errs.some((e) => /^(fly drone|drones\.html)/.test(e)), 'Fly drone: nothing threw' + (errs.filter((e) => /^(fly drone|drones\.html)/.test(e)).length ? ' (' + errs.filter((e) => /^(fly drone|drones\.html)/.test(e)).join('; ') + ')' : ''));
  await ctx.close();
};
