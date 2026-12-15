// THE RANDOM WEARER: a made-up wearer who presses buttons, holds triggers, pushes sticks, turns the head, walks and opens
// tools at random, from the controller map (src/padmap.js), to shake out bugs no written tour thinks of. Never RB (Brian's
// is broken) and never Menu (it leaves the viewer). After every burst of moves it checks that the app is still sound:
//   - no page error was thrown
//   - pictures are still being drawn
//   - B (pressed three times) always gets back to the table: the Tools wheel shut, not flying, no drone in the air
// It runs on the fake phone (tests/sim/fake-phone.js) and plays its moves as a tour (tests/sim/tour.cjs). It shows only the
// page's side: nothing here was tried on a phone.
//   node scripts/random-wearer.cjs                      seed from today's date, 6 bursts of 15 moves (about 3 minutes)
//   node scripts/random-wearer.cjs --seed=42 --bursts=20
//   CHROME=1 node scripts/random-wearer.cjs             the installed Chrome (on Brian's PC: WebGPU on the RTX 3060)
// It writes a short list of what it found to test-output/random-wearer/seed-N.md, and the whole run as a tour,
// test-output/random-wearer/seed-N.tour, so a finding can be played again: node scripts/sim.cjs --tour=<that file>.
// It reports and does not fail (exit 0) unless --strict is given. Where jsDelivr is blocked, set THREE_DIR (and MESHOPT_DIR).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const T = require(path.join(__dirname, '..', 'tests', 'sim', 'tour.cjs'));
const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a == null ? d : a.includes('=') ? a.split('=')[1] : true; };
const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const seed = +arg('seed', today) >>> 0, bursts = Math.max(1, +arg('bursts', 6)), per = Math.max(1, +arg('moves', 15)), strict = !!arg('strict', false);
const root = path.join(__dirname, '..'), out = path.join(root, 'test-output', 'random-wearer');

// a small seeded random number maker (mulberry32): the same seed makes the same run
function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// the moves of one run, from the controller map's buttons and tools
function makeRun(map, seed, bursts, per) { const r = rng(seed);
  const pick = (xs) => xs[Math.floor(r() * xs.length)], n1 = (lo, hi) => Math.round((lo + r() * (hi - lo)) * 10) / 10;
  const names = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 6: 'LT', 7: 'RT', 8: 'View', 12: 'Up', 13: 'Down', 14: 'Left', 15: 'Right' }; /* (no RB 5, no Menu 9, no Share 17) */
  const buttons = [...new Set(map.buttons)].filter((b) => names[b]).map((b) => names[b]);
  const lines = ['# The random wearer, seed ' + seed + ': ' + bursts + ' bursts of ' + per + ' moves (scripts/random-wearer.cjs).', 'wait picture', 'expect pictures > 0 within 20'];
  for (let k = 1; k <= bursts; k++) {
    lines.push('# --- burst ' + k + ' ---');
    for (let i = 0; i < per; i++) { const x = r();
      if (x < 0.4) lines.push('press ' + pick(buttons));
      else if (x < 0.5) lines.push('hold ' + pick(['A', 'LT', 'RT', 'X']) + ' ' + n1(0.5, 2));
      else if (x < 0.65) lines.push('stick ' + pick(['lx', 'ly', 'rx', 'ry']) + ' ' + n1(-1, 1) + ' for ' + n1(0.3, 1.5));
      else if (x < 0.8) lines.push('look ' + Math.round(n1(-180, 180)) + ' ' + Math.round(n1(-70, 40)) + ' over ' + n1(0.3, 1.5));
      else if (x < 0.9) lines.push('walk ' + n1(-2, 3) + ' ' + n1(-1.5, 1.5) + ' over ' + n1(0.5, 2));
      else lines.push('tool ' + pick(map.tools)); }
    lines.push('# check: B gets back to the table, and the view still draws',
      'press B', 'wait 1', 'press B', 'wait 1', 'press B',
      'expect tools.open is false within 3', 'expect flight.on is false within 10', 'expect drone.on is false within 10',
      'expect mode has table within 20', 'expect pictures > 0 within 5');
  }
  return lines.join('\n') + '\n';
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.tif': 'image/tiff', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
const server = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root)) { s.writeHead(403); return s.end(); } const p = f.endsWith('/') ? f + 'index.html' : f;
  fs.readFile(p, (e, b) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); s.end(b); }); });
