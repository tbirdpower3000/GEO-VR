// My drones (drones.html), the spec's first two "done when" examples: a made-up quadcopter (a body and two crossed arms,
// 35 cm across) added as a .glb shows in the preview within 2 s at its true size and is kept; the same drone as a
// millimetre .stl made z up (as CAD exports it) comes out the same size, stood up; and a picture named .glb, an empty
// file and a 300 MB file are refused in plain words with nothing kept and nothing thrown.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  // the made-up drone: triangles of three boxes (x, y, z centre and size), y up, 0.35 m across the arms
  const boxes = [[0, 0.03, 0, 0.1, 0.04, 0.14], [0, 0.04, 0, 0.35, 0.012, 0.025], [0, 0.04, 0, 0.025, 0.012, 0.35]];
  const tri = []; for (const [cx, cy, cz, sx, sy, sz] of boxes) { const c = []; for (let i = 0; i < 8; i++) c.push([cx + ((i & 1) ? 0.5 : -0.5) * sx, cy + ((i & 2) ? 0.5 : -0.5) * sy, cz + ((i & 4) ? 0.5 : -0.5) * sz]);
    for (const f of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) tri.push([c[f[0]], c[f[1]], c[f[2]]], [c[f[0]], c[f[2]], c[f[3]]]); }
  function glb() { const pos = new Float32Array(tri.flat(2)), lo = [0, 1, 2].map((k) => Math.min(...tri.flat().map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...tri.flat().map((p) => p[k])));
    const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: lo, max: hi }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }], buffers: [{ byteLength: pos.byteLength }] }));
    const jl = (json.length + 3) & ~3, out = Buffer.alloc(28 + jl + pos.byteLength, 0x20); out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
    out.writeUInt32LE(jl, 12); out.writeUInt32LE(0x4e4f534a, 16); json.copy(out, 20); out.writeUInt32LE(pos.byteLength, 20 + jl); out.writeUInt32LE(0x004e4942, 24 + jl); Buffer.from(pos.buffer).copy(out, 28 + jl); return out; }
  function stlMmZup() { const out = Buffer.alloc(84 + tri.length * 50); out.writeUInt32LE(tri.length, 80); /* (y up made z up, in millimetres) */
    tri.forEach((t, i) => { let o = 84 + i * 50 + 12; for (const p of t) { out.writeFloatLE(p[0] * 1000, o); out.writeFloatLE(-p[2] * 1000, o + 4); out.writeFloatLE(p[1] * 1000, o + 8); o += 12; } }); return out; }
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } }); pg.on('pageerror', (e) => errs.push('drones.html: ' + e.message));
  if (process.env.THREE_DIR) await pg.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pg.goto('http://localhost:' + port + '/drones.html');
  await pg.waitForFunction(() => window.dronePage && document.getElementById('none'), null, { timeout: 15000 });
  const ready = () => pg.waitForFunction(() => ['ready', 'problem'].includes(window.dronePage.mode), null, { timeout: 15000 }).catch(() => {});
  // 1: the .glb
  await pg.setInputFiles('#file', { name: 'test-quad.glb', mimeType: 'model/gltf-binary', buffer: glb() }); await ready();
  await pg.waitForFunction(() => window.dronePage.frames > 3, null, { timeout: 5000 }).catch(() => {});
  const a = await pg.evaluate(() => ({ ...window.dronePage }));
  const fa = a.facts || {};
  ok(a.mode === 'ready' && a.ms < 2000 && Math.abs(fa.span - 0.35) / 0.35 < 0.02 && fa.sure && fa.up === 1 && fa.tris === 36 && a.frames > 3,
    'My drones: a 35 cm .glb quadcopter shows turning in ' + a.ms + ' ms at ' + ((fa.span || 0) * 100).toFixed(1) + ' cm across, from the file\'s own metres (' + fa.tris + ' triangles)');
  // (0.11.11) how it flies: typical mini drone figures to start, another kind picked, a too-weak motor figure told plainly
  const sp0 = await pg.evaluate(() => ({ g: document.getElementById('sp-massTakeoff').value, note: document.getElementById('specNote').textContent }));
  await pg.selectOption('#tmpl', 'fpv5'); const sp1 = await pg.evaluate(() => document.getElementById('sp-massTakeoff').value);
  await pg.fill('#sp-thrustMax', '100'); await pg.dispatchEvent('#sp-thrustMax', 'change');
  const sp2 = await pg.evaluate(() => ({ note: document.getElementById('specNote').textContent, tmpl: document.getElementById('tmpl').value }));
  ok(sp0.g === '249' && /Typical figures/.test(sp0.note) && sp1 === '650' && /Too heavy to fly/.test(sp2.note) && /Your own figures/.test(sp2.note) && sp2.tmpl === '',
    'My drones: how it flies starts from a typical mini drone (249 g), another kind fills its own figures (650 g), and motors weaker than its weight say "' + sp2.note.split('.')[0] + '"');
  await pg.selectOption('#tmpl', 'mini');
  await pg.fill('#source', 'https://example.com/test-quad'); await pg.fill('#licence', 'CC BY 4.0'); await pg.click('#save');
  await pg.waitForFunction(() => window.dronePage.mode === 'saved' && window.dronePage.count === 1, null, { timeout: 5000 }).catch(() => {});
  await pg.reload(); await pg.waitForFunction(() => window.dronePage && window.dronePage.count === 1, null, { timeout: 10000 }).catch(() => {});
  const kept = await pg.evaluate(() => ({ n: window.dronePage.count, text: document.getElementById('list').textContent }));
  ok(kept.n === 1 && /test quad/.test(kept.text) && /35 cm across/.test(kept.text) && /example\.com/.test(kept.text) && /CC BY 4\.0/.test(kept.text) && /Flies: 249 g, 30 min, 58 km\/h \(typical figures/.test(kept.text), 'My drones: it is kept after the page reloads, with its size, how it flies, source and licence shown (C8)');
  // 2: the .stl, millimetres, z up
  await pg.setInputFiles('#file', { name: 'test-quad.stl', mimeType: 'model/stl', buffer: stlMmZup() }); await ready();
  const s = await pg.evaluate(() => ({ ...window.dronePage })), fs = s.facts || {};
  ok(s.mode === 'ready' && fs.up === 2 && fs.unit === 'mm' && !fs.sure && Math.abs(fs.span - 0.35) / 0.35 < 0.02 && Math.abs(fs.size[1] - 0.04) < 0.002,
    'My drones: the same drone as a millimetre, z-up .stl is stood up and sized ' + ((fs.span || 0) * 100).toFixed(1) + ' cm across, ' + ((fs.size || [0, 0])[1] * 100).toFixed(1) + ' cm tall (units guessed: ' + fs.unit + ', and it asks)');
  await pg.fill('#width', '50'); await pg.dispatchEvent('#width', 'change');
  const w = await pg.evaluate(() => window.dronePage.facts.span); ok(Math.abs(w - 0.5) < 0.005, 'My drones: typing the real width (50 cm) sizes it to that (' + (w * 100).toFixed(1) + ' cm)');
  await pg.click('#cancel');
  // 3: files that are not drones
  const bad = [];
  await pg.setInputFiles('#file', { name: 'photo.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]) }); await ready();
  bad.push(await pg.evaluate(() => window.dronePage.problem));
  await pg.setInputFiles('#file', { name: 'empty.stl', mimeType: 'model/stl', buffer: Buffer.alloc(0) }); await ready();
  bad.push(await pg.evaluate(() => window.dronePage.problem));
  bad.push(await pg.evaluate(async () => { const f = new File([new Uint8Array(4)], 'huge.glb'); Object.defineProperty(f, 'size', { value: 300 * 1048576 }); await window.dronePage.add(f); return window.dronePage.problem; }));
  const after = await pg.evaluate(() => ({ n: window.dronePage.count, editor: document.getElementById('editor').hidden, msg: document.getElementById('msg').textContent }));
  ok(/isn't a 3D model/.test(bad[0]) && /empty/.test(bad[1]) && /too big/.test(bad[2]) && /50 MB/.test(bad[2]) && after.n === 1 && after.editor,
    'My drones: a picture named .glb, an empty file and a 300 MB file are refused in plain words, nothing is kept (' + bad.map((t) => (t || '').split('.')[0]).join(' / ') + ')');
  ok(!errs.some((e) => /^drones\.html/.test(e)), 'My drones: nothing threw' + (errs.filter((e) => /^drones\.html/.test(e)).length ? ' (' + errs.filter((e) => /^drones\.html/.test(e)).join('; ') + ')' : ''));
  await pg.close();
};
