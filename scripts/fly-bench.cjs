// How smooth jet flight is at speed (0.10.11), measured in a desktop browser with a made-up head: Jet flight from the
// table at Mount St. Helens with aerial photos on, full throttle to the top speed (400 m/s), then about 40 s flat out
// with banked turns left and right, a dive and a climb, the map's edge turning the nose home. Printed: pictures a second,
// how many came over 25 ms and over 17 ms (a 60 Hz screen's own time), the worst gaps and what the view had just
// started, and the flight's own figures. It is not a phone measurement: it compares versions on the same computer.
//   node scripts/fly-bench.cjs                  Playwright's Chromium, WebGL 2 (a software stand-in), made-up tiles
//   node scripts/fly-bench.cjs --chrome         the installed Chrome with WebGPU and the real map services
//   node scripts/fly-bench.cjs --chrome --fixtures   the installed Chrome, made-up tiles (no network)
//   node scripts/fly-bench.cjs --secs 60 --out shots --label after
// Where jsDelivr cannot be reached, set THREE_DIR (and MESHOPT_DIR) as for the quick check.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), fx = path.join(root, 'tests', 'fixtures');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CHROME = process.argv.includes('--chrome'), FIX = !CHROME || process.argv.includes('--fixtures'), SECS = +arg('secs', 40), OUT = arg('out', ''), LABEL = arg('label', 'run');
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
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true })); localStorage.setItem('geoControlWith', 'pad'); } catch (e) {} });
  await p.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&mono=1' + (CHROME ? '' : '&webgl=1'));
  await p.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 });
  const send = (m) => p.evaluate((x) => window.geoVR.send(x), m), shot = async (n) => { if (!OUT) return; fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: path.join(OUT, LABEL + '-' + n + '.png') }); };
  await p.evaluate(() => window.geoVR.look(0, -6)); await send({ cmd: 'jet', by: 'pad' });
  await p.waitForFunction(() => window.geoVR.last().flight && window.geoVR.last().flight.on, null, { timeout: 20000 }); await wait(2000);
  await send({ frameLog: 1 }); await wait(300); /* (emptied: only the flight counts) */
  await send({ thr: [0, 1] }); await wait(6000); await send({ thr: [0, 0] }); await shot('1-top-speed');
  // flat out: banks and turns left and right, a dive and a climb, a look round
  const t0 = Date.now(); let k = 0;
  while (Date.now() - t0 < SECS * 1000) { const s = ((Date.now() - t0) / 1000) % 12;
    const x = s < 3 ? 0.8 : s < 6 ? 0 : s < 9 ? -0.8 : 0, y = s >= 3 && s < 4.5 ? -0.8 : s >= 9 && s < 10.5 ? 0.6 : 0;
    await send({ walk: { x, y } }); if (k++ === 8) await shot('2-banked'); await p.evaluate((yaw) => window.geoVR.look(yaw, -6), Math.sin((Date.now() - t0) / 3000) * 25); await wait(250); }
  await send({ walk: { x: 0, y: 0 } }); await shot('3-end');
  const s = await p.evaluate(() => window.geoVR.last());
  await p.evaluate(() => { window.__frameLog = null; window.geoVR.send({ frameLog: 1 }); }); await p.waitForFunction(() => window.__frameLog, null, { timeout: 5000 });
  const log = await p.evaluate(() => window.__frameLog), secs = (log[log.length - 1][0] - log[0][0]) / 1000, gaps = log.map((f) => f[1]).sort((a, c) => c - a);
  console.log('GEO-VR ' + (await p.evaluate(() => window.geoVR.version)) + ' ' + (s.backend || '') + ' ' + LABEL + (FIX ? ' (made-up tiles)' : ' (live map services)') + ': ' + log.length + ' pictures in ' + secs.toFixed(1) + ' s = ' + (log.length / secs).toFixed(1) + ' a second');
  console.log('over 17 ms: ' + log.filter((f) => f[1] > 17.5).length + ' (' + (100 * log.filter((f) => f[1] > 17.5).length / log.length).toFixed(1) + '%); over 25 ms: ' + log.filter((f) => f[1] > 25).length + ' (' + (100 * log.filter((f) => f[1] > 25).length / log.length).toFixed(1) + '%); worst gaps (ms): ' + gaps.slice(0, 5).join(', ') + '; median ' + gaps[gaps.length >> 1]);
  console.log('flight: ' + JSON.stringify(s.flight) + '; ground ' + JSON.stringify(s.lod && { tris: s.lod.tris }) + '; photos ' + JSON.stringify(s.imagery && s.imagery.tiles) + '; detail ' + JSON.stringify(s.detail && { built: s.detail.built, autoBuilt: s.detail.autoBuilt }));
  for (const f of log.filter((f) => f[1] > 25).slice(0, 25)) console.log('  at ' + ((f[0] - log[0][0]) / 1000).toFixed(2) + ' s  gap ' + f[1] + ' ms  own ' + f[2] + ' ms  (' + f[3] + (f[4] ? '; most: ' + f[4] : '') + ')');
  if (errs.length) console.log('page errors: ' + errs.join(' | '));
  await b.close(); server.close();
});