module.exports = { makeRun, rng };
if (require.main === module) server.listen(0, async () => {
  const port = server.address().port, t0 = Date.now(), chrome = !!process.env.CHROME;
  const b = await chromium.launch(chrome ? { channel: 'chrome', args: ['--enable-unsafe-webgpu'] } : {});
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }), errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await pg.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  await pg.addInitScript(() => { window.__simOpts = { script: 'none' }; });
  await pg.addInitScript({ path: path.join(root, 'tests', 'sim', 'fake-phone.js') });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1' + (chrome ? '' : '&webgl=1'));
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 60000 }).catch(() => {});
  const map = await pg.evaluate(async () => { const m = await import('/src/padmap.js');
    return { buttons: m.PAD_MAP.flatMap((p) => p.buttons || []), tools: m.TOOL_GROUPS.flatMap((g) => m.groupTools(g.id).map((t) => t.id)) }; });
  const text = makeRun(map, seed, bursts, per); fs.mkdirSync(out, { recursive: true });
  const tourFile = path.join(out, 'seed-' + seed + '.tour'); fs.writeFileSync(tourFile, text);
  console.log('The random wearer, seed ' + seed + ': ' + bursts + ' bursts of ' + per + ' moves (' + (chrome ? 'the installed Chrome' : 'Playwright\'s Chromium, WebGL') + ').');
  const steps = T.parse(text), burstOf = new Map(); /* (each move's burst, for the findings) */
  { let k = 0; text.split('\n').forEach((line, i) => { const m = /^# --- burst (\d+)/.exec(line); if (m) k = +m[1]; const st = steps.find((s) => s.n === i + 1); if (st) burstOf.set(st, k); }); }
  let res; try { res = await T.play(pg, steps, { errs, log: (r) => { if (!r.ok) console.log('FAIL line ' + r.n + ': ' + r.line + ' (' + r.note + ')'); } }); }
  catch (e) { res = { ok: false, rows: [], end: { presses: {} }, pageErrs: errs, stopped: e.message }; }
  await b.close(); server.close();
  // the findings: each failed check or move once, with how often, the first burst it happened in, and the moves before it
  const found = new Map();
  for (const r of res.rows.filter((x) => !x.ok)) { const st = steps.find((s) => s.n === r.n), key = r.line.replace(/ within \d+$/, '');
    if (!found.has(key)) { const i = steps.indexOf(st), before = steps.slice(Math.max(0, i - 6), i).map((s) => s.line).filter((l) => !/^(wait|press B|expect)/.test(l));
      found.set(key, { what: r.line, note: r.note, times: 0, burst: burstOf.get(st), line: r.n, before }); }
    found.get(key).times++; }
  const pageErrs = [...new Set(res.pageErrs || errs)];
  const md = ['# The random wearer: seed ' + seed, '', new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC, ' + bursts + ' bursts of ' + per + ' moves, ' + Math.round((Date.now() - t0) / 1000) + ' s, ' + (chrome ? 'the installed Chrome' : 'Playwright\'s Chromium (WebGL)') + '. A desktop browser with a made-up phone and controller: nothing here was tried on a phone.', '',
    'Buttons pressed: ' + JSON.stringify(res.end.presses || {}) + ' (RB ' + ((res.end.presses || {}).RB || 0) + ').', '',
    '## What it found', ''];
  if (res.stopped) md.push('- The run stopped: ' + res.stopped);
  for (const e of pageErrs) md.push('- Page error: ' + e);
  for (const f of found.values()) md.push('- **' + f.what + '** failed ' + f.times + ' time' + (f.times > 1 ? 's' : '') + ', first in burst ' + f.burst + ' (tour line ' + f.line + '): ' + f.note + (f.before.length ? '. Just before: ' + f.before.join('; ') : ''));
  if (!res.stopped && !pageErrs.length && !found.size) md.push('- Nothing: every burst ended back on the table with pictures drawn, and no page error.');
  md.push('', 'Play this run again: `node scripts/sim.cjs --tour=' + path.relative(root, tourFile).replace(/\\/g, '/') + '`');
  const mdFile = path.join(out, 'seed-' + seed + '.md'); fs.writeFileSync(mdFile, md.join('\n') + '\n');
  console.log(md.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n');
  const bad = !!(res.stopped || pageErrs.length || found.size);
  process.exit(strict && bad ? 1 : 0);
});
