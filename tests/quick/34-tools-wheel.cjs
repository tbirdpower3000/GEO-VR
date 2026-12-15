// (0.11.19) the Tools wheel's pages. Brian, 8 Dec: the wheel was too crowded; he picked "category pages": LB shows a few
// groups, A opens a group's own smaller wheel, B goes back; "the wheel allows move with the controller". With a made-up
// controller (no real one): the D-pad and both sticks point at a place on the wheel, A opens and uses, B goes back and
// then closes, the left stick does not walk you while the wheel is open, and every tool is on a page. Not that it reads
// well in a headset on a phone.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pg.addInitScript(() => { window.__pad = { id: 'Xbox Wireless Controller (test)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad]; });
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0 && window.geoVR.tools, null, { timeout: 30000 });
  const btn = async (i) => { await pg.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await pg.waitForTimeout(150); await pg.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await pg.waitForTimeout(150); };
  const stick = async (ax) => { await pg.evaluate((a) => { window.__pad.axes = a; }, ax); await pg.waitForTimeout(250); };
  const T = () => pg.evaluate(() => window.geoVR.tools());
  const pm = await pg.evaluate(async () => { const m = await import('./src/padmap.js'); return { groups: m.TOOL_GROUPS.map((g) => [g.id, m.groupTools(g.id).map((t) => t.id)]), all: m.TOOLS.map((t) => t.id) }; });
  const onPages = pm.groups.flatMap((g) => g[1]);
  ok(pm.groups.length >= 3 && pm.groups.length <= 6 && pm.groups.every((g) => g[1].length >= 1 && g[1].length <= 6) && pm.all.every((id) => onPages.filter((x) => x === id).length === 1),
    'Tools: ' + pm.groups.length + ' groups of at most six, and every tool on exactly one page (' + pm.groups.map((g) => g[0] + ' ' + g[1].length).join(', ') + ')');
  ok(pm.groups[0][0] === 'fly' && pm.groups[0][1][0] === 'jet', 'Fly is the first group and Jet flight its first tool: LB, A, A still takes off');
  await btn(4); let t = await T();
  ok(t.open && t.level === 'groups' && t.sel === 0 && t.items.length === pm.groups.length, 'LB opens the wheel on its groups (' + JSON.stringify(t) + ')');
  await btn(13); t = await T(); const down = t.sel;
  await stick([0, 0, -1, 0]); t = await T(); const rsLeft = t.sel; await stick([0, 0, 0, 0]);
  ok(down === 2 && rsLeft === 3, 'the D-pad and the right stick point at a group: down to the bottom one, left to the left one (' + [down, rsLeft] + ')');
  const at = (await pg.evaluate(() => window.geoVR.last().spot));
  await stick([1, 0, 0, 0]); await pg.waitForTimeout(400); t = await T(); const ls = t.sel; await stick([0, 0, 0, 0]); await pg.waitForTimeout(300);
  const at2 = (await pg.evaluate(() => window.geoVR.last().spot));
  ok(ls === 1 && Math.hypot(at2.x - at.x, at2.z - at.z) < 1, 'the left stick points too (right, to the right group), and does not walk you while the wheel is open (' + ls + ', ' + Math.hypot(at2.x - at.x, at2.z - at.z).toFixed(2) + ' m)');
  await btn(14); await btn(0); t = await T(); const sky = pm.groups[3];
  ok(t.open && t.level === 'tools' && t.group === sky[0] && JSON.stringify(t.items) === JSON.stringify(sky[1]) && t.sel === 0, 'A opens the group\'s own wheel with only its tools (' + JSON.stringify(t) + ')');
  await btn(15); t = await T(); const step = t.sel;
  await btn(1); t = await T();
  ok(step === 1 && t.open && t.level === 'groups' && t.sel === 3, 'in a group the D-pad points at its tools; B goes back to the groups, on the same group (' + JSON.stringify(t) + ')');
  await btn(1); t = await T(); ok(!t.open, 'B on the groups closes the wheel');
  await btn(4); await btn(0); t = await T(); await btn(4); const shut = await T();
  ok(t.level === 'tools' && t.group === 'fly' && t.items[0] === 'jet' && !shut.open, 'LB, A opens Fly at Jet flight; LB closes the wheel from a group');
  // the view draws the page asked for: its name in the middle, the group counts, the prompts
  await btn(4); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(process.env.SHOTS || require('os').tmpdir(), 'tools-wheel-groups.png') }).catch(() => {});
  await btn(15); await btn(0); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(process.env.SHOTS || require('os').tmpdir(), 'tools-wheel-field.png') }).catch(() => {});
  await btn(1); await btn(1);
  await pg.close();
};
