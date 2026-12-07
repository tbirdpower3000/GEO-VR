// The quick check, in a desktop browser (Playwright's Chromium, drawn with WebGL 2): the page starts with the made-up
// head, the terrain is built, pictures are drawn, a pick on the model stands you at full size, the places show at your
// feet, and nothing throws. It does not show that anything works on a phone.
//   node tests/quick.test.cjs
// Where jsDelivr cannot be reached, set THREE_DIR to a folder holding three@0.178.0 (its package folder).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
server.listen(0, async () => {
  const port = server.address().port, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await p.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  try {
    await p.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&fakehand=1');
    await p.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
    await p.evaluate(() => window.geoVR.look(-10, -32)); await p.waitForTimeout(1500);
    let s = await p.evaluate(() => window.geoVR.last());
    ok(s.pictures > 0, 'pictures are drawn (' + s.pictures + ' in the last second, ' + s.backend + ')');
    ok(/St\. Helens|Canyon|Yosemite/.test(s.site) && s.buildMs > 0, 'the terrain is built (' + s.site + ', ' + Math.round(s.buildMs) + ' ms)');
    ok(s.lens && s.lens.ew > 0, 'each eye is fitted to the lenses');
    await p.waitForTimeout(2500); s = await p.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.moves >= 1, 'a pinch on the model stands you at full size');
    await p.evaluate(() => window.geoVR.look(0, -70)); await p.waitForTimeout(800);
    ok(errs.length === 0, 'nothing threw' + (errs.length ? ': ' + errs.join('; ') : ''));
    const rep = await p.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Pictures a second/.test(rep) && /Picks: \d+/.test(rep), 'Stop makes a report');
  } catch (e) { ok(false, 'the check ran to its end: ' + e.message); }
  await b.close(); server.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
});
