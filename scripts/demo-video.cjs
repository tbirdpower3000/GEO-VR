// A short demo film of GEO-VR for showing people on a screen: one picture (?mono=1), a made-up head turned slowly,
// in a desktop browser. It shows what the viewer shows, not how it feels in one, and it is not a phone test.
//   node scripts/demo-video.cjs [out.webm]
// Where jsDelivr cannot be reached, set THREE_DIR to a local copy of three@0.178.0.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || 'geo-vr-demo.webm');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
server.listen(0, async () => {
  const port = server.address().port, dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'geovr-'));
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir, size: { width: 1280, height: 720 } } }), p = await ctx.newPage();
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await p.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {} });
  await p.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&mono=1');
  await p.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
  await p.addStyleTag({ content: '#bar { display: none !important; }' });
  let at = [0, -30];
  const glide = async (y, pi, ms) => { const [y0, p0] = at, n = Math.max(1, Math.round(ms / 33)); for (let i = 1; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t); await p.evaluate(([a, c]) => window.geoVR.look(a, c), [y0 + (y - y0) * e, p0 + (pi - p0) * e]); await p.waitForTimeout(33); } at = [y, pi]; };
  const hold = (ms) => p.waitForTimeout(ms), tap = () => p.evaluate(() => window.geoVR.tap());
  // the model on the table, looked over; then a pinch on a valley, and a look round at full size
  await glide(0, -30, 400); await hold(1500); await glide(-25, -38, 2500); await glide(20, -34, 3000); await glide(4, -40, 2000); await hold(600);
  await tap(); await hold(1200); await glide(4, -3, 1500); await glide(-80, 2, 4000); await glide(60, 0, 5000); await glide(0, -4, 2500);
  // the places at your feet; Grand Canyon on the table
  await glide(0, -70, 1800); await hold(1500); await p.evaluate(() => window.geoVR.send({ site: 'grand-canyon' })); await hold(800); await glide(0, -30, 1500); await glide(-25, -36, 2500); await glide(18, -32, 2800); await hold(1000);
  const v = p.video(); await ctx.close(); await b.close(); server.close();
  fs.copyFileSync(await v.path(), out); console.log('Saved ' + out);
});
