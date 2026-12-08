// The controls test bot: drives the table and the Earth globe with a made-up Xbox controller and the keys, measures what
// each control did, and saves a picture after each step. It runs twice: once with the head held still (as on the phone,
// where the motion sensor turns the view) and once as a desktop does it (no motion sensor: the right stick looks round).
//   node tests/controls.test.cjs                 (Playwright's own Chromium; a software stand-in for the graphics chip)
//   CHROME=1 node tests/controls.test.cjs        (the installed Chrome: on Brian's PC, WebGPU on the RTX 3060)
// Pictures go to OUT (default: test-output/controls). Where jsDelivr is blocked, set THREE_DIR as for the quick test.
// It fetches no map data: the elevation tiles and the weather are answered here or refused.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.env.OUT || path.join(root, 'test-output', 'controls'); fs.mkdirSync(out, { recursive: true });
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream', '.tif': 'image/tiff' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root)) { r.writeHead(403); r.end(); return; }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
let fails = 0; const rows = []; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); rows.push((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const near = (a, b, d) => Math.abs(a - b) <= d;

server.listen(0, async () => {
  const port = server.address().port, b = await chromium.launch(process.env.CHROME ? { channel: 'chrome', args: ['--enable-unsafe-webgpu'] } : {});
  async function page(phone, site) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); await ctx.grantPermissions(['accelerometer', 'gyroscope', 'magnetometer']).catch(() => {}); /* (the motion question: a desktop has no sensor, but Chrome still asks) */ const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pg.route(/elevation-tiles-prod\/terrarium\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'terrarium-tile.png'), contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }));
    await pg.route(/gibs\.earthdata\.nasa\.gov\//, (rt) => rt.fulfill({ path: path.join(__dirname, 'fixtures', 'gibs-tile.jpg'), contentType: 'image/jpeg', headers: { 'Access-Control-Allow-Origin': '*' } })); /* (NASA's Blue Marble tiles for the zoomed globe: one stand-in picture) */
    await pg.route(/api\.weather\.gov|earthquake\.usgs\.gov|nationalmap\.gov|overpass|macrostrat/, (rt) => rt.abort());
    await pg.addInitScript((site) => { try { localStorage.setItem('geoSite', site); localStorage.setItem('geoControlWith', 'pad'); localStorage.setItem('geoIntro', '1'); } catch (e) {}
      // the made-up controller: a standard Xbox layout; the test sets its sticks (axes) and buttons
      window.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      navigator.getGamepads = () => [{ id: 'Xbox Wireless Controller (made up by the test)', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes: window.__pad.axes.slice(), buttons: window.__pad.buttons.map((x) => ({ ...x })) }]; }, site);
    await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&webgl=' + (process.env.CHROME ? '0' : '1') + (phone ? '&auto=1' : ''));
    if (!phone) await pg.click('#go');
    await pg.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.pictures > 0 && /table|globe/.test(l.mode) && (!/globe/.test(l.mode) || (l.globe && l.globe.loaded)); }, null, { timeout: 45000 }).catch(async (e) => { await shot(pg, 'did-not-start'); throw new Error('the view did not start: ' + await pg.evaluate(() => document.getElementById('msg').textContent) + (errs.length ? ': ' + errs.join('; ') : '') + ' (picture: did-not-start.png; last: ' + JSON.stringify(await pg.evaluate(() => window.geoVR && window.geoVR.last && window.geoVR.last())).slice(0, 300) + ')'); });
    if (phone) await pg.evaluate(() => window.geoVR.look(0, -20)); /* (the head held still, looking a little down) */
    await pg.waitForTimeout(2500); return { pg, errs };
  }
  const stats = (pg) => pg.evaluate(() => window.geoVR.last());
  const fresh = async (pg) => { await pg.waitForTimeout(1300); return stats(pg); }; /* (the view reports once a second) */
  const ax = (pg, i, v) => pg.evaluate(([i, v]) => { window.__pad.axes[i] = v; }, [i, v]);
  const bt = (pg, i, v) => pg.evaluate(([i, v]) => { window.__pad.buttons[i] = { pressed: v > 0.5, value: v }; }, [i, v]);
  const holdAx = async (pg, i, v, ms) => { await ax(pg, i, v); await pg.waitForTimeout(ms); await ax(pg, i, 0); };
  const holdBt = async (pg, i, v, ms) => { await bt(pg, i, v); await pg.waitForTimeout(ms); await bt(pg, i, 0); };
  const shot = (pg, name) => pg.screenshot({ path: path.join(out, name + '.png') });

  for (const phone of [true, false]) {
    const tag = phone ? 'head-still' : 'desktop', say = phone ? ' (head held still, as on the phone)' : ' (desktop: the right stick looks round)';
    // ---- the table ----
    { const { pg, errs } = await page(phone, 'st-helens'); let s = await stats(pg); await shot(pg, tag + '-table-0-start');
      const fps = s.pictures; console.log('-- table' + say + ': ' + s.backend + ', ' + fps + ' pictures a second');
      await holdBt(pg, 7, 1, 1000); s = await fresh(pg); await shot(pg, tag + '-table-1-RT-1s');
      ok(s.tableView.zoom > 1.6 && s.tableView.zoom < 3.2, 'RT held 1 s zooms the table in about twice (now ' + s.tableView.zoom.toFixed(2) + ' times)' + say);
      await holdBt(pg, 7, 1, 2500); s = await fresh(pg); await shot(pg, tag + '-table-2-RT-3s');
      ok(s.tableView.cut && s.tableView.tall < 1.5 * 0.8, 'zoomed in (' + s.tableView.zoom.toFixed(1) + ' times), the model is cut at the table\'s edges and its heights stop growing (' + s.tableView.tall + ')' + say);
      ok(s.aim === 'ground' || s.aim === 'panel', 'zoomed in, the ring is still on the ground (' + (s.aim || 'nothing') + ')' + say);
      await holdAx(pg, 0, 1, 1500); s = await fresh(pg); await shot(pg, tag + '-table-3-LS-right');
      ok(Math.abs(s.tableView.cx) + Math.abs(s.tableView.cz) > 0 && Math.abs(s.tableView.cx) <= s.tableView.lim && Math.abs(s.tableView.cz) <= s.tableView.lim, 'the left stick slides the model, no further than keeps the table covered (' + s.tableView.cx + ', ' + s.tableView.cz + ' m; limit ' + s.tableView.lim + ' m)' + say);
      await holdBt(pg, 6, 1, 4000); s = await fresh(pg); await shot(pg, tag + '-table-4-LT-4s');
      ok(s.tableView.zoom < 1, 'LT zooms back out (' + s.tableView.zoom.toFixed(2) + ' times)' + say);
      const y0 = s.tableView.yaw; await holdAx(pg, 2, 1, 1000); s = await fresh(pg); await shot(pg, tag + '-table-5-RS-right-1s');
      if (phone) ok(near(Math.abs(s.tableView.yaw - y0), 60, 25), 'the right stick held over 1 s turns the table about 60 degrees (' + (s.tableView.yaw - y0) + ')' + say);
      else ok(s.tableView.yaw === y0, 'on a desktop the right stick looks round and leaves the table where it is (' + (s.tableView.yaw - y0) + ' degrees)' + say);
      for (const k of ['Equal', 'Equal']) { await pg.keyboard.press(k); await pg.waitForTimeout(150); } s = await fresh(pg);
      ok(s.tableView.zoom > 0.7, 'the + key zooms in (' + s.tableView.zoom.toFixed(2) + ')' + say);
      ok(errs.length === 0, 'nothing threw on the table' + (errs.length ? ': ' + errs.join('; ') : '') + say); await pg.close(); }
    // ---- the Earth globe ----
    { const { pg, errs } = await page(phone, 'earth'); let s = await stats(pg); await shot(pg, tag + '-globe-0-start');
      console.log('-- globe' + say);
      ok(s.mode === 'looking at the Earth globe' && s.aim === 'globe', 'the globe opens with the ring on it (' + s.mode + ', ' + (s.aim || 'nothing') + ')' + say);
      let g0 = s.globe; await holdAx(pg, 0, 1, 1000); s = await fresh(pg); await shot(pg, tag + '-globe-1-LS-right-1s');
      let d = s.globe.spin - g0.spin; while (d > 180) d -= 360; while (d < -180) d += 360;
      ok(near(Math.abs(d), 70, 25), 'the left stick held over 1 s spins the globe about 70 degrees (' + d + ')' + say);
      g0 = s.globe; await holdAx(pg, 1, -1, 500); s = await fresh(pg);
      ok(s.globe.tilt !== g0.tilt && s.aim === 'globe', 'the left stick up tips the globe and the ring stays on it (' + g0.tilt + ' to ' + s.globe.tilt + ' degrees)' + say);
      await holdBt(pg, 7, 1, 1500); s = await fresh(pg); await shot(pg, tag + '-globe-2-RT-1.5s');
      ok(s.globe.zoom > 2 && s.aim === 'globe', 'RT zooms the globe in and the ring stays on it (' + s.globe.zoom + ' times, ring on ' + (s.aim || 'nothing') + ')' + say);
      for (let i = 0; i < 6; i++) { await pg.keyboard.press('Equal'); await pg.waitForTimeout(120); }
      await pg.waitForFunction(() => { const g = window.geoVR.last().globe, t = g && g.tiles; return t && t.asked > 0 && t.got + t.failed >= t.asked; }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300); /* (the picture once the tiles in flight have come) */
      s = await fresh(pg); await shot(pg, tag + '-globe-3-zoomed-most');
      ok(s.globe.zoom > 50 && s.aim === 'globe' && s.globe.tiles.shown > 0 && s.globe.tiles.level >= 8, 'zoomed in far (' + s.globe.zoom + ' times) the ring is still on the globe (' + (s.aim || 'nothing') + ') and the close-up map tiles are laid in front of you (' + JSON.stringify(s.globe.tiles) + ')' + say);
      await holdBt(pg, 6, 1, 3500); s = await fresh(pg); await shot(pg, tag + '-globe-4-LT');
      ok(s.globe.zoom < 1.5, 'LT zooms the globe back out (' + s.globe.zoom + ')' + say);
      ok(errs.length === 0, 'nothing threw on the globe' + (errs.length ? ': ' + errs.join('; ') : '') + say); await pg.close(); }
  }
  await b.close(); server.close();
  fs.writeFileSync(path.join(out, 'results.txt'), rows.join('\n') + '\n');
  console.log(fails ? fails + ' failed' : 'all passed'); console.log('pictures and results: ' + out); process.exit(fails ? 1 : 0);
});
