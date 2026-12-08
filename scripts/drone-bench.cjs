// (0.11.12) How smooth Fly drone is with a detailed drone (the spec's example 6: a 200,000-triangle drone at 60 pictures a
// second on the PC), measured in a desktop browser with a made-up head: a made-up drone of --tris triangles is kept in My
// drones, then flown at Mount St. Helens with aerial photos on: lift off, then about 40 s of forward flight with turns,
// climbs and sinks, switching between behind it and its own camera. Printed: pictures a second, how many came over 25 ms
// and over 17 ms (a 60 Hz screen's own time), the worst gaps, and the flight's own figures. It is not a phone
// measurement: it compares versions on the same computer.
//   node scripts/drone-bench.cjs                  Playwright's Chromium, WebGL 2 (a software stand-in), made-up tiles
//   node scripts/drone-bench.cjs --chrome         the installed Chrome with WebGPU (the RTX 3060 on the PC), live maps
//   node scripts/drone-bench.cjs --chrome --fixtures   the installed Chrome, made-up tiles (no network)
//   node scripts/drone-bench.cjs --tris 200000 --secs 60 --out shots --label after
// Where jsDelivr cannot be reached, set THREE_DIR (and MESHOPT_DIR) as for the quick check.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), fx = path.join(root, 'tests', 'fixtures');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CHROME = process.argv.includes('--chrome'), FIX = !CHROME || process.argv.includes('--fixtures'), SECS = +arg('secs', 40), TRIS = +arg('tris', 200000), OUT = arg('out', ''), LABEL = arg('label', 'run');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
const cors = { 'Access-Control-Allow-Origin': '*' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

server.listen(0, async () => {
  const port = server.address().port;
  const b = await chromium.launch(CHROME ? { channel: 'chrome', headless: false, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] } : {});
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  if (FIX) {
    await ctx.route(/api\.weather\.gov|earthquake\.usgs\.gov|macrostrat|overpass|mail\.ru/, (rt) => rt.abort('internetdisconnected'));
    await ctx.route(/elevation-tiles-prod\/terrarium\//, (rt) => rt.fulfill({ path: path.join(fx, 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
    await ctx.route(/basemap\.nationalmap\.gov\//, (rt) => rt.fulfill({ path: path.join(fx, 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }));
    await ctx.route(/3DEPElevation\/ImageServer\/exportImage/, (rt) => rt.fulfill({ path: path.join(fx, '3dep-tile.tif'), contentType: 'image/tiff', headers: cors }));
  }
  // a made-up drone as an indexed .glb: a flat grid of n by n squares (two triangles each), 40 cm across, a bump in the middle
  function grid(n, w) { const pos = new Float32Array((n + 1) * (n + 1) * 3), idx = new Uint32Array(n * n * 6); let k = 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * w, z = (j / n - 0.5) * w; pos.set([x, 0.03 * Math.max(0, 1 - Math.hypot(x, z) / (w / 4)) + 0.004 * Math.sin(i) * Math.cos(j), z], k); k += 3; }
    k = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.set([a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2], k); k += 6; }
    const lo = [-w / 2, -0.004, -w / 2], hi = [w / 2, 0.034, w / 2], pb = pos.byteLength, bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idx.buffer)]);
    const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.5, 0.3, 1] } }],
      accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5125, count: idx.length, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pb }, { buffer: 0, byteOffset: pb, byteLength: idx.byteLength }], buffers: [{ byteLength: bin.length }] }));
    const jl = (json.length + 3) & ~3, out = Buffer.alloc(28 + jl + bin.length, 0x20); out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
    out.writeUInt32LE(jl, 12); out.writeUInt32LE(0x4e4f534a, 16); json.copy(out, 20); out.writeUInt32LE(bin.length, 20 + jl); out.writeUInt32LE(0x004e4942, 24 + jl); bin.copy(out, 28 + jl); return out; }
  const pd = await ctx.newPage(); await pd.goto('http://localhost:' + port + '/drones.html'); await pd.waitForFunction(() => window.dronePage, null, { timeout: 30000 });
  await pd.setInputFiles('#file', { name: 'bench-drone.glb', mimeType: 'model/gltf-binary', buffer: grid(Math.round(Math.sqrt(TRIS / 2)), 0.4) });
  await pd.waitForFunction(() => window.dronePage.mode === 'ready', null, { timeout: 60000 }); await pd.click('#save'); await pd.waitForFunction(() => window.dronePage.mode === 'saved', null, { timeout: 120000 });
  const kept = await pd.evaluate(() => window.dronePage.flyTris); await pd.close();
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true })); localStorage.setItem('geoControlWith', 'pad'); localStorage.setItem('geoDroneWind', 'breeze'); } catch (e) {} });
  await p.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&mono=1' + (CHROME ? '' : '&webgl=1'));
  await p.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 });
  const send = (m) => p.evaluate((x) => window.geoVR.send(x), m), shot = async (n) => { if (!OUT) return; fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: path.join(OUT, LABEL + '-' + n + '.png') }); };
  await p.evaluate(() => window.geoVR.look(0, -6)); await send({ cmd: 'drone', by: 'pad' });
  await p.waitForFunction(() => window.geoVR.last().drone && window.geoVR.last().drone.on, null, { timeout: 30000 }); await wait(1500);
  await send({ walk: { x: 0, y: 1 } }); await wait(3000); await send({ walk: { x: 0, y: 0 } }); await shot('1-up');
  await send({ frameLog: 1 }); await wait(300); /* (emptied: only the flight counts) */
  // forward with turns, climbs and sinks; its own camera for a while in the middle
  const t0 = Date.now(); let k = 0, fpv = false;
  while (Date.now() - t0 < SECS * 1000) { const s = ((Date.now() - t0) / 1000) % 12;
    const lx = s < 3 ? 0.5 : s >= 6 && s < 9 ? -0.5 : 0, ly = s >= 3 && s < 4.5 ? 0.6 : s >= 9 && s < 10 ? -0.4 : 0;
    await send({ walk: { x: lx, y: ly } }); await send({ stick2: [0, 0.8] });
    const want = (Date.now() - t0) / 1000 > SECS / 3 && (Date.now() - t0) / 1000 < SECS * 2 / 3; if (want !== fpv) { fpv = want; await send({ cmd: 'droneCam', arg: 'fpv', by: 'pad' }); await shot(fpv ? '3-its-camera' : '4-behind'); }
    if (k++ === 8) await shot('2-flying'); await wait(250); }
  await send({ walk: { x: 0, y: 0 } }); await send({ stick2: [0, 0] });
  const s = await p.evaluate(() => window.geoVR.last());
  await p.evaluate(() => { window.__frameLog = null; window.geoVR.send({ frameLog: 1 }); }); await p.waitForFunction(() => window.__frameLog, null, { timeout: 5000 });
  const log = await p.evaluate(() => window.__frameLog), secs = (log[log.length - 1][0] - log[0][0]) / 1000, gaps = log.map((f) => f[1]).sort((a, c) => c - a);
  console.log('GEO-VR ' + (await p.evaluate(() => window.geoVR.version)) + ' ' + (s.backend || '') + ' ' + LABEL + (FIX ? ' (made-up tiles)' : ' (live map services)') + ', a ' + kept.toLocaleString('en-US') + '-triangle drone: ' + log.length + ' pictures in ' + secs.toFixed(1) + ' s = ' + (log.length / secs).toFixed(1) + ' a second');
  console.log('over 17 ms: ' + log.filter((f) => f[1] > 17.5).length + ' (' + (100 * log.filter((f) => f[1] > 17.5).length / log.length).toFixed(1) + '%); over 25 ms: ' + log.filter((f) => f[1] > 25).length + ' (' + (100 * log.filter((f) => f[1] > 25).length / log.length).toFixed(1) + '%); worst gaps ' + gaps.slice(0, 5).join(', ') + ' ms');
  console.log('drone: ' + JSON.stringify(s.drone));
  for (const f of log.filter((f) => f[1] > 25).slice(0, 25)) console.log('  at ' + ((f[0] - log[0][0]) / 1000).toFixed(2) + ' s  gap ' + f[1] + ' ms  own ' + f[2] + ' ms  (' + f[3] + (f[4] ? '; most: ' + f[4] : '') + ')');
  if (errs.length) console.log('page errors: ' + errs.join(' | '));
  await b.close(); server.close();
});
