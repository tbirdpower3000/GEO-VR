// The phone simulator: runs GEO-VR in a desktop browser with a fake iPhone app (ARKit head, LiDAR scan, heat, battery,
// scan files) and a fake Xbox controller on the keyboard. The keys are listed at the top of tests/sim/fake-phone.js.
// It shows only the page's side; nothing here is a test on a phone.
//   node scripts/sim.cjs                      a window you drive with the keyboard (close it to stop)
//   node scripts/sim.cjs --script=walk --heat=ramp --seconds=60     the made-up head walks about by itself, then a summary
//   node scripts/sim.cjs --headless --script=walk --seconds=15      the same with no window; exits 1 on a page error
//   node scripts/sim.cjs --tour=stand-and-walk      the virtual wearer plays a tour (tests/tours/), then a table of its steps;
//                                                    add --headless for no window; pictures and rows go to test-output/tours/
//   node scripts/sim.cjs --pad=real                 a real Xbox controller plugged into this computer is the controller
//                                                    (press one of its buttons once the window is open); keys still move the head
//   node scripts/sim.cjs --record=my-walk           what you do in the window is written as a tour when you close it:
//                                                    test-output/tours/recorded/my-walk.tour (play it with --tour=<that file>)
//   --webgl  asks the page for WebGL (added by itself when the installed Chrome is missing)
// Uses the installed Chrome (the real graphics chip); if that is missing, Playwright's own Chromium. Where jsDelivr
// cannot be reached, set THREE_DIR (a three@0.178.0 package folder) and MESHOPT_DIR (a meshoptimizer@1.3.0 one).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a == null ? d : a.includes('=') ? a.split('=')[1] : true; };
const tourName = arg('tour', ''), T = tourName ? require(path.join(__dirname, '..', 'tests', 'sim', 'tour.cjs')) : null;
let tour = null; if (T) { try { tour = T.parse(T.tourFile(String(tourName)).text); } catch (e) { console.log(String(e.message).startsWith('tour line') ? e.message : 'No tour "' + tourName + '". Tours: ' + T.list().join(', ')); process.exit(1); } }
const padReal = arg('pad', 'fake') === 'real', recName = arg('record', '') === true ? 'recorded' : String(arg('record', '')).replace(/[^\w-]/g, '_');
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
  await p.addInitScript((o) => { window.__simOpts = o; }, { script, heat, pad: padReal ? 'real' : 'fake' });
  await p.addInitScript({ path: path.join(root, 'tests', 'sim', 'fake-phone.js') });
  await p.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1' + (webgl ? '&webgl=1' : ''));
  console.log('The simulator is running (' + (headless ? 'no window' : 'a window; click it, then use the keys in tests/sim/fake-phone.js') + ', ' + (webgl ? 'WebGL' : 'the installed Chrome') + ').');
  let closed = false; p.on('close', () => { closed = true; });
  if (padReal) setTimeout(() => p.evaluate(() => window.__sim.realPads()).then((ids) => console.log(ids.length ? 'Controller: ' + ids[0] : 'No controller seen yet: press a button on it with the window in front.')).catch(() => {}), 3000);
  let recText = '', recOut = '', recIv = 0; /* (the recording, read from the page every second, so it is kept when the window closes) */
  const recSave = () => { if (!recName) return; clearInterval(recIv); if (!recText) { console.log('Nothing was recorded.'); return; }
    fs.mkdirSync(path.dirname(recOut), { recursive: true }); fs.writeFileSync(recOut, recText); console.log('The recording is a tour: ' + path.relative(root, recOut) + ' (' + (recText.trim().split('\n').length - 3) + ' moves). Play it: node scripts/sim.cjs --tour=' + path.relative(root, recOut).replace(/\\/g, '/')); };
  if (recName && !tour) { recOut = path.join(root, 'test-output', 'tours', 'recorded', recName + '.tour');
    await p.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => window.__sim.record()); console.log('Recording: what you do now is written down as a tour. Close the window (or stop with Ctrl+C) to save it.');
    recIv = setInterval(() => p.evaluate(() => window.__sim.recorded()).then((t) => { recText = t; }).catch(() => {}), 1000);
    process.on('SIGINT', () => { recSave(); browser.close().catch(() => {}).then(() => process.exit(0)); }); }
  if (tour) { const name = path.basename(String(tourName), '.tour'), out = path.join(root, 'test-output', 'tours', name);
    console.log('Playing the tour "' + name + '" (' + tour.length + ' moves)...');
    let res; try { res = await T.play(p, tour, { shots: out, errs, log: (r) => console.log((r.ok ? 'ok   ' : 'FAIL ') + 'line ' + r.n + ': ' + r.line + (r.note ? ' (' + r.note + ')' : '')) }); }
    catch (e) { console.log('The tour stopped: ' + String(e.message).split('\n')[0] + (closed ? ' (the window was closed)' : '')); await browser.close().catch(() => {}); server.close(); process.exit(1); }
    console.log('Drawn with ' + (webgl ? 'WebGL (not WebGPU: speed figures do not compare with the PC bench)' : 'the installed Chrome') + '.'); console.log(T.table(res, name)); fs.writeFileSync(path.join(out, 'rows.json'), JSON.stringify({ tour: name, when: new Date().toISOString(), graphics: webgl ? 'WebGL' : 'the installed Chrome', ...res }, null, 1));
    console.log('Rows and pictures: ' + path.relative(root, out));
    await browser.close(); server.close(); process.exit(res.ok ? 0 : 1); }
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
    if (recName) { recText = await p.evaluate(() => window.__sim.recorded()).catch(() => recText); recSave(); }
    await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);
  } else { await new Promise((res) => { p.on('close', res); browser.on('disconnected', res); }); recSave(); await browser.close().catch(() => {}); server.close(); process.exit(errs.length ? 1 : 0); }
});
