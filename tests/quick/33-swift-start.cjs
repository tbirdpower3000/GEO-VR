// (0.11.19, app 9, Brian 8 Dec: "I want the tiles", "Both, start page first") In app 9 the start page has "Draw with"
// tiles (Web page, Swift view). With Swift view chosen, Start opens the picked place in the app's Swift view instead of
// the page's viewer, and the page sends each place's aerial photo for its ground. The app is made up here: its Swift
// view answers open() once the photos have come, as if closed then. It shows the tiles appear, the choice is kept, Start
// goes to the Swift view at the picked place (the page's own viewer never starts), the photos are stitched the right way
// round and sent the start place first, and the result has its photo line; not the Swift view itself (that is Swift,
// built only on GitHub's Mac), nor a phone.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  const pg = await b.newPage({ viewport: { width: 844, height: 390 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/9' });
  pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  // the photo tiles: each a plain colour from its x and y, so where it lands can be checked
  const tile = (x, y) => { const { deflateSync } = require('zlib'); const w = 8, raw = Buffer.alloc((w * 3 + 1) * w);
    for (let r = 0; r < w; r++) for (let c = 0; c < w; c++) { const o = r * (w * 3 + 1) + 1 + c * 3; raw[o] = (x * 37) % 256; raw[o + 1] = (y * 53) % 256; raw[o + 2] = 128; }
    const crc = (buf) => { let c, k = -1; for (const v of buf) { c = (k ^ v) & 0xff; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; k = (k >>> 8) ^ c; } return (k ^ -1) >>> 0; };
    const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([l, td, cr]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(w, 4); ih[8] = 8; ih[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
  let photoTiles = 0;
  await pg.route('https://basemap.nationalmap.gov/**', (rt) => { const m = /tile\/(\d+)\/(\d+)\/(\d+)/.exec(rt.request().url()); photoTiles++;
    rt.fulfill({ status: 200, contentType: 'image/png', body: tile(+m[3], +m[2]), headers: { 'access-control-allow-origin': '*' } }); });
  await pg.addInitScript(() => {
    if (window.DeviceOrientationEvent) DeviceOrientationEvent.requestPermission = async () => 'granted'; /* (as an iPhone answers Allow, for the page's own viewer at the end) */
    try { localStorage.setItem('geoSite', 'grand-canyon'); localStorage.setItem('geoIntro', '1'); localStorage.removeItem('geoDraw'); localStorage.removeItem('geoPass'); } catch (e) {}
    const N = window.__native = { opens: [], ops: [], open: false };
    let close = null;
    window.Capacitor = { getPlatform: () => 'ios', addListener: () => ({ remove() {} }),
      nativePromise: async (pl, m, o) => {
        if (pl === 'NativeView' && m === 'available') return { metal: true, api: 9, features: ['scene', 'hooks'] };
        if (pl === 'NativeView' && m === 'open') { N.opens.push({ start: o.start, names: o.names, seeThrough: o.seeThrough, hooks: (o.hooks || []).length, lens: o.lens }); N.open = true;
          return new Promise((ok) => { close = () => { N.open = false; ok({ seconds: 12, fps: 60, target: 60, frames: 720, late: 0, worstMs: 17, gpuMs: 2, cpuMs: 1.5, pixels: '2556 x 1179', sharp: 1, triangles: 131072, heat: { nominal: 12 }, battery0: 0.5, battery1: 0.5, loads: [], errors: [], stands: 0, placeSteps: 0, recentres: 0, app: 9, api: 9, hooks: 1, hookCounts: {}, ops: N.ops.length, pageOps: N.ops.length, objects: 0, rumbles: 0, taps: 0, says: 0, messages: 0, altM: 0, groundPics: N.ops.filter((x) => x.op === 'placePic').length, lens: true, lensEye: '1186 x 1186', lensFov: [90, 90] }); }; }); }
        if (pl === 'NativeView' && m === 'scene') { if (!N.open) return { open: false }; for (const op of o.ops) N.ops.push(op); if (N.ops.filter((x) => x.op === 'placePic').length >= 3 && close) setTimeout(close, 50); return { open: true, applied: o.ops.length }; }
        if (pl === 'DeviceState') return { thermal: 'nominal', battery: 0.5, charging: 'unplugged' };
        if (pl === 'Altimeter') return { available: false };
        return {};
      } };
  });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&webgl=1&mono=1&ahead=0');
  await pg.waitForSelector('#drawWith', { timeout: 10000 }).catch(() => {});
  const tiles = await pg.evaluate(() => [...document.querySelectorAll('#drawWith [data-draw]')].map((b) => b.dataset.draw + ':' + b.getAttribute('aria-pressed')));
  ok(tiles.join() === 'web:true,swift:false', 'app 9: the start page has the Draw with tiles, Web page chosen at first (' + tiles.join() + ')');
  await pg.click('#drawWith [data-draw="swift"]');
  const kept = await pg.evaluate(() => localStorage.getItem('geoDraw'));
  await pg.waitForFunction(() => document.getElementById('site').options.length > 0, null, { timeout: 10000 });
  await pg.evaluate(() => { const s = document.getElementById('site'); s.value = 'yosemite'; s.dispatchEvent(new Event('change')); });
  await pg.click('#go');
  await pg.waitForFunction(() => !document.getElementById('nativeOut').hidden, null, { timeout: 60000 }).catch(() => {});
  const N = await pg.evaluate(() => ({ opens: window.__native.opens, pics: window.__native.ops.filter((x) => x.op === 'placePic').map((x) => ({ i: x.index, n: x.tex.length, tex: x.tex })), viewer: !!(window.geoVR && window.geoVR.last && window.geoVR.last()) }));
  const o = N.opens[0] || {};
  ok(kept === 'swift' && N.opens.length === 1 && o.names && o.names[o.start] === 'Yosemite Valley, California' && o.hooks >= 1 && o.lens === true && !o.seeThrough,
    'Start, with Swift view chosen, opens the Swift view at the picked place, with the hooks and the lens setting (' + JSON.stringify({ kept, start: o.start, place: o.names && o.names[o.start], hooks: o.hooks, lens: o.lens }) + ')');
  ok(!N.viewer && !(await pg.evaluate(() => document.getElementById('go').disabled)), 'the page\'s own viewer did not start, and Start is ready again');
  ok(N.pics.length === 3 && N.pics[0].i === o.start && N.pics.every((p) => p.n > 1000) && photoTiles === 3 * 144, 'a photo for each place is sent, the start place first, from 144 photo tiles each (' + JSON.stringify(N.pics.map((p) => [p.i, p.n])) + ', tiles ' + photoTiles + ')');
  // the start place's photo: its north-west corner tile at the top left, the south-east one at the bottom right
  const corners = await pg.evaluate(async (b64) => { const im = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
    const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const px = (x, y) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
    return { w: im.width, h: im.height, nw: px(6, 6), se: px(im.width - 6, im.height - 6) }; }, (N.pics[0] || {}).tex || '');
  const want = (x, y) => [(x * 37) % 256, (y * 53) % 256, 128], near = (a, w) => a && a.every((v, i) => Math.abs(v - w[i]) < 12);
  const sites = await pg.evaluate(async () => (await (await fetch('demo/sites/sites.json')).json()).yosemite.tiles), t = /^(\d+)\/(\d+)-(\d+)\/(\d+)-(\d+)$/.exec(sites);
  ok(corners.w === 2048 && near(corners.nw, want(+t[2] * 4, +t[4] * 4)) && near(corners.se, want(+t[3] * 4 + 3, +t[5] * 4 + 3)), 'the photo is 2048 across, north at the top and west on the left (' + JSON.stringify({ w: corners.w, nw: corners.nw, se: corners.se }) + ')');
  const txt = await pg.evaluate(() => document.querySelector('#nativeOut pre').textContent);
  const line = (/Photos on the ground: [^\n]*/.exec(txt) || [''])[0];
  ok(/Photos on the ground: 3 of 3 places \(USGS National Map/.test(line) && /Lens: fitted to the 2015 Cardboard/.test(txt), 'the result says the photos and their source, and the lens (' + line + ')');
  // Web page again: Start opens the page's own viewer as before
  await pg.click('#drawWith [data-draw="web"]'); await pg.click('#go');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 }).catch(() => {});
  const opens = await pg.evaluate(() => window.__native.opens.length), web = await pg.evaluate(() => !!(window.geoVR && window.geoVR.last && window.geoVR.last()));
  ok(opens === 1 && web, 'with Web page chosen again, Start opens the page\'s own viewer, not the Swift view');
  ok(errs.length === 0, 'nothing threw with the Draw with tiles' + (errs.length ? ': ' + errs.join('; ') : ''));
  await pg.close();
};
