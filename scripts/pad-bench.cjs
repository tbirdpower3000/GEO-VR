// (0.11.19) The controller bench: a made-up Xbox controller drives the app through walking, the Tools wheel, Where I am
// and jet flight, and looks for clashes (Brian, 8 Dec: "lets have a virtual controller test on my pc", "lets test for
// conflicts and have it use our controller map"). Every button and every tool comes from src/padmap.js (PAD_MAP, TOOLS,
// TOOL_GROUPS), never typed in here, so the bench follows the map when it changes. It checks:
//   the map: one job per button, nothing on RB or Share, Y is Where I am;
//   each mode (table, standing, the wheel, jet flight): each button sends only its own job, free buttons do nothing;
//   the wheel: LB opens the groups, the D-pad and both sticks point, A opens a group and uses a tool, B goes back, then
//     closes, LB closes, X / Y / View do nothing while it is open; every tool is reached and used by the controller
//     alone (and which ones the D-pad alone can reach);
//   walking with the left stick, Y to Where I am (a made-up GPS spot at Mount St. Helens), jet flight on RT and the
//     left stick, and B to land; and that RB is never needed.
// A press that ends a flight or changes the place mid-flight is listed as a clash. Printed: each line, the speeds, the
// clashes. It is not a phone measurement.
//   node scripts/pad-bench.cjs                 Playwright's Chromium, WebGL 2 (a software stand-in), made-up tiles
//   node scripts/pad-bench.cjs --chrome        the installed Chrome with WebGPU (the RTX 3060 on the PC), live maps
//   node scripts/pad-bench.cjs --chrome --fixtures   the installed Chrome, made-up tiles (no network)
//   --out shots   saves a picture at each stage
// Where jsDelivr cannot be reached, set THREE_DIR (and MESHOPT_DIR) as for the quick check.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), fx = path.join(root, 'tests', 'fixtures');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CHROME = process.argv.includes('--chrome'), FIX = !CHROME || process.argv.includes('--fixtures'), OUT = arg('out', '');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream', '.tif': 'image/tiff', '.glb': 'model/gltf-binary' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root)) { r.writeHead(403); r.end(); return; }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const cors = { 'Access-Control-Allow-Origin': '*' };
let fails = 0; const clashes = []; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the map itself (read the way tests/corrections.test.cjs reads it) ----
const MAP = new Function(fs.readFileSync(path.join(root, 'src/padmap.js'), 'utf8').replace(/export const /g, 'const ') + '; return { PAD_MAP, TOOLS, PAD_NAMES, TOOL_GROUPS: typeof TOOL_GROUPS === "undefined" ? null : TOOL_GROUPS, groupTools: typeof groupTools === "undefined" ? null : groupTools };')();
const { PAD_MAP, TOOLS, PAD_NAMES } = MAP;
const GROUPS = MAP.TOOL_GROUPS ? MAP.TOOL_GROUPS.map((g) => ({ id: g.id, name: g.name, tools: MAP.groupTools(g.id).map((t) => t.id) })) : [{ id: 'all', name: 'Tools', tools: TOOLS.map((t) => t.id) }];
const B = (act) => (PAD_MAP.find((p) => p.act === act) || {}).buttons || [], AX = (act) => (PAD_MAP.find((p) => p.act === act) || {}).axes || [];
const A = B('pick')[0], BACK = B('back')[0], LB = B('tools')[0], DPAD = B('step'); /* (D-pad: up, down, left, right) */
{ const owner = {}; for (const p of PAD_MAP) for (const b of p.buttons || []) { if (owner[b]) clashes.push('map: button ' + PAD_NAMES[b] + ' is ' + owner[b] + ' and ' + p.act); owner[b] = p.act; }
  ok(!clashes.length, 'map: one job per button (' + PAD_MAP.length + ' jobs on ' + Object.keys(owner).length + ' buttons)');
  ok(!owner[5] && !owner[17], 'map: nothing on RB (5) or Share (17)');
  ok(owner[3] === 'here', 'map: Y is Where I am (' + owner[3] + ')');
  const onPages = GROUPS.flatMap((g) => g.tools); ok(TOOLS.every((t) => onPages.filter((x) => x === t.id).length === 1), 'map: every tool is on exactly one page of the wheel (' + GROUPS.map((g) => g.name + ' ' + g.tools.length).join(', ') + ')');
  console.log('     free buttons: ' + Object.keys(PAD_NAMES).filter((b) => !owner[b]).map((b) => PAD_NAMES[b]).join(', ')); }
