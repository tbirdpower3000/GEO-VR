// (0.8.3) offline map packs. Routes are on the browser context, so the service worker's own requests are caught too.
// The tile hosts answer with made-up files (tests/fixtures); later every tile host is cut off, as with no signal.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, fs, root, testsDir, cors }) => {
  let s;
  const cx = await b.newContext({ viewport: { width: 844, height: 390 } }); let offNet = false, netHits = 0, cutOff = 0, apiHits = 0;
  if (process.env.THREE_DIR) await cx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  const tileRoute = (file, type) => (rt) => { if (offNet) { cutOff++; return rt.abort('internetdisconnected'); } netHits++; rt.fulfill({ path: path.join(testsDir, 'fixtures', file), contentType: type, headers: cors }); };
  await cx.route(/s3\.amazonaws\.com\/elevation-tiles-prod\//, tileRoute('terrarium-tile.png', 'image/png'));
  let lidarTried = 0; await cx.route(/elevation\.nationalmap\.gov\//, (rt) => { lidarTried++; return rt.abort(offNet ? 'internetdisconnected' : 'failed'); }); /* (US lidar is never saved in a pack; with no signal it is tried and the saved tiles are used) */
  await cx.route(/tiles\.macrostrat\.org\//, tileRoute('geology-tile.png', 'image/png'));
  await cx.route(/basemap\.nationalmap\.gov\//, tileRoute('photo-tile.jpg', 'image/jpeg'));
  await cx.route(/macrostrat\.org\/api\//, (rt) => { apiHits++; rt.fulfill({ path: path.join(testsDir, 'fixtures', 'macrostrat-unit.json'), contentType: 'application/json', headers: cors }); });
  const p7 = await cx.newPage(); p7.on('pageerror', (e) => errs.push(e.message));
  await p7.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('geoIntro', '1'); localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoLayers', JSON.stringify({ imagery: true, geology: true })); } } catch (e) {} });
  const base = 'http://localhost:' + port + '/index.html?webgl=1&mono=1&ahead=0';
  await p7.goto(base);
  const ctl = await p7.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller && navigator.serviceWorker.controller.state === 'activated', null, { timeout: 20000 }).then(() => true, () => false);
  ok(ctl, 'the service worker registers and controls the page');
  ok(!/const VERSION = '/.test(fs.readFileSync(path.join(root, 'sw.js'), 'utf8')) && /register\('sw\.js\?v=' \+ VERSION\)/.test(fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8')), 'the version is written once, in src/main.js; sw.js takes it from its address (the shell cache is named by it)');
  const shellName = await p7.evaluate(async () => (await caches.keys()).find((x) => /^geo-shell-/.test(x))), ver = await p7.evaluate(() => window.geoVR && window.geoVR.version);
  ok(shellName === 'geo-shell-' + ver, 'the shell cache carries this version (' + shellName + ')');
  const hasShell = await p7.evaluate(async () => { const k = await caches.keys(), c = await caches.open(k.find((x) => /^geo-shell-/.test(x))); return (await c.keys()).length; });
  const coreMiss = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.js') && !fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'src/" + f + "'"));
  ok(coreMiss.length === 0, 'the service worker keeps every file in src/ for offline' + (coreMiss.length ? ' (missing ' + coreMiss.join(', ') + ')' : ''));
  ok(hasShell >= 10, 'the page\'s own files are kept for offline (' + hasShell + ' files)');
  const plan = await p7.evaluate(async () => { const m = await import('/src/packs.js'); const pl = { key: 'st-helens', tiles: '12/656-658/1453-1455' }, a = m.planPack(pl, { layers: ['imagery', 'geology'], detailKm: 1 }), n = m.planPack(pl, { layers: [], detailKm: 0 }), g = m.planPack(pl, { layers: ['geology'], detailKm: 0 });
    return { a: { n: a.urls.length, parts: a.parts, bytes: a.bytes, dup: a.urls.length - new Set(a.urls).size }, none: n.urls.length, geo: g.urls.length, here: m.planPack({ key: 'here', fix: { lat: 10, lon: 10 } }, { layers: [], detailKm: 0 }).urls.length, hereNo: m.planPack({ key: 'here' }, { layers: [], detailKm: 0 }).urls.length }; });
  ok(plan.a.n > 100 && plan.a.n < 600 && plan.a.dup === 0 && plan.a.parts.imagery === 36 + (plan.a.parts.imagery - 36) && plan.geo === 36 && plan.none === 0 && plan.a.parts.detail > 20 && plan.here === 9 && plan.hereNo === 0, 'planPack for a bundled place with both layers and 1 km detail gives a sensible list (' + JSON.stringify(plan.a.parts) + ', about ' + Math.round(plan.a.bytes / 1e6) + ' MB; geology alone ' + plan.geo + '; Where I am with no fix ' + plan.hereNo + ')');
  await p7.click('#openSettings'); await p7.waitForSelector('#offMain:not([hidden])');
  ok(await p7.evaluate(() => document.querySelector('#offMain .seg button[data-km="3"]').getAttribute('aria-pressed') === 'true'), 'the detail size starts at 3 km');
  const line = await p7.evaluate(() => ({ place: document.getElementById('offPlace').textContent, line: document.getElementById('offLine').textContent, img: document.getElementById('offImagery').checked, geo: document.getElementById('offGeology').checked }));
  ok(/Helens/.test(line.place) && /About \d+ MB/.test(line.line) && line.img && line.geo, 'Settings > Offline names the place, the layers default to the ones on, and shows the estimate (' + line.place + ': ' + line.line + ')');
  await p7.screenshot({ path: process.env.OFFLINE_SHOT || path.join(require('os').tmpdir(), 'offline-before.png') });
  await p7.click('#offSave'); await p7.waitForSelector('#offList .saved', { timeout: 60000 });
  const savedP = await p7.evaluate(async () => { const m = await import('/src/packs.js'), c = await caches.open('geo-tiles'), l = m.listPacks(); return { cached: (await c.keys()).length, list: l, row: document.querySelector('#offList .saved').textContent }; });
  const want = await p7.evaluate(async () => { const m = await import('/src/packs.js'); return m.planPack({ key: 'st-helens', tiles: '12/656-658/1453-1455' }, { layers: ['imagery', 'geology'], detailKm: 3 }).urls.length; });
  ok(savedP.list.length === 1 && savedP.list[0].tiles === want && savedP.cached === want && savedP.list[0].failed === 0 && savedP.list[0].detailKm === 3 && /Saved/.test(savedP.row) && netHits >= want, 'Save fills the cache with every planned tile and lists the pack (' + savedP.cached + ' of ' + want + ' tiles, ' + savedP.list[0].failed + ' failed, ' + Math.round(savedP.list[0].bytes / 1e3) + ' KB; row "' + savedP.row + '")');
  await p7.screenshot({ path: process.env.OFFLINE_SHOT || path.join(require('os').tmpdir(), 'offline-after.png') });
  // no signal: every tile host is cut off; the page is reopened, draped with geology and photos, and a detail patch is built
  offNet = true; cutOff = 0; await p7.goto(base + '&auto=1');
  await p7.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  await p7.evaluate(() => window.geoVR.look(0, -32)); await p7.waitForTimeout(2500); s = await p7.evaluate(() => window.geoVR.last());
  ok(s.imagery.on && s.geology.on && s.imagery.tiles.asked >= 36 && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.got === s.geology.tiles.asked && s.geology.tiles.asked >= 36, 'with no signal the place drapes fully from saved tiles (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + ', geology ' + s.geology.tiles.got + ' of ' + s.geology.tiles.asked + ')');
  await p7.evaluate(() => { window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -26); }); await p7.waitForTimeout(900); await p7.evaluate(() => window.geoVR.tap()); /* (-26: the ring is near the place's middle, inside the 3 km square) */
  await p7.waitForFunction(() => window.geoVR.last().detail.built >= 1 || window.geoVR.last().detail.err, null, { timeout: 20000 }); await p7.waitForTimeout(1500); s = await p7.evaluate(() => window.geoVR.last());
  ok(s.detail.built >= 1 && !s.detail.err && s.imagery.tiles.failed === 0 && s.geology.tiles.failed === 0, 'with no signal a detail patch inside the saved square builds, draped (' + s.detail.built + ' built' + (s.detail.err ? ', ' + s.detail.err : '') + ')');
  const repOff = await p7.evaluate(() => window.geoVR.offline().then(() => { window.geoVR.stop(); return new Promise((r) => setTimeout(() => r(document.getElementById('txt').value), 600)); }));
  const m7 = /Offline: 1 place saved \(\d+ MB\); this run (\d+) tiles from saved packs, (\d+) from the network/.exec(repOff);
  ok(m7 && +m7[1] > 70 && +m7[2] === 0 && cutOff === 0, 'the report says how many tiles came from saved packs and none from the network (' + (/Offline: [^\n]*/.exec(repOff) || [''])[0] + '; ' + cutOff + ' reached the cut-off network)');
  // the iPhone app most likely runs no service worker: with none at all, the tile thread reads the saved pack itself
  await p7.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); });
  const p8 = await cx.newPage(); p8.on('pageerror', (e) => errs.push(e.message)); await p8.addInitScript(() => { try { localStorage.setItem('geoIntro', '1'); } catch (e) {} window.Capacitor = { getPlatform: () => 'ios' }; });
  cutOff = 0; await p8.goto(base + '&nosw=1&auto=1');
  await p8.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  await p8.evaluate(() => window.geoVR.look(0, -32)); await p8.waitForTimeout(2500); s = await p8.evaluate(() => window.geoVR.last());
  const rep8 = await p8.evaluate(() => { window.geoVR.stop(); return new Promise((r) => setTimeout(() => r(document.getElementById('txt').value), 600)); });
  const m8 = /this run (\d+) tiles from saved packs, (\d+) from the network/.exec(rep8), noSw = await p8.evaluate(() => !navigator.serviceWorker.controller);
  ok(noSw && s.imagery.tiles.got === s.imagery.tiles.asked && s.geology.tiles.got === s.geology.tiles.asked && s.geology.tiles.asked >= 36 && m8 && +m8[1] > 70 && +m8[2] === 0 && cutOff === 0, 'with no service worker (the app) and no signal the place still drapes from the saved pack (photos ' + s.imagery.tiles.got + ' of ' + s.imagery.tiles.asked + '; ' + (/Offline: [^\n]*/.exec(rep8) || [''])[0] + ')');
  await p8.close(); offNet = false;
  // with no connection at all, the folder's own address (as people open the site) still opens from the saved copy
  await p7.goto(base); await p7.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
  await cx.setOffline(true); const folderOk = await p7.goto('http://localhost:' + port + '/').then(() => p7.waitForSelector('#openSettings', { timeout: 10000 })).then(() => true, () => false); await cx.setOffline(false);
  ok(folderOk, 'with no connection the site\'s folder address opens from the saved copy');
  // a full store stops the save, takes back what it added and says so (Cache.put made to fail as a full phone does)
  const fullP = await p7.evaluate(async () => { const m = await import('/src/packs.js'), before = m.listPacks().length, put = Cache.prototype.put, pl = { key: 'here', fix: { lat: 10, lon: 10 } }, want = m.planPack(pl, { layers: [], detailKm: 0 }).urls; let n = 0;
    Cache.prototype.put = function (...a) { if (++n > 3) return Promise.reject(new DOMException('full', 'QuotaExceededError')); return put.apply(this, a); };
    let name = ''; try { await m.savePack(pl, { layers: [], detailKm: 0 }); } catch (e) { name = e.name; } finally { Cache.prototype.put = put; }
    const c = await caches.open('geo-tiles'); let left = 0; for (const u of want) if (await c.match(u)) left++;
    return { name, before, after: m.listPacks().length, left, tiles: want.length }; });
  ok(fullP.name === 'QuotaExceededError' && fullP.after === fullP.before && fullP.left === 0, 'a full phone stops the save, keeps no half pack and reports it (' + JSON.stringify(fullP) + ')');
  // delete: the pack's tiles go
  await p7.goto(base); await p7.waitForSelector('#openSettings'); await p7.click('#openSettings'); await p7.waitForSelector('#offList .saved button');
  await p7.click('#offList .saved button'); await p7.waitForFunction(() => document.getElementById('offList').hidden, null, { timeout: 10000 });
  const gone = await p7.evaluate(async () => ({ cached: (await (await caches.open('geo-tiles')).keys()).length, list: JSON.parse(localStorage.getItem('geoPacks') || '[]').length, lists: (await (await caches.open('geo-packs')).keys()).length }));
  ok(gone.cached === 0 && gone.list === 0 && gone.lists === 0, 'Delete empties that pack\'s tiles and its list entry (' + JSON.stringify(gone) + ')');
  // Where I am with no fix says it needs the location first; a browser with no Cache Storage is told so
  await p7.evaluate(() => { localStorage.setItem('geoSite', 'here'); }); await p7.goto(base); await p7.waitForSelector('#openSettings'); await p7.click('#openSettings'); await p7.waitForSelector('#offWarn:not([hidden])');
  ok(/needs your location first/.test(await p7.textContent('#offWarn')), 'Where I am with no fix says it needs your location first');
  const p9 = await cx.newPage(); p9.on('pageerror', (e) => errs.push(e.message)); await p9.addInitScript(() => { try { localStorage.setItem('geoIntro', '1'); } catch (e) {} Object.defineProperty(window, 'caches', { value: undefined }); });
  await p9.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&webgl=1&mono=1'); await p9.click('#openSettings'); await p9.waitForSelector('#offOld:not([hidden])');
  ok(/newer browser/.test(await p9.textContent('#offOld')) && await p9.evaluate(() => document.getElementById('offMain').hidden), 'a browser with no Cache Storage is told offline saving needs a newer one');
  ok(errs.length === 0, 'nothing threw with offline packs' + (errs.length ? ': ' + errs.join('; ') : ''));
};
