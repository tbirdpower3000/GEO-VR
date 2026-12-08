// How smoothly new ground comes in, measured in a desktop browser with a made-up head: standing at Mount St. Helens with
// aerial photos on, one detail patch is built at your feet from made-up tiles, and the made-up USGS lidar map answers
// late (after --lidar-ms, default 3000), so the patch is first built from the standard tiles and then sharpened.
// Printed: every picture over 25 ms in the 8 s round it (its gap, the view's own time, what the view had just started),
// the worst gap, and how many photo tiles were asked for, came and failed. Pictures are saved round each change.
// It is not a phone measurement: it compares versions on the same computer.
//   node scripts/load-bench.cjs                      Playwright's Chromium, WebGL 2 (a software stand-in)
//   node scripts/load-bench.cjs --chrome             the installed Chrome with WebGPU
//   node scripts/load-bench.cjs --fail 0.3           about 3 in 10 photo tiles answer 503 at first (then come on a retry)
//   node scripts/load-bench.cjs --none 0.2           about 2 in 10 photo tiles answer 404 always (not asked for again)
//   node scripts/load-bench.cjs --two                a second patch built elsewhere after the first is sharpened
//   node scripts/load-bench.cjs --out shots --label before
// Where jsDelivr cannot be reached, set THREE_DIR as for the quick check.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), fx = path.join(root, 'tests', 'fixtures');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CHROME = process.argv.includes('--chrome'), LIDAR_MS = +arg('lidar-ms', 3000), FAIL = +arg('fail', 0), NONE = +arg('none', 0), OUT = arg('out', ''), LABEL = arg('label', 'run');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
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
  const asked = new Map(); let photo = { asked: 0, failed: 0 }, lidar = 0;
  await ctx.route(/api\.weather\.gov|earthquake\.usgs\.gov|macrostrat|overpass|mail\.ru/, (rt) => rt.abort('internetdisconnected'));
  await ctx.route(/elevation-tiles-prod\/terrarium\//, (rt) => rt.fulfill({ path: path.join(fx, 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
  await ctx.route(/basemap\.nationalmap\.gov\//, (rt) => { const u = rt.request().url(), n = (asked.get(u) || 0) + 1; asked.set(u, n); photo.asked++;
    let h = 0; for (const c of u) h = (h * 31 + c.charCodeAt(0)) >>> 0; /* (the same tiles fail on every run) */
    if (n === 1 && (h % 1000) / 1000 < FAIL) { photo.failed++; return rt.fulfill({ status: 503, headers: cors, body: '' }); } /* (a server trouble: worth another try) */
    if ((h % 997) / 997 < NONE) { photo.failed++; return rt.fulfill({ status: 404, headers: cors, body: '' }); } /* (a tile the service does not have) */
    rt.fulfill({ path: path.join(fx, 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }); });
  await ctx.route(/3DEPElevation\/ImageServer\/exportImage/, async (rt) => { lidar++; await wait(LIDAR_MS); rt.fulfill({ path: path.join(fx, '3dep-tile.tif'), contentType: 'image/tiff', headers: cors }).catch(() => {}); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true })); } catch (e) {} });
  await p.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&mono=1&autodetail=0' + (CHROME ? '' : '&webgl=1'));
  await p.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 });
  const shots = []; const shot = async (name) => { if (!OUT) return; fs.mkdirSync(OUT, { recursive: true }); const f = path.join(OUT, LABEL + '-' + name + '.png'); await p.screenshot({ path: f }); shots.push(f); };
  const last = () => p.evaluate(() => window.geoVR.last());
  await p.evaluate(() => window.geoVR.look(0, -22)); await p.evaluate(() => window.geoVR.send({ standAt: [-1800, 2600] }));
  await p.waitForFunction(() => window.geoVR.last().mode === 'standing at full size', null, { timeout: 15000 }); await wait(2500);
  await p.evaluate(() => { window.__frameLog = null; window.geoVR.send({ frameLog: 1 }); }); await wait(300); /* (emptied: only what follows counts) */
  const t0 = Date.now(); await shot('0-before');
  await p.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -30); }); await wait(600); await p.evaluate(() => window.geoVR.tap());
  await p.evaluate(() => window.geoVR.look(0, -22));
  await p.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 20000, polling: 20 });
  const tBuilt = Date.now() - t0; await shot('1-built-0ms'); await wait(250); await shot('2-built-250ms'); await wait(600); await shot('3-built-850ms');
  await p.waitForFunction(() => (window.geoVR.last().detail.src || {})['3DEP'] >= 1, null, { timeout: LIDAR_MS + 20000, polling: 20 }).catch(() => {});
  const tSharp = Date.now() - t0; await shot('4-sharp-0ms'); await wait(250); await shot('5-sharp-250ms'); await wait(900); await shot('6-sharp-1150ms');
  if (process.argv.includes('--two')) { await p.evaluate(() => window.geoVR.look(60, -25)); await wait(500); await p.evaluate(() => window.geoVR.tap()); await wait(5000); await p.evaluate(() => window.geoVR.look(0, -22)); }
  await wait(Math.max(0, 9000 - (Date.now() - t0)));
  const s = await last();
  await p.evaluate(() => { window.__frameLog = null; window.geoVR.send({ frameLog: 1 }); }); await p.waitForFunction(() => window.__frameLog, null, { timeout: 5000 });
  const log = await p.evaluate(() => window.__frameLog);
  const bad = log.filter((f) => f[1] > 25 || f[2] > 12), gaps = log.map((f) => f[1]).sort((a, c) => c - a);
  console.log('GEO-VR ' + (await p.evaluate(() => window.geoVR.version)) + ' ' + (s.backend || '') + ' ' + LABEL + ': ' + log.length + ' pictures in ' + ((log[log.length - 1][0] - log[0][0]) / 1000).toFixed(1) + ' s');
  console.log('patch shown ' + tBuilt + ' ms after the pinch, sharpened ' + tSharp + ' ms after; lidar asked ' + lidar + ' times; detail ' + JSON.stringify(s.detail && { built: s.detail.built, src: s.detail.src, err: s.detail.err }));
  console.log('photo tiles: asked ' + photo.asked + ' (' + asked.size + ' different), refused at first ' + photo.failed + '; the view counted ' + JSON.stringify(s.imagery && s.imagery.tiles));
  console.log('worst gaps (ms): ' + gaps.slice(0, 5).join(', ') + '; pictures over 25 ms: ' + log.filter((f) => f[1] > 25).length + '; median gap ' + gaps[gaps.length >> 1]);
  for (const f of bad.slice(0, 40)) console.log('  at ' + ((f[0] - log[0][0]) / 1000).toFixed(2) + ' s  gap ' + f[1] + ' ms  own ' + f[2] + ' ms  (' + f[3] + (f[4] ? '; most: ' + f[4] : '') + ')');
  if (errs.length) console.log('page errors: ' + errs.join(' | '));
  if (shots.length) console.log('pictures: ' + shots.join(', '));
  await b.close(); server.close();
});
