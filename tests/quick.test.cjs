// The quick check, in a desktop browser (Playwright's Chromium, drawn with WebGL 2): the page starts with the made-up
// head, the terrain is built, pictures are drawn, a pick on the model stands you at full size, the places show at your
// feet, and nothing throws; then, with a made-up GPS position, Where I am fetches its tiles and stands you there. It does not show that anything works on a phone.
// The geology layer is checked with made-up Macrostrat tiles and answer (tests/fixtures; make-geology.py makes them).
//   node tests/quick.test.cjs
// Where jsDelivr cannot be reached, set THREE_DIR to a folder holding three@0.178.0 (its package folder), and
// MESHOPT_DIR to one holding meshoptimizer@1.3.0 (its package folder).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const window_v = (rep) => (/^GEO-VR (\d+\.\d+\.\d+)/.exec(rep) || [])[1];
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.tif': 'image/tiff', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
// (0.7.2) the National Weather Service, made up: never the real service, so the checks need no network
// mode: 'alert' (one alert and a reading), 'outside' (404, as outside the US) or 'down' (no answer)
const nwsAsked = [];
async function nws(pg, mode) { await pg.route(/api\.weather\.gov\//, (rt) => { const u = rt.request().url(); nwsAsked.push(u);
  if (mode === 'down') return rt.abort('internetdisconnected');
  if (mode === 'outside') return rt.fulfill({ status: 404, contentType: 'application/geo+json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"title":"Data Unavailable For Requested Point"}' });
  const body = /\/points\//.test(u) ? { properties: { observationStations: 'https://api.weather.gov/gridpoints/TST/1,1/stations' } }
    : /\/stations$/.test(u) ? { features: [{ properties: { stationIdentifier: 'TST1' } }] }
    : /observations\/latest/.test(u) ? { properties: { temperature: { value: 4, unitCode: 'wmoUnit:degC' }, textDescription: 'Light Rain', windSpeed: { value: 16 }, windGust: { value: null }, timestamp: new Date(Date.now() - 20 * 60000).toISOString() } }
    : { features: [{ properties: { event: 'Winter Storm Warning', severity: 'Severe', status: 'Actual', areaDesc: 'Test County', ends: new Date(Date.now() + 6 * 3600000).toISOString() } }] };
  rt.fulfill({ contentType: 'application/geo+json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) }); }); }
let fails = 0, slow = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
// (0.11.9, Brian 8 Dec: "can we make the checks lighter") a line that only measures pace (how far, how soon). GitHub's
// machines draw with a software stand-in at under 2 pictures a second, so there such a line only reports (SLOW) and
// does not fail the run; on a computer (no CI) it counts like any other. Real speed is measured on the PC bench.
const pace = (c, what) => { if (c || !process.env.CI) return ok(c, what); console.log('SLOW ' + what + ' (pace only: reported, not failed, on GitHub)'); slow++; };
const cors = { 'Access-Control-Allow-Origin': '*' }; /* (the made-up map and rock services answer any page) */
// The parts, in tests/quick/: each is one feature's checks, run in the order of their numbers. The first three share the
// first page (p); the others open their own. A part that throws fails once and the rest still run. A new feature's
// checks go in a new part (the next free number), so two pull requests rarely change the same file.
const PARTS = fs.readdirSync(path.join(__dirname, 'quick')).filter((f) => /^\d\d-.*\.cjs$/.test(f)).sort();
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null; /* (ONLY=geology,quakes runs just those parts, after the first page is up) */
// (0.11.9) SHARD=k/n runs every n-th part from the 5th on (k counts from 1), so GitHub can run the quick check as n jobs
// side by side; the first page's parts (02 to 04) run in every shard, the Node-only parts (00, 01) in the first.
const SHARD = /^(\d+)\/(\d+)$/.exec(process.env.SHARD || ''), inShard = (f, i) => !SHARD || /^0[2-4]-/.test(f) || (/^0[01]-/.test(f) ? SHARD[1] === '1' : (i % +SHARD[2]) + 1 === +SHARD[1]);
server.listen(0, async () => {
  const port = server.address().port, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 844, height: 390 } });
  if (process.env.THREE_DIR) await p.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await p.addInitScript(() => { try { localStorage.setItem('geoControlWith', 'hands'); } catch (e) {} }); /* (hands chosen outright, not only through ?fakehand=1) */
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await nws(p, 'down');
  const firstPart = !SHARD || SHARD[1] === '1'; /* (parts 02 to 04 run in every third: a check that needs only one go runs in the first) */
  const t = { b, p, port, ok, pace, firstPart, errs, path, fs, root, testsDir: __dirname, nws, nwsAsked, cors, window_v, failsNow: () => fails };
  for (const [i, f] of PARTS.entries()) { if (ONLY && !ONLY.some((o) => f.includes(o)) && !/^0[2-4]-/.test(f)) continue; if (!inShard(f, i)) continue;
    try { await require(path.join(__dirname, 'quick', f))(t); } catch (e) { ok(false, f + ' ran to its end: ' + e.message); } }
  await b.close(); server.close(); console.log((fails ? fails + ' failed' : 'all passed') + (slow ? ' (' + slow + ' pace lines slow on this machine: reported only)' : '')); process.exit(fails ? 1 : 0);
});
