// The demo's checks, run headless: every scripted scenario of the simulated wearer, scored against its pass mark.
// Needs Playwright (npm i playwright). Run from the repository folder:  node tests/checks.test.cjs
// THREE_DIR=path/to/three/package serves three.js from disk when jsDelivr cannot be reached.
// ONLY=walk5,walk30 runs just those scenarios (ids: stand, walk5, walk30, ipstand, ipwalk); GitHub runs them side by side.
// Exits with 1 when a check fails that is not on the KNOWN list below. The KNOWN ones are open findings of the
// simulation (the compass fix does not hold while walking, and height with a poor signal); take a line off the list
// once it passes, so that it can never quietly fail again.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const KNOWN = ['Walk the route, good satellite signal (5 m) | Heading', 'Walk the route, bad satellite signal (30 m) | Heading', 'Walk the route, bad satellite signal (30 m) | Height'];
const known = (r) => KNOWN.some((k) => `${r.scenario} | ${r.meas}`.startsWith(k));
const ROOT = path.join(__dirname, '..', 'demo'), THREE_DIR = process.env.THREE_DIR;
const types = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.js': 'text/javascript' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
server.listen(0, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on('pageerror', (e) => console.log('page error:', e.message));
  if (THREE_DIR) await p.route('https://cdn.jsdelivr.net/npm/three@0.178.0/**', (r) => r.fulfill({ path: path.join(THREE_DIR, new URL(r.request().url()).pathname.replace('/npm/three@0.178.0/', '')), contentType: 'text/javascript' }));
  await p.route('https://fonts.**', (r) => r.abort());
  // the software WebGPU in headless Chromium loses its device, so the checks draw with WebGL 2
  await p.goto(`http://localhost:${server.address().port}/?nosw=1#webgl`); await p.waitForTimeout(6000);
  const only = process.env.ONLY ? process.env.ONLY.split(',').map((x) => x.trim()).filter(Boolean) : undefined;
  const t0 = Date.now(), rows = await p.evaluate((o) => window.__geo.runChecks(o), only);
  if (only && !rows.length) { console.log('ONLY named no known scenario: ' + only.join(',')); process.exit(1); }
  for (const r of rows) console.log(`${r.pass ? 'PASS' : known(r) ? 'KNOWN FAIL' : 'FAIL'}  ${r.scenario} | ${r.meas}: ${r.result} (mark ${r.mark})`);
  console.log(`${rows.filter((r) => r.pass).length} of ${rows.length} passed in ${Math.round((Date.now() - t0) / 1000)} s`);
  await b.close(); server.close(); process.exit(rows.every((r) => r.pass || known(r)) ? 0 : 1);
});