const FREE = Object.keys(PAD_NAMES).map(Number).filter((b) => !PAD_MAP.some((p) => (p.buttons || []).includes(b)));

server.listen(0, async () => {
  const port = server.address().port;
  const b = await chromium.launch(CHROME ? { channel: 'chrome', headless: false, args: ['--enable-unsafe-webgpu', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, geolocation: { latitude: 46.2, longitude: -122.2, accuracy: 5 } }); /* (the checks' made-up spot at Mount St. Helens) */
  await ctx.grantPermissions(['geolocation', 'accelerometer', 'gyroscope', 'magnetometer']).catch(() => {}); /* (without the motion ones the installed Chrome asks, and the start waits) */
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  if (process.env.MESHOPT_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/meshoptimizer@1\.3\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.MESHOPT_DIR, rt.request().url().split('meshoptimizer@1.3.0/')[1]), contentType: 'text/javascript' }));
  if (FIX) {
    await ctx.route(/api\.weather\.gov|earthquake\.usgs\.gov|macrostrat|overpass|mail\.ru/, (rt) => rt.abort('internetdisconnected'));
    await ctx.route(/elevation-tiles-prod\/terrarium\//, (rt) => rt.fulfill({ path: path.join(fx, 'terrarium-tile.png'), contentType: 'image/png', headers: cors }));
    await ctx.route(/basemap\.nationalmap\.gov\//, (rt) => rt.fulfill({ path: path.join(fx, 'photo-tile.jpg'), contentType: 'image/jpeg', headers: cors }));
    await ctx.route(/3DEPElevation\/ImageServer\/exportImage/, (rt) => rt.fulfill({ path: path.join(fx, '3dep-tile.tif'), contentType: 'image/tiff', headers: cors }));
  }
  const pg = await ctx.newPage(); const errs = []; let lastTap = 'the start', tapN = 0;
  pg.on('pageerror', (e) => errs.push('[after ' + lastTap + '] ' + e.message.slice(0, 80) + ' | ' + String(e.stack || '').split('\n').slice(1, 4).map((x) => x.trim()).join(' < ').slice(0, 300)));
  await pg.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControlWith', 'pad'); localStorage.setItem('geoIntro', '1'); } catch (e) {}
    window.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [{ id: 'Xbox Wireless Controller (made up by the bench)', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes: window.__pad.axes.slice(), buttons: window.__pad.buttons.map((x) => ({ ...x })) }];
    // what the page tells the view: commands, picks, the button card, map layers (not the head, sticks or triggers)
    window.__msgs = []; const pm = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, t) { try { if (m && typeof m === 'object') {
      if (m.cmd) window.__msgs.push('cmd:' + m.cmd + (m.arg != null ? '=' + m.arg : '')); else if (m.tools) window.__msgs.push('wheel');
      else if (m.tap) window.__msgs.push('tap'); else if (m.padCard) window.__msgs.push('card'); else if (m.layers) window.__msgs.push('layers:' + (m.layers.gravity ? 'gravity' : m.layers.geoid ? 'geoid' : 'off')); } } catch (e) {} return pm.call(this, m, t); }; });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&mono=1' + (CHROME ? '' : '&webgl=1&photos=0'));
  await pg.click('#go');
  await pg.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.pictures > 0; }, null, { timeout: 60000 });
  await pg.evaluate(() => window.geoVR.look(0, -20)); await wait(2500);
  const st = () => pg.evaluate(() => window.geoVR.last()), fresh = async () => { await wait(1300); return st(); };
  const W = () => pg.evaluate(() => (window.geoVR.tools ? window.geoVR.tools() : null)); /* (the wheel: open, level, group, sel, items) */
  const ax = (i, v) => pg.evaluate(([i, v]) => { window.__pad.axes[i] = v; }, [i, v]);
  const bt = (i, v) => pg.evaluate(([i, v]) => { window.__pad.buttons[i] = { pressed: v > 0.5, value: v }; }, [i, v]);
  const msgs = () => pg.evaluate(() => window.__msgs.splice(0));
  const tap = async (i) => { const s0 = await st(); lastTap = '#' + (++tapN) + ' ' + PAD_NAMES[i] + ' ' + s0.mode + (s0.flight && s0.flight.on ? ', flying' : ''); await msgs(); await bt(i, 1); await wait(120); await bt(i, 0); await wait(350); return msgs(); };
  const holdAx = async (i, v, ms) => { await ax(i, v); await wait(ms); await ax(i, 0); };
  const point = async (stick, q, n) => { const an = -Math.PI / 2 + (q * 2 * Math.PI) / n, [i, j] = AX(stick); /* (the wheel's places: the first at the top, then clockwise) */
    await ax(i, Math.cos(an)); await ax(j, Math.sin(an)); await wait(250); await ax(i, 0); await ax(j, 0); await wait(200); return W(); };
  const shot = (n) => (OUT ? (fs.mkdirSync(OUT, { recursive: true }), pg.screenshot({ path: path.join(OUT, n + '.png') })) : null);
  const speeds = []; const speed = async (what) => { const s = await st(); speeds.push(what + ' ' + s.pictures + '/s, ' + s.late + ' late, worst ' + Math.round(s.worst) + ' ms'); return s; };
  const toTable = async () => { for (let k = 0; k < 4; k++) { const w = await W(); if (w && w.open) { await tap(BACK); continue; } const s = await st(); if (/table/.test(s.mode) && !(s.flight && s.flight.on) && !(s.drone && s.drone.on)) return; await tap(BACK); await wait(1500); } };
  // to a tool: LB, point at its group with the left stick, A, point at the tool, A
  const useTool = async (id) => { const gi = GROUPS.findIndex((g) => g.tools.includes(id)), g = GROUPS[gi], ti = g.tools.indexOf(id);
    await tap(LB); let w = await W(); if (w.sel !== gi) w = await point('walk', gi, GROUPS.length); await tap(A); w = await W(); if (w.sel !== ti) w = await point('walk', ti, g.tools.length);
    const at = w && w.level === 'tools' && w.group === g.id && w.items[w.sel] === id; const m = await tap(A); await wait(600); return { at, m: m.concat(await msgs()) }; };
  let s = await st(); console.log('-- ' + s.backend + ', ' + s.pictures + ' pictures a second, ' + s.mode);

  // ---- the table: each button sends only its own job ----
  const expect = { pick: /^tap$/, back: /^cmd:table$/, detail: /^cmd:detail/, here: /^cmd:here$/, card: /^card$/ };
  for (const [act, re] of Object.entries(expect)) for (const btn of B(act)) { await toTable(); const m = await tap(btn); if (act === 'card') await tap(btn);
    const good = m.length > 0 && m.every((x) => re.test(x)); if (!good) clashes.push('table: ' + PAD_NAMES[btn] + ' sent ' + JSON.stringify(m));
    ok(good, 'table: ' + PAD_NAMES[btn] + ' (' + act + ') sends only its job ' + JSON.stringify(m)); }
  { await toTable(); const m = await tap(LB), w = await W(); ok(m.every((x) => x === 'wheel') && w.open && w.level === 'groups', 'table: LB opens the wheel on its groups, nothing else (' + JSON.stringify(w) + ')'); await tap(BACK); }
  { await toTable(); const m1 = await tap(DPAD[2]), m2 = await tap(DPAD[3]); ok(m1.join() === 'cmd:turnLeft' && m2.join() === 'cmd:turnRight', 'table: D-pad left/right turn (' + m1 + ' / ' + m2 + ')');
    const m3 = await tap(DPAD[1]), m4 = await tap(DPAD[0]); ok(/^cmd:site=/.test(m3.join()) && /^cmd:site=/.test(m4.join()), 'table: D-pad down/up step places (' + m3 + ' / ' + m4 + ')'); await wait(2500); }
  for (const btn of FREE) { const m = await tap(btn); if (m.length) clashes.push('table: free button ' + PAD_NAMES[btn] + ' sent ' + JSON.stringify(m)); ok(m.length === 0, 'table: free button ' + PAD_NAMES[btn] + ' does nothing ' + JSON.stringify(m)); }

  // ---- walking: the left stick slides the table, then walks you ----
  await toTable(); s = await st(); const t0 = s.tableView; await holdAx(AX('walk')[0], 1, 1200); await holdAx(AX('walk')[1], -1, 1200); s = await fresh(); await shot('1-table-slid');
  ok(s.tableView.cx !== t0.cx || s.tableView.cz !== t0.cz, 'left stick slides the model on the table (' + t0.cx + ',' + t0.cz + ' to ' + s.tableView.cx + ',' + s.tableView.cz + ' m)');
  await tap(A); await pg.waitForFunction(() => /standing/.test(window.geoVR.last().mode), null, { timeout: 15000 }).catch(() => {}); s = await fresh(); await shot('2-standing');
  ok(/standing/.test(s.mode), 'A on the ground stands you there (' + s.mode + ')');
  const sp0 = s.spot; await holdAx(AX('walk')[1], -1, 3000); s = await fresh(); await speed('standing walk'); await shot('3-walked');
  ok(Math.hypot(s.spot.x - sp0.x, s.spot.z - sp0.z) > 0, 'left stick walks while standing (' + JSON.stringify(sp0) + ' to ' + JSON.stringify(s.spot) + ')');
  for (const [act, re] of [['here', /^cmd:here$/], ['detail', /^cmd:detail/]]) { const m = await tap(B(act)[0]); ok(m.length && m.every((x) => re.test(x)), 'standing: ' + PAD_NAMES[B(act)[0]] + ' sends only ' + act + ' ' + JSON.stringify(m)); }
  await toTable();

  // ---- the wheel: point, open, go back, close; other buttons quiet ----
  if (!(await W())) { ok(false, 'the page shows the wheel to the checks (geoVR.tools)'); }
  else {
    await tap(LB); let w = await W(); await shot('4-wheel-groups');
    const pts = []; for (const [k, dp] of DPAD.entries()) { await tap(dp); pts.push([PAD_NAMES[dp], (await W()).sel]); }
    ok(new Set(pts.map((p) => p[1])).size >= Math.min(4, GROUPS.length), 'groups: the D-pad points at different groups ' + JSON.stringify(pts));
    let stickOk = true; for (const stick of ['walk', 'turn']) for (let q = 0; q < GROUPS.length; q++) { w = await point(stick, q, GROUPS.length); if (w.sel !== q) stickOk = false; }
    ok(stickOk, 'groups: both sticks point at every group');
    const sp1 = (await st()).spot; await holdAx(AX('walk')[1], -1, 800); const sp2 = (await fresh()).spot; ok(sp1.x === sp2.x && sp1.z === sp2.z, 'the left stick does not walk you while the wheel is open');
    for (const act of ['detail', 'here', 'card']) for (const btn of B(act)) { const m = await tap(btn); const quiet = m.every((x) => x === 'wheel'); if (!quiet) clashes.push('wheel: ' + PAD_NAMES[btn] + ' sent ' + JSON.stringify(m)); ok(quiet, 'wheel: ' + PAD_NAMES[btn] + ' (' + act + ') does nothing while it is open ' + JSON.stringify(m)); }
    for (const btn of FREE) { const m = await tap(btn); ok(m.length === 0 && (await W()).open, 'wheel: free button ' + PAD_NAMES[btn] + ' does nothing ' + JSON.stringify(m)); }
    w = await point('walk', 1 % GROUPS.length, GROUPS.length); await tap(A); w = await W(); await shot('5-wheel-group');
    ok(w.open && w.level === 'tools' && w.group === GROUPS[1 % GROUPS.length].id, 'A opens the group pointed at (' + JSON.stringify(w) + ')');
    const tp = []; for (const dp of DPAD) { await tap(dp); tp.push((await W()).sel); }
    ok(new Set(tp).size > 1, 'in a group the D-pad points at its tools ' + JSON.stringify(tp));
    let m = await tap(BACK); w = await W(); ok(w.open && w.level === 'groups' && m.every((x) => x === 'wheel'), 'B goes back to the groups, nothing used (' + JSON.stringify(w) + ')');
    m = await tap(BACK); w = await W(); ok(!w.open && m.every((x) => x === 'wheel'), 'B on the groups closes the wheel');
    await tap(LB); await tap(A); m = await tap(LB); w = await W(); ok(!w.open && m.every((x) => x === 'wheel'), 'LB closes the wheel from inside a group');
    // the D-pad alone: which tools can it reach (four ways to point on a wheel of more than four)
    const dOnly = [];
    for (const [gi, g] of GROUPS.entries()) { await tap(LB); for (const dp of DPAD) { await tap(dp); if ((await W()).sel === gi) break; }
      if ((await W()).sel !== gi) { dOnly.push(...g.tools.map((id) => id + ' (group)')); await tap(BACK); continue; }
      await tap(A); const seen = new Set([(await W()).sel]); for (const dp of DPAD) { await tap(dp); seen.add((await W()).sel); }
      g.tools.forEach((id, i) => { if (!seen.has(i)) dOnly.push(id); }); await tap(BACK); await tap(BACK); }
    if (dOnly.length) clashes.push('D-pad alone cannot reach: ' + dOnly.join(', ') + ' (a stick can)');
    console.log('     D-pad alone reaches ' + (TOOLS.length - dOnly.length) + ' of ' + TOOLS.length + ' tools' + (dOnly.length ? '; not: ' + dOnly.join(', ') : ''));
  }

  // ---- every tool, by the controller alone: LB, point at its group, A, point at it, A ----
  const reached = [];
  for (const t of TOOLS) { await toTable(); const { at, m } = await useTool(t.id);
    const want = t.id === 'note' ? /^cmd:note/ : t.id === 'atlas' ? /^layers:gravity/ : new RegExp('^cmd:' + t.cmd + '\\b');
    const got = at && m.some((x) => want.test(x)); if (got) reached.push(t.id);
    ok(got, 'tool: ' + t.name + ' reached and used (' + JSON.stringify(m.filter((x) => x !== 'wheel')) + ')');
    if (t.id === 'atlas') await pg.evaluate(() => { const L = window.geoVR.LAYERS; L.gravity = L.geoid = false; window.geoVR.send({ layers: { ...L } }); }); /* (the gravity map back off) */
    await wait(t.id === 'jet' || t.id === 'drone' ? 2300 : 800); await tap(BACK); await wait(1200); await toTable(); }

  // ---- Y: Where I am ----
  await toTable(); let m = await tap(B('here')[0]); await pg.waitForFunction(() => window.geoVR.last().siteKey === 'here', null, { timeout: 25000 }).catch(() => {}); s = await fresh(); await shot('6-where-i-am'); await speed('where I am');
  ok(m.includes('cmd:here') && s.siteKey === 'here', 'Y goes to Where I am (' + s.siteKey + ', ' + s.mode + ')');

  // ---- jet flight: from the wheel, fly on RT and the left stick, then each other button from a fresh flight ----
  const startJet = async () => { await toTable(); await useTool('jet'); await pg.waitForFunction(() => { const f = window.geoVR.last().flight; return f && f.on; }, null, { timeout: 20000 }).catch(() => {}); };
  await startJet(); s = await fresh(); await shot('7-jet'); ok(s.flight && s.flight.on, 'Jet flight starts from the wheel (' + s.mode + ')');
  await bt(7, 1); await wait(4000); await holdAx(AX('walk')[0], -1, 2000); await holdAx(AX('walk')[0], 1, 2000); await holdAx(AX('walk')[1], 1, 1500); await wait(3000); await bt(7, 0); s = await fresh(); await shot('8-flying'); await speed('jet flight');
  ok(s.flight && s.flight.on && s.flight.v > 50 && s.flight.km > 0.2, 'flies on RT, banks and climbs on the left stick (' + (s.flight || {}).v + ' m/s, ' + (s.flight || {}).km + ' km)');
  m = await tap(DPAD[0]); ok(m.join() === 'cmd:jetView', 'flying: D-pad up swaps behind the plane / in its seat ' + JSON.stringify(m));
  for (const btn of [DPAD[1], DPAD[2], DPAD[3], B('detail')[0], B('here')[0], B('card')[0], A]) { if (!((await st()).flight || {}).on) { await startJet(); await bt(7, 1); await wait(2500); await bt(7, 0); await wait(1300); }
    const k0 = (await st()).siteKey; m = await tap(btn); if (btn === B('card')[0]) await tap(btn); await wait(1500); const s1 = await st(), ff = s1.flight, still = !!(ff && ff.on), moved = s1.siteKey !== k0;
    const note = 'flying: ' + PAD_NAMES[btn] + ' sends ' + JSON.stringify(m) + (still ? ', still flying' : ', and the flight ENDED') + (moved ? ', and the place changed to ' + s1.siteKey : '') + (ff && ff.blocked != null ? ' (the view ignored ' + ff.blocked + ' presses so far)' : '');
    if (moved || !still) clashes.push(note); console.log('     ' + note); } /* (judged by what happened: the view may ignore a command the page still sends, 0.11.20) */
  if (!((await st()).flight || {}).on) await startJet();
  m = await tap(BACK); await pg.waitForFunction(() => { const f = window.geoVR.last().flight; return !f || !f.on; }, null, { timeout: 15000 }).catch(() => {}); s = await fresh(); await shot('9-landed');
  ok(!(s.flight && s.flight.on), 'B ends jet flight (' + JSON.stringify(m) + ', ' + s.mode + ')');

  // ---- RB never needed; nothing threw ----
  const rep = String(await pg.evaluate(() => { try { return window.geoVR.report(); } catch (e) { return String(e); } }));
  const ctlLine = (rep.split('\n').find((l) => /^Controls:/.test(l)) || '').replace(/;.*$/, '');
  ok(!/\bRB [1-9]/.test(ctlLine), 'no RB press was needed (' + ctlLine.replace(/^.*controller on /, '').slice(0, 200) + ')');
  ok(errs.length === 0, 'nothing threw' + (errs.length ? ': ' + [...new Set(errs)].slice(0, 3).join('; ') + (errs.length > 3 ? ' (' + errs.length + ' in all)' : '') : ''));
  console.log('-- speeds: ' + speeds.join('; '));
  console.log('-- tools reached by the controller: ' + reached.length + ' of ' + TOOLS.length);
  console.log('-- clashes: ' + (clashes.length ? '\n   ' + clashes.join('\n   ') : 'none'));
  await b.close(); server.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
});
