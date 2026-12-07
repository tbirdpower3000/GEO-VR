// How hard GEO-VR works the graphics chip and the processor, measured in a desktop browser with a made-up head and hand.
// It is not a phone measurement: it shows what changes between versions on the same computer, nothing more.
//   node scripts/perf-bench.cjs                 Playwright's Chromium, WebGL 2 (a software stand-in: chip time not real)
//   node scripts/perf-bench.cjs --chrome        the installed Chrome with WebGPU (on a computer with a graphics card)
//   node scripts/perf-bench.cjs --seconds 15 --label before --out bench.json
//   node scripts/perf-bench.cjs --look plain --query '&eyes=0.7'   (a look, and eyes held at 70% across)
//   node scripts/perf-bench.cjs --query '&handpace=full&eyes=full'   (0.10.1's savings switched off, to compare)
// Each part runs for the given seconds (default 10): on the table with a hand in view, on the table with no hand, and
// standing at full size with no hand. Printed for each: pictures a second, late share, the view thread's time a picture,
// draws and triangles a picture, the chip's time a picture (WebGPU only, where the browser offers timestamp queries),
// the hand finder's looks a second and time a look, and the page thread's busy share.
// Where jsDelivr cannot be reached, set THREE_DIR as for the quick check.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CHROME = process.argv.includes('--chrome'), QUERY = arg('query', ''), LOOK = arg('look', ''), SECS = +arg('seconds', 10), LABEL = arg('label', ''), OUT = arg('out', '');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : null);

server.listen(0, async () => {
  const port = server.address().port;
  const b = await chromium.launch(CHROME ? { channel: 'chrome', headless: false, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] } : {});
  const ctx = await b.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3 }); /* (an iPhone 15 Pro's screen, held sideways) */
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await ctx.route(/api\.weather\.gov|earthquake\.usgs\.gov|macrostrat|nationalmap/, (rt) => rt.abort('internetdisconnected')); /* (no outside services: the same work every run) */
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const cdp = await ctx.newCDPSession(p); await cdp.send('Performance.enable');
  const busy = async () => { const m = (await cdp.send('Performance.getMetrics')).metrics; const g = (n) => (m.find((x) => x.name === n) || {}).value || 0; return { task: g('TaskDuration'), t: g('Timestamp') }; };
  await p.goto('http://localhost:' + port + '/index.html?auto=1&fakehand=1&gputime=1' + (CHROME ? '' : '&webgl=1') + QUERY);
  await p.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 });
  if (LOOK) await p.evaluate((l) => window.geoVR.setLook(l), LOOK); /* (plain: no edge smoothing; clear: 4 samples a pixel) */
  await p.evaluate(() => window.geoVR.look(-10, -32)); await p.waitForTimeout(3000); /* (settle: programs made, first pictures out) */
  const parts = [];
  async function part(name) {
    const rows = []; const h0 = await p.evaluate(() => ({ looks: window.geoVR.handStats.looks, ms: window.geoVR.handStats.ms.length })); const c0 = await busy(); const w0 = Date.now();
    await p.evaluate(() => { window.__seen = []; window.__last = window.geoVR.last(); });
    for (let i = 0; i < SECS * 4; i++) { await p.waitForTimeout(250); const s = await p.evaluate(() => { const l = window.geoVR.last(); if (l === window.__last) return null; window.__last = l; return l; }); if (s) rows.push(s); }
    const wall = (Date.now() - w0) / 1000; const c1 = await busy(); const h1 = await p.evaluate(() => ({ looks: window.geoVR.handStats.looks, ms: window.geoVR.handStats.ms.slice() }));
    const secs = Math.max(1, rows.length), pics = rows.reduce((a, s) => a + s.pictures, 0), late = rows.reduce((a, s) => a + s.late, 0), chip = rows.map((s) => s.chip).filter(Boolean);
    const r = { part: name, mode: rows.length ? rows[rows.length - 1].mode : '?', seconds: rows.length, fps: +(pics / secs).toFixed(1), latePct: Math.round((100 * late) / Math.max(1, pics)),
      viewMs: +(med(rows.map((s) => s.drawMs)) || 0).toFixed(2), draws: med(chip.map((c) => c.draws)), tris: med(chip.map((c) => c.tris)),
      gpuMs: chip.some((c) => c.gpuMs != null) ? +med(chip.map((c) => c.gpuMs).filter((v) => v != null)).toFixed(3) : null,
      eye: rows.length && rows[rows.length - 1].lens ? rows[rows.length - 1].lens.ew + 'x' + rows[rows.length - 1].lens.eh : '-',
      handLooksPerS: +((h1.looks - h0.looks) / wall).toFixed(1), handMsPerLook: +(med(h1.ms.slice(h0.ms)) || 0).toFixed(2),
      pageBusyPct: +((100 * (c1.task - c0.task)) / Math.max(0.001, c1.t - c0.t)).toFixed(1) };
    parts.push(r); console.log(JSON.stringify(r)); }
  try {
    await part('table, hand in view');
    await p.evaluate(() => window.geoVR.hand({ fakeOff: true })); await p.waitForTimeout(2500); /* (the hand leaves; give the finder time to notice) */
    await part('table, no hand');
    await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().mode === 'standing at full size', null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(2500);
    await part('standing, no hand');
  } catch (e) { console.log('stopped: ' + e.message); }
  const backend = await p.evaluate(() => window.geoVR.last().backend);
  console.log('\n' + (LABEL ? LABEL + ': ' : '') + (LOOK ? 'look ' + LOOK + ', ' : '') + (QUERY ? QUERY + ', ' : '') + 'drawn with ' + backend + (CHROME ? ' (installed Chrome)' : ' (Playwright Chromium)') + ', ' + SECS + ' s a part');
  console.log('part                 | pictures/s | late | view ms | draws | triangles | chip ms | eye       | hand looks/s | ms a look | page busy');
  for (const r of parts) console.log([r.part.padEnd(20), String(r.fps).padStart(10), (r.latePct + '%').padStart(4), String(r.viewMs).padStart(7), String(r.draws).padStart(5), String(r.tris).padStart(9), String(r.gpuMs == null ? '-' : r.gpuMs).padStart(7), r.eye.padEnd(9), String(r.handLooksPerS).padStart(12), String(r.handMsPerLook).padStart(9), (r.pageBusyPct + '%').padStart(9)].join(' | '));
  if (errs.length) console.log('page errors: ' + errs.join('; '));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify({ label: LABEL, backend, chrome: CHROME, seconds: SECS, parts }, null, 1));
  await b.close(); server.close();
});
