// The phone simulator: runs GEO-VR in a desktop browser with a fake iPhone app (ARKit head, LiDAR scan, heat, battery,
// scan files) and a fake Xbox controller on the keyboard. The keys are listed at the top of tests/sim/fake-phone.js.
// It shows only the page's side; nothing here is a test on a phone.
//   node scripts/sim.cjs                      a window you drive with the keyboard (close it to stop)
//   node scripts/sim.cjs --script=walk --heat=ramp --seconds=60     the made-up head walks about by itself, then a summary
//   node scripts/sim.cjs --headless --script=walk --seconds=15      the same with no window; exits 1 on a page error
//   --webgl  asks the page for WebGL (added by itself when the installed Chrome is missing)
// Uses the installed Chrome (the real graphics chip); if that is missing, Playwright's own Chromium. Where jsDelivr
// cannot be reached, set THREE_DIR (a three@0.178.0 package folder) and MESHOPT_DIR (a meshoptimizer@1.3.0 one).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a == null ? d : a.includes('=') ? a.split('=')[1] : true; };
const headless = !!arg('headless', false), script = arg('script', 'none'), heat = arg('heat', 'nominal'), seconds = +arg('seconds', 60), forceWebgl = !!arg('webgl', false);
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.tif': 'image/tiff', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
server.listen(0, async () => {
  const port = server.address().port; let browser, webgl = forceWebgl;
  try { browser = await chromium.launch({ channel: 'chrome', headless }); } catch (e) { console.log('The installed Chrome could not start (' + String(e.message).split('\n')[0] + '); using Playwright\'s own Chromium with WebGL.'); webgl = true; browser = await chromium.launch({ headless }); }
  const ctx = await browser.newContext({ viewport: headless ? { width: 844, height: 390 } : null, userAgent: undefined });
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  const errs = []; const p = await ctx.newPage(); p.on('pageerror', (e) => { errs.push(e.message); console.log('page error: ' + e.message); });
  await p.addInitScript((o) => { window.__simOpts = o; }, { script, heat });
  await p.addInitScript({ path: path.join(root, 'tests', 'sim', 'fake-phone.js') });
  await p.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1' + (webgl ? '&webgl=1' : ''));
  console.log('The simulator is running (' + (headless ? 'no window' : 'a window; click it, then use the keys in tests/sim/fake-phone.js') + ', ' + (webgl ? 'WebGL' : 'the installed Chrome') + ').');
  let closed = false; p.on('close', () => { closed = true; });
  const timed = script === 'walk' || headless;
  if (timed) {
    await p.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 }).catch(() => console.log('No picture was drawn in 60 s.'));
    await p.waitForTimeout(seconds * 1000);
    const r = await p.evaluate(() => { const l = window.geoVR && window.geoVR.last() || {}, s = window.__sim || {};
      return { pictures: l.pictures, mode: l.mode, ar: !!l.ar, scan: l.scan && { points: l.scan.points, tris: l.scan.tris, pieces: l.scan.pieces }, heatPage: l.heat && l.heat.now, heatSeconds: l.heat && l.heat.s, poses: s.poses, pieces: s.pieces, scans: s.scans, heatFake: s.heat, camera: s.gum, pad: s.pad && s.pad.presses, arPoses: window.geoVR && window.geoVR.ar.poses }; });
    console.log('--- Summary (' + seconds + ' s, script ' + script + ', heat ' + heat + ') ---');
    console.log('Pictures drawn in the last second: ' + r.pictures + '; the page is ' + r.mode);
    console.log('ARKit poses taken by the page: ' + r.arPoses + ' (sent by the fake: ' + r.poses + '); times the web camera was asked for: ' + r.camera);
    console.log('Scan: ' + r.scans + ' started, ' + r.pieces + ' pieces sent, ' + (r.scan ? r.scan.pieces + ' pieces drawn, ' + r.scan.points + ' points, ' + r.scan.tris + ' triangles' : 'none drawn'));
    console.log('Heat: the fake says ' + r.heatFake + '; the picture thread is at level ' + r.heatPage + ' (seconds at nominal, fair, serious, critical: ' + JSON.stringify(r.heatSeconds) + ')');
    console.log('Pad presses: ' + JSON.stringify(r.pad));
    console.log('Page errors: ' + errs.length + (errs.length ? ' (' + errs.slice(0, 3).join(' | ') + ')' : ''));
    await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);
  } else { await new Promise((res) => { p.on('close', res); browser.on('disconnected', res); }); await browser.close().catch(() => {}); server.close(); process.exit(errs.length ? 1 : 0); }
});
