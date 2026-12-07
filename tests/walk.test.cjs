// Simulated wearer walks, run headless: the demo's virtual person walks its route with the satellite error
// and the alignment snap set by each run, and the numbers are printed.
// Each run is error:snap[:height], height being gps, baro or both (the default).
// Needs Playwright (npm i playwright). Run from the repository folder:  node tests/walk.test.cjs [error:snap ...]
// for example  node tests/walk.test.cjs 5:off 5:on 30:off 30:on
// THREE_DIR=path/to/three/package serves three.js from disk when jsDelivr cannot be reached.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'demo'), THREE_DIR = process.env.THREE_DIR;
const runs = (process.argv.slice(2).length ? process.argv.slice(2) : ['5:off', '5:on']).map((x) => { const [g, s, h] = x.split(':'); return { g: +g, snap: s === 'on', h: h || 'both' }; });
const types = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.js': 'text/javascript' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
server.listen(0, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on('pageerror', (e) => console.log('page error:', e.message));
  if (THREE_DIR) await p.route('https://cdn.jsdelivr.net/npm/three@0.178.0/**', (r) => r.fulfill({ path: path.join(THREE_DIR, new URL(r.request().url()).pathname.replace('/npm/three@0.178.0/', '')), contentType: 'text/javascript' }));
  // the software WebGPU in headless Chromium loses its device, so the walks draw with WebGL 2
  await p.goto(`http://localhost:${server.address().port}/?nosw=1#webgl`); await p.waitForTimeout(6000);
  await p.evaluate(() => { const s = document.getElementById('spd'); s.value = 15; s.dispatchEvent(new Event('input')); });
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  for (const r of runs) {
    await p.evaluate((r) => { const s = document.getElementById('gps'); s.value = r.g; s.dispatchEvent(new Event('input')); window.__geo.snap(r.snap); window.__geo.height(r.h); }, r);
    await p.click('#wreset'); await p.waitForTimeout(500); await p.click('#walk');
    const seen = [];
    for (let i = 0; i < 200; i++) { await p.waitForTimeout(1000); const w = await p.evaluate(() => { const W = window.__geo.Wr; return { on: W.on, sat: Math.hypot(W.gx, W.gz), after: W.err2, compass: W.drift, head: Math.abs(W.head2), v1: W.v1, v2: W.v2, real: W.hit, fake: W.miss }; }); if (i > 5) seen.push(w); if (!w.on && i > 3) break; }
    const last = seen.at(-1);
    console.log(`satellite error ${r.g} m, height from ${r.h}, snap ${r.snap ? 'on' : 'off'}: height error ${med(seen.map((e) => e.v1)).toFixed(1)} m${r.snap ? ' -> ' + med(seen.map((e) => e.v2)).toFixed(1) + ' m after snap' : ''}; position error ${med(seen.map((e) => e.sat)).toFixed(1)} m` +
      (r.snap ? ` -> ${med(seen.map((e) => e.after)).toFixed(1)} m after snap, heading error ${med(seen.map((e) => e.compass)).toFixed(1)} -> ${med(seen.map((e) => e.head)).toFixed(1)} deg` : `, heading error ${med(seen.map((e) => e.compass)).toFixed(1)} deg`) +
      `; changed cells: ${last.real} real, ${last.fake} false (medians over the walk)`);
  }
  await b.close(); server.close();
});
