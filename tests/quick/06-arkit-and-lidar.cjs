// (0.7.0) the iPhone app with ARKit, faked: a head looking 30 degrees down that sways and steps, a hand 40 cm ahead
// that pinches every other second, and a LiDAR scan of one box. The page must take all three from ARKit, never ask
// for the web camera, and still draw. (It shows the page's side only: the native part is built on GitHub's Mac.)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, failsNow, testsDir }) => {
  let s;
  const pa = await b.newPage({ viewport: { width: 844, height: 390 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/4' }); /* (the app's native part, number 4: ARKit, the scan files, heat and battery, the page-closed note, scan pieces as bytes) */ pa.on('pageerror', (e) => errs.push(e.message)); if (process.env.DBG) { pa.on('console', (c) => console.log('console:', c.text())); pa.on('worker', (w) => w.on('console', (c) => console.log('worker:', c.text()))); }
  if (process.env.THREE_DIR) await pa.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await pa.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  await pa.addInitScript(() => {
    try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {}
    window.__ar = { gum: 0 }; const md = navigator.mediaDevices; if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = (...a) => { window.__ar.gum++; return g(...a); }; }
    const L = {}; let iv = 0, t0 = 0, sent = false; const P = -30 * Math.PI / 180, fwd = [0, Math.sin(P), -Math.cos(P)];
    const b64 = (a) => { const u = new Uint8Array(a.buffer); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
    const files = window.__files = {};
    window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() { delete L[ev]; } }; },
      nativePromise: async (pl, m, o) => {
        if (pl === 'Altimeter') return m === 'start' ? { available: false } : {};
        if (pl === 'DeviceState' && m === 'lastClose') return { closed: true, count: 1, at: Date.now() - 60000, state: 'in view', thermal: 'fair' }; /* (app 4: iOS closed the page once before this start) */
        if (pl === 'DeviceState') { window.__dev = (window.__dev || 0) + 1; return { thermal: window.__dev > 3 ? 'serious' : 'nominal', battery: 0.84 - window.__dev * 0.001, charging: 'unplugged', lowPower: false }; }
        if (pl === 'ScanFiles') { if (m === 'save') { files[o.name] = o.data; return { name: o.name }; } if (m === 'list') return { files: Object.keys(files).map((name, i) => ({ name, bytes: files[name].length, time: 1e12 + i })) };
          if (m === 'read') { if (!(o.name in files)) throw new Error('no file'); return { data: files[o.name] }; } if (m === 'remove') { delete files[o.name]; return {}; } return {}; }
        if (m === 'available') return { supported: true, lidar: true, depth: true, bytes: 'data:,GEOSCAN1' }; /* (app 4: the scan's bytes road, here a data: address) */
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
          window.__scanBinary = !!o.binary;
          if (o.binary) { const all = new Uint8Array(96 + 32 + 144); all.set(new Uint8Array(v.buffer), 0); all.set(c, 96); all.set(new Uint8Array(idx.buffer), 128); /* (app 4: points, colours, triangles in one block) */
            return { pieces: [{ id: 'box', n: 8, t: 12, at: 0 }], blob: 'data:application/octet-stream;base64,' + b64(all), removed: [], pending: 0 }; }
          return { pieces: [{ id: 'box', n: 8, v: b64(v), c: b64(c), i: b64(idx) }], removed: [], pending: 0 }; }
        if (m === 'scanStop') return {};
        if (m === 'depth') { const w = 256, h = 192, fx = 1400, cx = 960, cy = 720, H = window.__groundH || 2.2, sP = Math.sin(P), cP = Math.cos(P), d = new Float32Array(w * h), q = window.__lastP || [0, 0, 0];
          for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const yn = -((v + 0.5) * 7.5 - cy) / fx, k = cP * yn + sP; d[v * w + u] = k < -0.05 ? H / -k : 0; } /* (flat ground H metres below the camera) */
          window.__depths = (window.__depths || 0) + 1;
          return { w, h, d: b64(d), imageW: 1920, imageH: 1440, fx, fy: fx, cx, cy, transform: [1, 0, 0, 0, 0, cP, sP, 0, 0, -sP, cP, 0, q[0], q[1], q[2], 1] }; }
        throw new Error('no such method: ' + m); } };
  });
  // (0.10.6) scan and compare: the USGS lidar heights and the lidar index, made up
  let cmpUrl = '', cmpIdx = 0; const cmpCors = { 'Access-Control-Allow-Origin': '*' };
  await pa.route(/3DEPElevation\/ImageServer\/exportImage/, (rt) => { cmpUrl = rt.request().url(); rt.fulfill({ path: path.join(testsDir, 'fixtures', '3dep-lzw.tif'), contentType: 'image/tiff', headers: cmpCors }); });
  await pa.route(/index\.nationalmap\.gov\//, (rt) => { cmpIdx++; const q = /\/query\?/.test(rt.request().url());
    rt.fulfill({ contentType: 'application/json', headers: cmpCors, body: JSON.stringify(q ? { features: [{ attributes: { collect_start: 1546300800000, collect_end: 1572566400000, ql: 'QL 2' } }] } : { layers: [{ id: 3, name: 'Lidar Point Cloud', fields: [{ name: 'project' }] }, { id: 7, name: 'WESM', fields: [{ name: 'collect_start' }, { name: 'collect_end' }, { name: 'ql' }] }] }) }); });
  await pa.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&fakehand=1&groundany=1');
  await pa.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().ar, null, { timeout: 30000 });
  await pa.waitForFunction(() => window.geoVR.last().mode === 'standing at full size', null, { timeout: 8000 }).catch(() => {});
  s = await pa.evaluate(() => window.geoVR.last());
  ok(s.mode === 'standing at full size' && s.hand, 'ARKit: its hand is seen and its pinch on the model stands you at full size');
  ok(s.compass && s.compass.from === 'ARKit', 'ARKit: north comes from ARKit');
  // (LiDAR step 3) the LiDAR's ground (made up: flat, 2.2 m below the eye) lined up with the map, once a second
  await pa.waitForFunction(() => { const g = window.geoVR.last().ground; return g && g.runs >= 3 && Math.abs(g.dy) > 0.2; }, null, { timeout: 9000 }).catch(() => {});
  s = await pa.evaluate(() => window.geoVR.last()); const gr = s.ground || {};
  /* (0.10.10: raised, and not past the 2.2 m the LiDAR sees. Not under 1.3 m: where the pinch stands you depends on when the made-up hand pinches, and the map's slope there sets where the fits settle, from about 1.1 m to 2.3 m) */
  ok(gr.loaded && gr.runs >= 3 && gr.height >= 1 && gr.dy > 0.2 && gr.dy < 2.3, 'Ground: the LiDAR ground is lined up with the map, raising the eyes toward the 2.2 m it sees (' + (s.ground ? gr.runs + ' fits, ' + gr.height + ' with a height, eyes ' + gr.dy.toFixed(2) + ' m, ' + gr.ms.toFixed(1) + ' ms, held ' + gr.held : 'none') + ')');
  await pa.evaluate(() => window.geoVR.send({ scanStart: true }));
  await pa.waitForFunction(() => window.geoVR.last().mode === 'a scanned model on the table', null, { timeout: 8000 }).catch(() => {});
  await pa.waitForTimeout(600); s = await pa.evaluate(() => window.geoVR.last());
  ok(s.mode === 'a scanned model on the table' && s.scan.points === 8 && s.scan.tris === 12, 'ARKit: a LiDAR scan is shown, and a pinch puts it on the table (' + s.mode + ', ' + s.scan.points + ' points)');
  // (LiDAR step 5) begun standing on the terrain, the scan is measured against the map: its colours can be switched
  ok(s.scan.fromMap && s.scan.mapped, 'Scan against the map: a scan begun standing on the terrain is measured against the map (' + JSON.stringify({ fromMap: s.scan.fromMap, mapped: s.scan.mapped }) + ')');
  await pa.evaluate(() => window.geoVR.send({ scanColours: 'map' })); await pa.waitForFunction(() => window.geoVR.last().scan.colours === 'map', null, { timeout: 3000 }).catch(() => {});
  ok((await pa.evaluate(() => window.geoVR.last())).scan.colours === 'map', 'Scan against the map: its colours switch to above and below the map');
  const vs = await pa.evaluate(async () => { const v = await import('./src/vsmap.js'), pos = [], col = [], dif = [];
    for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) { const x = i * 0.1, z = j * 0.1, rock = Math.hypot(x - 1, z - 1) < 0.4, bush = Math.hypot(x - 3, z - 3) < 0.45;
      const h = rock ? 0.4 : bush ? 0.5 : 0.02 * Math.sin(i); pos.push(x, h, z); dif.push(h); col.push(...(bush ? [60, 140, 50, 255] : [120, 115, 110, 255])); }
    return v.bumps(new Float32Array(pos), new Uint8Array(col), new Float32Array(dif), 0).map((b) => b.kind + ' ' + b.high + ' m at ' + b.at[0].toFixed(1) + ',' + b.at[2].toFixed(1)); });
  ok(vs.length === 2 && vs.some((b) => /^plant\? 0\.5 m at [23]\.\d,[23]\.\d/.test(b)) && vs.some((b) => /^rock\? 0\.4 m at [01]\.\d,[01]\.\d/.test(b)), 'Scan against the map: a grey 40 cm boulder and a green 50 cm bush on flat ground are marked as a rock? and a plant? (' + vs.join('; ') + ')');
  // (0.10.6) scan and compare: the lidar is asked for as the scan begins; the sums find a made-up pile, hole and bush
  ok(/size=81,81/.test(cmpUrl) && /bboxSR=3857/.test(cmpUrl) && cmpIdx >= 1, 'Scan and compare: as a scan begins standing, the USGS lidar heights of a 40 m square round you, and when it was flown, are asked for (' + (cmpUrl ? (/size=[^&]*/.exec(cmpUrl) || [''])[0] + ', ' + cmpIdx + ' index asks' : 'not asked') + ')');
  const cmpT = await pa.evaluate(async () => { const C = await import('./src/compare.js'), G = 81, cell = 0.5, grid = new Float32Array(G * G), ground = (x, z) => 0.15 * x + 0.5 * Math.sin(z / 3) + 0.3 * Math.cos(x / 2.5);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) grid[j * G + i] = ground(-20 + i * cell, -20 + j * cell);
    const ref = { grid, G, cell, gx0: -20, gz0: -20, north: 0, ox: 0, oy: 0, oz: 0, sx: 0, sz: 0, eyeY: 0 }, pos = [], col = []; let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 40000; k++) { const x = -4 + 8 * rnd(), z = -4 + 8 * rnd(); let y = ground(x, z) + (rnd() - 0.5) * 0.03, g = false;
      if (Math.hypot(x - 2, z - 1) < 1) y += 0.6; if (Math.hypot(x + 2, z + 2) < 1.2) y -= 0.5; if (Math.hypot(x + 2, z - 2.5) < 0.6) { y += 0.8; g = true; }
      pos.push(x - 1.2, y + 0.4, z + 0.8); col.push(g ? 60 : 120, g ? 140 : 110, g ? 50 : 100, 255); } /* (the scan placed 1.4 m off and 40 cm high, as GPS might) */
    const flat = new Float32Array(G * G), fpos = []; for (let k = 0; k < 6000; k++) fpos.push(-3 + 6 * rnd(), (rnd() - 0.5) * 0.03, -3 + 6 * rnd());
    const r = C.compareScan(new Float32Array(pos), new Uint8Array(col), ref, { year: 2019, ql: 'QL2' }), f = C.compareScan(new Float32Array(fpos), null, { ...ref, grid: flat }, null);
    const fl = await C.lookupFlight(1, 2, async (u) => ({ json: async () => (/query/.test(u) ? { features: [{ attributes: { collect_end: '2016-10-01', ql: 'QL1' } }] } : { layers: [{ id: 2, fields: [{ name: 'collect_end' }] }] }) }));
    return { r: r.summary, f: f.summary, words: C.compareWords(r.summary), fl }; });
  const cr = cmpT.r, cf = cmpT.f;
  ok(cr.ok && cr.fit.decided && Math.abs(cr.fit.slid - 1.44) < 0.4 && cr.lod >= 0.19 && cr.lod <= 0.25 && Math.abs(cr.cells.up.area - 3.1) < 1 && Math.abs(cr.cells.down.area - 4.5) < 1.2 && cr.plantPct > 0, 'Scan and compare: a made-up scan placed 1.4 m off is lined up on the lidar, and a 60 cm pile, a 50 cm hole and a bush are found (' + cmpT.words + ')');
  ok(cf.ok && cf.fit.flat && cf.cells.up.cells === 0 && cf.cells.down.cells === 0 && cf.cells.same > 100, 'Scan and compare: unchanged flat ground comes out all "no change" (' + cf.cells.same + ' squares)');
  ok(cmpT.fl && cmpT.fl.year === 2016 && cmpT.fl.ql === 'QL1' && /flown 2019, QL2/.test(cmpT.words), 'Scan and compare: the lidar\'s flight year and quality are read from the USGS index (' + JSON.stringify(cmpT.fl) + ')');
  await pa.waitForFunction(() => Object.keys(window.__files).length === 2, null, { timeout: 15000 }).catch(() => {});
  const cmpJ = await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.json')); return n ? JSON.parse(atob(window.__files[n])).compare : null; });
  ok(cmpJ && cmpJ.ok === false && /too few points/.test(cmpJ.why || ''), 'Scan and compare: the 8-point box is too small to compare, and its .json says why (' + JSON.stringify(cmpJ) + ')');
  await pa.evaluate((sum) => window.geoVR.send({ compareTest: { summary: sum, pieces: [{ id: 'box', col: new Float32Array(24).fill(0.3) }] } }), cr);
  await pa.waitForFunction(() => { const q = window.geoVR.last().scan, c = window.geoVR.stats.cmp; return q.colours === 'change' && c && c.shown >= 1; }, null, { timeout: 4000 }).catch(() => {});
  s = await pa.evaluate(() => window.geoVR.last()); const cShown = await pa.evaluate(() => (window.geoVR.stats.cmp || {}).shown || 0);
  ok(s.scan.colours === 'change' && cShown >= 1, 'Scan and compare: a compared scan on the table is coloured by what changed, with its card (' + s.scan.colours + ', card ' + cShown + ')');
  await pa.evaluate(() => window.geoVR.send({ cmd: 'compare', by: 'pad' })); await pa.waitForFunction(() => window.geoVR.last().scan.colours === 'cam', null, { timeout: 3000 }).catch(() => {});
  ok((await pa.evaluate(() => window.geoVR.last())).scan.colours === 'cam', 'Scan and compare: Tools, Compare again goes back to the camera\'s colours');
  /* (waited for: the view reports once a second, so its last report can come from just after the scan was put on the table, before the head has moved from there) */
  await pa.waitForFunction(() => { const q = window.geoVR.last(); return q && q.ar && Math.hypot(q.ar.x, q.ar.z) > 0.005; }, null, { timeout: 10000 }).catch(() => {}); s = await pa.evaluate(() => window.geoVR.last());
  ok(s.pictures > 0 && Math.hypot(s.ar.x, s.ar.z) > 0.005, 'ARKit: pictures are drawn and the view moves with the head (' + s.pictures + ' a second, ' + Math.round(Math.hypot(s.ar.x, s.ar.z) * 100) + ' cm from the last move)');
  const repA = await pa.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/^Heat \(app\): nominal \d+ s, serious \d+ s; changed 1 times$/m.test(repA) && /^Battery \(app\): 8\d% at Start, 8\d% at Stop, not charging$/m.test(repA) && /To look at: [^\n]*heat \(app\): nominal/.test(repA), 'app 3: the report has the phone\'s heat and battery, and a hot phone is named in the summary (' + (/^Heat \(app\): [^\n]*/m.exec(repA) || ['none'])[0] + ')');
  ok(await pa.evaluate(() => window.__scanBinary) && /Scan \(app\): [^\n]*sent as bytes: 1 block, 0\.00 MB/.test(repA), 'app 4: the scan\'s pieces come as bytes after the test fetch, and the report says so (' + (/sent as [^;\n]*/.exec(repA) || ['none'])[0] + ')');
  ok(/^Page \(app\): closed by iOS 1 time before this start/m.test(repA) && /To look at: [^\n]*page \(app\): iOS closed it/.test(repA) && (await pa.evaluate(() => /iOS closed GEO-VR's page at/.test((document.getElementById('pageClosed') || {}).textContent || ''))), 'app 4: a page closed by iOS is noted on the start page, in the report and in its summary');
  ok(/^Scan and compare \(app\): 40000 points against the USGS lidar map \(flown 2019, QL2\); lined up to \d+ cm[^\n]*higher: [\d.]+ m2/m.test(repA) && !/-?\d+\.\d{4,}/.test((/^Scan and compare[^\n]*/m.exec(repA) || [''])[0]), 'Scan and compare: the report has its line, counts only (' + (/^Scan and compare[^\n]*/m.exec(repA) || ['none'])[0].slice(0, 140) + ')');
  ok(/Head: ARKit/.test(repA) && /Tracking \(app\): ARKit, \d+(\.\d)? poses a second/.test(repA) && /Hand \(app\).*[1-9]\d* pinches/.test(repA) && /Scan \(app\): 1 mesh piece, 8 points/.test(repA) && !/^Hand: /m.test(repA), 'ARKit: the report has the tracking, the hand and the scan');
  // Scan a rock: the scan was kept as a .glb with its .json, it is listed on the start page, and View puts it on the table
  const saved = await pa.evaluate(() => Object.keys(window.__files));
  const glbOk = await pa.evaluate(async () => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')); if (!n) return 'no file'; const m = await import('./src/scans.js'); const b = atob(window.__files[n]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const g = m.fromGlb(u); return g.pos.length / 3 + ' points, ' + g.idx.length / 3 + ' triangles, ' + (g.extras.size || []).join(' x '); });
  ok(saved.length === 2 && saved.some((n) => /^scan-\d{8}-\d{6}\.glb$/.test(n)) && glbOk === '8 points, 12 triangles, 0.5 x 0.5 x 0.5', 'Scan a rock: the scan is kept as a true-size .glb and a .json (' + saved.join(', ') + '; ' + glbOk + ')');
  const glbMap = await pa.evaluate(async () => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')), j = JSON.parse(atob(window.__files[n.replace('.glb', '.json')])); const m = await import('./src/scans.js'); const b = atob(window.__files[n]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const g = m.fromGlb(u); return [g.dif ? g.dif.length : 0, !!j.vsMap, j.vsMap && j.vsMap.bumps.length]; });
  ok(glbMap[0] === 8 && glbMap[1], 'Scan against the map: the saved scan keeps each point\'s height above the map, and the .json a summary (' + glbMap.join(', ') + ')');
  // (0.7.8, after the security scan) Share sends the .glb alone, so it must hold no GPS position: that stays in the .json
  const glbGps = await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.glb')); return n ? /"gps"/.test(atob(window.__files[n])) : null; });
  ok(glbGps === false, 'Scan a rock: the shared .glb holds no GPS position (' + (glbGps === null ? 'no file' : glbGps ? 'it has one' : 'none') + ')');
  // (step 4) a flat 50 x 50 grid in two pieces, doubled along their seam, is welded and simplified to a small share of its triangles
  const dec = await pa.evaluate(async () => { const m = await import('./src/scans.js'); const N = 50, pos = [], idx = [];
    for (let q = 0; q < 2; q++) { const b0 = pos.length / 3; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(i * 0.02 + q * (N - 1) * 0.02, 0, j * 0.02);
      for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = b0 + j * N + i; idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); } }
    const col = new Uint8Array(pos.length / 3 * 4).fill(200); try { const d = await m.decimate({ pos: new Float32Array(pos), col, idx: new Uint32Array(idx), size: [2, 0, 1] }); return [d.before.triangles, d.idx.length / 3, d.pos.length / 3]; } catch (e) { return String(e.message || e); } });
  ok(Array.isArray(dec) && dec[0] === 9604 && dec[1] <= 200 && dec[1] >= 2, 'Scan a rock: a flat scan is welded and simplified by meshoptimizer (' + (Array.isArray(dec) ? dec[0] + ' triangles to ' + dec[1] + ', ' + dec[2] + ' points' : dec) + ')');
  await pa.waitForFunction(() => document.querySelectorAll('#scanList .scan').length === 1, null, { timeout: 5000 }).catch(() => {});
  ok(await pa.evaluate(() => document.querySelectorAll('#scanList .scan').length) === 1, 'Scan a rock: the saved scan is listed on the start page');
  await pa.evaluate(() => { const t = document.querySelector('#scanList .note'); t.value = 'basalt, columnar'; t.dispatchEvent(new Event('change')); });
  await pa.waitForTimeout(300); ok(/basalt, columnar/.test(await pa.evaluate(() => { const n = Object.keys(window.__files).find((k) => k.endsWith('.json')); return atob(window.__files[n]); })), 'Scan a rock: a note is kept with it');
  await pa.evaluate(() => [...document.querySelectorAll('#scanList button')].find((b) => /View/.test(b.textContent)).click());
  await pa.waitForFunction(() => window.geoVR.last() && window.geoVR.last().mode === 'a scanned model on the table' && window.geoVR.last().scan.points === 8 && !document.getElementById('bar').hidden, null, { timeout: 8000 }).catch(() => {});
  s = await pa.evaluate(() => window.geoVR.last()); ok(s.mode === 'a scanned model on the table' && s.scan.points === 8, 'Scan a rock: View on the table shows the saved scan (' + s.mode + ', ' + s.scan.points + ' points)');
  // (LiDAR step 2) strike and dip: a saved scan of a flat face leaning 35 degrees toward 120 (ESE); the ring on it
  await pa.evaluate(async () => { const m = await import('./src/scans.js'), d = 35 * Math.PI / 180, az = 120 * Math.PI / 180, nrm = [Math.sin(d) * Math.sin(az), Math.cos(d), -Math.sin(d) * Math.cos(az)];
    const s = [Math.cos(az), 0, Math.sin(az)], e2 = [nrm[1] * s[2] - nrm[2] * s[1], nrm[2] * s[0] - nrm[0] * s[2], nrm[0] * s[1] - nrm[1] * s[0]], N = 25, pos = [], col = [], idx = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const u = (i / (N - 1) - 0.5) * 0.8, v = (j / (N - 1) - 0.5) * 0.8; for (let k = 0; k < 3; k++) pos.push(u * s[k] + v * e2[k] + (k === 1 ? 0.5 : 0)); col.push(150, 140, 130, 255); }
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < N - 1; j++) { const a = i * N + j; idx.push(a, a + 1, a + N + 1, a, a + N + 1, a + N); }
    const glb = m.toGlb({ pos: new Float32Array(pos), col: new Uint8Array(col), idx: new Uint32Array(idx) }, {}), b = (u) => { let x = ''; for (const c of u) x += String.fromCharCode(c); return btoa(x); };
    window.__files['scan-dip.glb'] = b(glb); window.__files['scan-dip.json'] = btoa(JSON.stringify({ name: 'scan-dip', time: new Date().toISOString(), points: N * N })); });
  await pa.evaluate(() => window.geoVR.stop());
  await pa.waitForFunction(() => document.querySelector('#scanList .scan[data-name="scan-dip"]'), null, { timeout: 5000 }).catch(() => {});
  await pa.evaluate(() => [...document.querySelectorAll('#scanList .scan[data-name="scan-dip"] button')].find((b) => /View/.test(b.textContent)).click());
  await pa.waitForFunction(() => window.geoVR.last() && window.geoVR.last().mode === 'a scanned model on the table' && window.geoVR.last().scan.points === 625, null, { timeout: 15000 }).catch(() => {});
  await pa.evaluate(() => window.geoVR.send({ dipTest: true }));
  await pa.waitForFunction(() => window.geoVR.ar.scan.dips.length && /measures/.test(atob(window.__files['scan-dip.json'] || '')), null, { timeout: 5000 }).catch(() => {});
  const dipJ = await pa.evaluate(() => { try { return JSON.parse(atob(window.__files['scan-dip.json'])); } catch (e) { return {}; } }), dm = (dipJ.measures || [])[0] || {};
  ok(dm.dip === 35 && dm.dipDir === 120 && dm.strike === 30 && !dm.rough, 'Strike and dip: a face leaning 35 degrees toward 120 reads so, and is kept with the scan (' + (dm.words || 'nothing measured') + ')');
  const repD = await pa.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/Strike and dip \(app\): \d+ measured; .*Dip 35° toward 120° \(ESE\); strike 030°/.test(repD), 'Strike and dip: the report says what was measured');
  ok(await pa.evaluate(() => /Dip 35°/.test((document.querySelector('#scanList .scan[data-name="scan-dip"] .dips') || {}).textContent || '')), 'Strike and dip: the saved scans list shows it');
  ok(await pa.evaluate(() => window.__ar.gum) === 0, 'ARKit: the web camera is never asked for (ARKit holds the camera)');
  ok(errs.length === 0, 'nothing threw with ARKit' + (errs.length ? ': ' + errs.join('; ') : ''));
  if (failsNow()) console.log(repA);
};
