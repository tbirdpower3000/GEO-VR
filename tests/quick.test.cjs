// The quick check, in a desktop browser (Playwright's Chromium, drawn with WebGL 2): the page starts with the made-up
// head, the terrain is built, pictures are drawn, a pick on the model stands you at full size, the places show at your
// feet, and nothing throws; then, with a made-up GPS position, Where I am fetches its tiles and stands you there. It does not show that anything works on a phone.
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
    // (step 3) detail on demand: the zoom-15 tiles are all one bundled tile
    let dtiles = 0; await p.route(/elevation-tiles-prod\/terrarium\/15\//, (rt) => { dtiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p.waitForTimeout(900);
    await p.evaluate(() => window.geoVR.tap()); await p.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 15000 });
    s = await p.evaluate(() => window.geoVR.last());
    ok(dtiles > 0 && dtiles % 9 === 0 && s.detail.built >= 1 && !s.detail.err, 'a pinch with Builds detail fetches nine zoom-15 tiles and builds a patch (' + dtiles + ' tiles, ' + Math.round(s.detail.ms) + ' ms' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
    await p.evaluate(() => window.geoVR.look(0, -70)); await p.waitForTimeout(800);
    ok(errs.length === 0, 'nothing threw' + (errs.length ? ': ' + errs.join('; ') : ''));
    const rep = await p.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Pictures a second/.test(rep) && /Picks: \d+/.test(rep), 'Stop makes a report');
    // (step 2) Where you are: a made-up GPS position and height; the elevation tiles are all one bundled tile
    const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p2.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    let tiles = 0; await p2.route(/elevation-tiles-prod\/terrarium\/12\//, (rt) => { tiles++; rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p2.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} });
    await p2.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&geo=46.2,-122.2,9000');
    await p2.waitForFunction(() => window.geoVR && window.geoVR.last() && /Where you are/.test(window.geoVR.last().site), null, { timeout: 30000 });
    await p2.waitForTimeout(1200); s = await p2.evaluate(() => window.geoVR.last());
    ok(tiles === 9, 'nine elevation tiles are fetched round the GPS position (' + tiles + ')');
    ok(s.mode === 'standing at full size' && s.gps && s.gps.following, 'Where I am stands you at your own spot, following the GPS');
    ok(s.gps && s.gps.above > 3, 'a GPS height well above the ground lifts you (' + Math.round(s.gps && s.gps.above) + ' m above)');
    const rep2 = await p2.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/GPS: \d+ fixes/.test(rep2) && /Compass:/.test(rep2), 'the report has the GPS and the compass');
    ok(errs.length === 0, 'nothing threw with the GPS' + (errs.length ? ': ' + errs.join('; ') : ''));
    // (0.6.0) the iPhone app with ARKit, faked: a head looking 30 degrees down that sways and steps, a hand 40 cm ahead
    // that pinches every other second, and a LiDAR scan of one box. The page must take all three from ARKit, never ask
    // for the web camera, and still draw. (It shows the page's side only: the native part is built on GitHub's Mac.)
    const pa = await b.newPage({ viewport: { width: 844, height: 390 } }); pa.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pa.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pa.addInitScript(() => {
      try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {}
      window.__ar = { gum: 0 }; const md = navigator.mediaDevices; if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = (...a) => { window.__ar.gum++; return g(...a); }; }
      const L = {}; let iv = 0, t0 = 0, sent = false; const P = -30 * Math.PI / 180, fwd = [0, Math.sin(P), -Math.cos(P)];
      const b64 = (a) => { const u = new Uint8Array(a.buffer); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
      const files = window.__files = {};
      window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() { delete L[ev]; } }; },
        nativePromise: async (pl, m, o) => {
          if (pl === 'Altimeter') return m === 'start' ? { available: false } : {};
          if (pl === 'ScanFiles') { if (m === 'save') { files[o.name] = o.data; return { name: o.name }; } if (m === 'list') return { files: Object.keys(files).map((name, i) => ({ name, bytes: files[name].length, time: 1e12 + i })) };
            if (m === 'read') { if (!(o.name in files)) throw new Error('no file'); return { data: files[o.name] }; } if (m === 'remove') { delete files[o.name]; return {}; } return {}; }
          if (m === 'available') return { supported: true, lidar: true, depth: true };
          if (m === 'start') { t0 = performance.now(); let n = 0; clearInterval(iv); iv = setInterval(() => { const t = (performance.now() - t0) / 1000, p = [0.15 * Math.sin(t), 0.02 * Math.sin(2 * t), -0.05 * Math.min(t, 4)];
            if (L.pose) L.pose({ q: [Math.sin(P / 2), 0, 0, Math.cos(P / 2)], p, t, s: t < 0.5 ? 'starting' : 'normal', w: Date.now() });
            if (++n % 2 === 0 && L.hand) { const pinch = Math.floor(t) % 2 === 1, c = [p[0] + 0.4 * fwd[0], p[1] + 0.4 * fwd[1], p[2] + 0.4 * fwd[2]], j = [];
              for (let i = 0; i < 21; i++) { const f = Math.floor((i - 1) / 4), k = (i - 1) % 4; j.push(c[0] + (i ? (f - 2) * 0.02 : 0), c[1] + (i ? 0.01 + k * 0.015 : -0.05), c[2]); }
              j[27] = c[0]; j[28] = c[1]; j[29] = c[2]; j[12] = c[0] - 0.04; j[13] = c[1] + 0.02; j[24] = c[0] - 0.04 + (pinch ? 0.005 : 0.06); j[25] = c[1] + 0.03; j[26] = c[2];
              L.hand({ j, c: p, d: 0.4, lidar: true, ms: 4 }); } }, 16); return { started: true, lidar: true, depth: true }; }
          if (m === 'stop') { clearInterval(iv); return {}; }
          if (m === 'scanStart') { sent = false; return { scanning: true }; }
          if (m === 'scanRead') { if (sent) return { pieces: [], removed: [], pending: 0 }; sent = true;
            const v = new Float32Array(24), c = new Uint8Array(32); for (let i = 0; i < 8; i++) { v[i * 3] = (i & 1 ? 0.25 : -0.25); v[i * 3 + 1] = (i & 2 ? 0 : -0.5); v[i * 3 + 2] = -1.5 + (i & 4 ? 0.25 : -0.25); if (i < 4) { c[i * 4] = 180; c[i * 4 + 1] = 120; c[i * 4 + 2] = 90; c[i * 4 + 3] = 255; } }
            const idx = new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]);
            return { pieces: [{ id: 'box', n: 8, v: b64(v), c: b64(c), i: b64(idx) }], removed: [], pending: 0 }; }
          if (m === 'scanStop') return {};
          throw new Error('no such method: ' + m); } };
    });
    await pa.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&fakehand=1');
    await pa.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().ar, null, { timeout: 30000 });
    await pa.waitForFunction(() => window.geoVR.last().mode === 'standing at full size', null, { timeout: 8000 }).catch(() => {});
    s = await pa.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.hand, 'ARKit: its hand is seen and its pinch on the model stands you at full size');
    ok(s.compass && s.compass.from === 'ARKit', 'ARKit: north comes from ARKit');
    await pa.evaluate(() => window.geoVR.send({ scanStart: true }));
    await pa.waitForFunction(() => window.geoVR.last().mode === 'a scanned model on the table', null, { timeout: 8000 }).catch(() => {});
    await pa.waitForTimeout(600); s = await pa.evaluate(() => window.geoVR.last());
    ok(s.mode === 'a scanned model on the table' && s.scan.points === 8 && s.scan.tris === 12, 'ARKit: a LiDAR scan is shown, and a pinch puts it on the table (' + s.mode + ', ' + s.scan.points + ' points)');
    ok(s.pictures > 0 && Math.hypot(s.ar.x, s.ar.z) > 0.005, 'ARKit: pictures are drawn and the view moves with the head (' + s.pictures + ' a second, ' + Math.round(Math.hypot(s.ar.x, s.ar.z) * 100) + ' cm from the last move)');
    const repA = await pa.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Head: ARKit/.test(repA) && /Tracking \(app\): ARKit, \d+(\.\d)? poses a second/.test(repA) && /Hand \(app\).*[1-9]\d* pinches/.test(repA) && /Scan \(app\): 1 mesh piece, 8 points/.test(repA) && !/^Hand: /m.test(repA), 'ARKit: the report has the tracking, the hand and the scan');
    // Scan a rock: the scan was kept as a .glb with its .json, it is listed on the start page, and View puts it on the table
    const saved = await pa.evaluate(() => Object.keys(window.__files));
    const glbOk = await pa.evaluate(async () => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')); if (!n) return 'no file'; const m = await import('./src/scans.js'); const b = atob(window.__files[n]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const g = m.fromGlb(u); return g.pos.length / 3 + ' points, ' + g.idx.length / 3 + ' triangles, ' + (g.extras.size || []).join(' x '); });
    ok(saved.length === 2 && saved.some((n) => /^scan-\d{8}-\d{6}\.glb$/.test(n)) && glbOk === '8 points, 12 triangles, 0.5 x 0.5 x 0.5', 'Scan a rock: the scan is kept as a true-size .glb and a .json (' + saved.join(', ') + '; ' + glbOk + ')');
    await pa.waitForFunction(() => document.querySelectorAll('#scanList .scan').length === 1, null, { timeout: 5000 }).catch(() => {});
    ok(await pa.evaluate(() => document.querySelectorAll('#scanList .scan').length) === 1, 'Scan a rock: the saved scan is listed on the start page');
    await pa.evaluate(() => { const t = document.querySelector('#scanList .note'); t.value = 'basalt, columnar'; t.dispatchEvent(new Event('change')); });
    await pa.waitForTimeout(300); ok(/basalt, columnar/.test(await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.json')); return atob(window.__files[n]); })), 'Scan a rock: a note is kept with it');
    await pa.evaluate(() => [...document.querySelectorAll('#scanList button')].find((b) => /View/.test(b.textContent)).click());
    await pa.waitForFunction(() => window.geoVR.last() && window.geoVR.last().mode === 'a scanned model on the table' && window.geoVR.last().scan.points === 8 && !document.getElementById('bar').hidden, null, { timeout: 8000 }).catch(() => {});
    s = await pa.evaluate(() => window.geoVR.last()); ok(s.mode === 'a scanned model on the table' && s.scan.points === 8, 'Scan a rock: View on the table shows the saved scan (' + s.mode + ', ' + s.scan.points + ' points)');
    await pa.evaluate(() => window.geoVR.stop());
    ok(await pa.evaluate(() => window.__ar.gum) === 0, 'ARKit: the web camera is never asked for (ARKit holds the camera)');
    ok(errs.length === 0, 'nothing threw with ARKit' + (errs.length ? ': ' + errs.join('; ') : ''));
    if (fails) console.log(repA);
    // location refused: the page says how to allow it
    const p3 = await b.newPage({ viewport: { width: 844, height: 390 } });
    await p3.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} navigator.geolocation.watchPosition = (ok, bad) => { setTimeout(() => bad({ code: 1, message: 'User denied Geolocation' }), 30); return 7; }; navigator.geolocation.clearWatch = () => {}; });
    await p3.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1');
    await p3.waitForFunction(() => /Website Settings/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(() => {});
    ok(/Website Settings/.test(await p3.evaluate(() => document.getElementById('msg').textContent)), 'location refused: the page says how to allow it');
    // (0.5.0) the easier controls, on a plain screen (?mono=1) with no hand: zoom, turn, voice, rest, the stick, tilt
    const p4 = await b.newPage({ viewport: { width: 844, height: 390 } }); p4.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await p4.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await p4.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControls', JSON.stringify({ rest: true, restGround: false, tilt: true, voice: false, touch: true })); } catch (e) {} });
    await p4.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&mono=1');
    await p4.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await p4.evaluate(() => { window.geoVR.look(0, -32); window.geoVR.send({ zoomBy: 2 }); }); await p4.waitForTimeout(1200);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.mode === 'on the table' && Math.abs(s.tableView.zoom - 2) < 0.01, 'two fingers zoom the table model (' + s.tableView.zoom + 'x)');
    await p4.evaluate(() => window.geoVR.look(0, -32, 25)); await p4.waitForTimeout(1200); await p4.evaluate(() => window.geoVR.look(0, -32)); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.abs(s.tableView.yaw) > 10, 'tipping the head turns the table model (' + s.tableView.yaw + ' degrees)');
    const cmd = await p4.evaluate(() => [window.geoVR.voiceCommand('zoom in please'), window.geoVR.voiceCommand('take me to the Grand Canyon'), window.geoVR.voiceCommand('go there')]);
    ok(cmd[0][0] === 'zoomIn' && cmd[1][0] === 'site' && /canyon/.test(cmd[1][1]) && cmd[2][0] === 'go', 'spoken words are understood (' + JSON.stringify(cmd) + ')');
    await p4.evaluate(() => window.geoVR.voiceHeard('go')); await p4.waitForTimeout(1500);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.mode === 'standing at full size' && s.pickedBy.voice === 1, 'saying "go" stands you where the ring is');
    const at = s.spot; await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await p4.waitForTimeout(700); await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } })); await p4.waitForTimeout(1100);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(Math.hypot(s.spot.x - at.x, s.spot.z - at.z) > 10, 'the stick walks you along (' + Math.round(Math.hypot(s.spot.x - at.x, s.spot.z - at.z)) + ' m)');
    ok(await p4.evaluate(() => !document.getElementById('stick').hidden), 'the stick shows on a plain screen');
    await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(0, -58)); await p4.waitForTimeout(2600);
    s = await p4.evaluate(() => window.geoVR.last());
    ok(s.pickedBy.rest >= 1 && s.pickedBy.rest <= 2, 'resting the ring on a panel picks it, once (' + s.pickedBy.rest + ')');
    const rep4 = await p4.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
    ok(/Controls: rest \(panels\), tilt on/.test(rep4) && /voice 1/.test(rep4), 'the report says which controls were on and what picked');
    ok(errs.length === 0, 'nothing threw with the easier controls' + (errs.length ? ': ' + errs.join('; ') : ''));
  } catch (e) { ok(false, 'the check ran to its end: ' + e.message); }
  await b.close(); server.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
});
