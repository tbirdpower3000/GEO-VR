// Scan a rock (rock.html), on its made-up rock away from the app: the distances and pictures merged into one closed
// rock of the right size and volume (10 x 8 cm, 6.7 cm tall, about 292 cm3 above the table), with its colours
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  const pr = await b.newPage({ viewport: { width: 390, height: 844 } }); pr.on('pageerror', (e) => errs.push('rock.html: ' + e.message));
  if (process.env.THREE_DIR) await pr.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pr.goto('http://localhost:' + port + '/rock.html?fake=1&auto=1');
  await pr.waitForFunction(() => window.rockScan && window.rockScan.mode === 'aiming' && window.rockScan.dist > 0, null, { timeout: 20000 });
  await pr.click('#go'); await pr.waitForFunction(() => window.rockScan.frames >= 24, null, { timeout: 60000 }); await pr.click('#go');
  await pr.waitForFunction(() => window.rockScan.mode === 'done', null, { timeout: 30000 }).catch(() => {});
  const rk = await pr.evaluate(() => window.rockScan), rf = rk.facts || {}, rs = rf.size || [0, 0, 0];
  ok(rk.mode === 'done' && Math.abs(rs[0] - 0.1) < 0.006 && Math.abs(rs[2] - 0.08) < 0.006 && Math.abs(rs[1] - 0.067) < 0.008 && Math.abs(rf.volumeCm3 - 292) < 30 && rf.seenShare > 0.9 && rf.place && /indoors/.test(rf.place),
    'Scan a rock: the made-up rock comes out closed, the right size and volume, coloured, and kept as indoors (' + rs.map((v) => (v * 100).toFixed(1)).join(' x ') + ' cm, ' + rf.volumeCm3 + ' cm3, ' + Math.round((rf.seenShare || 0) * 100) + '% seen, ' + rk.frames + ' frames)');
  await pr.close();
  // Scan a rock with photos (Apple's Object Capture, app number 3), faked: the app answers with a textured .glb (two
  // triangles and a red picture) in its Scans folder; the page writes the .json and shows the rock with its picture
  const po = await b.newPage({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/4' }); po.on('pageerror', (e) => errs.push('rock.html photo: ' + e.message));
  if (process.env.THREE_DIR) await po.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await po.addInitScript(() => { const files = window.__files = {}; const L = {};
    const b64 = (u) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
    async function glb() { const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.fillStyle = '#d02020'; g.fillRect(0, 0, 8, 8);
      const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer());
      const pos = new Float32Array([-0.05, 0, -0.05, 0.05, 0, -0.05, 0, 0.08, 0.05]), uv = new Float32Array([0, 0, 1, 0, 0.5, 1]), idx = new Uint32Array([0, 1, 2]);
      const pad = (n) => (n + 3) & ~3, parts = [new Uint8Array(pos.buffer), new Uint8Array(uv.buffer), new Uint8Array(idx.buffer), jpg]; let off = 0; const views = parts.map((p) => { const v = { buffer: 0, byteOffset: off, byteLength: p.length }; off += pad(p.length); return v; });
      const bin = new Uint8Array(off); let o = 0; for (const p of parts) { bin.set(p, o); o += pad(p.length); }
      const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.05, 0, -0.05], max: [0.05, 0.08, 0.05] }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: 3, type: 'SCALAR' }],
        bufferViews: views, buffers: [{ byteLength: off }], images: [{ bufferView: 3, mimeType: 'image/jpeg' }], textures: [{ source: 0 }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] };
      let jb = new TextEncoder().encode(JSON.stringify(json)); const jl = pad(jb.length), out = new Uint8Array(28 + jl + off), dv = new DataView(out.buffer);
      dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true); dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); out.fill(0x20, 20, 20 + jl); out.set(jb, 20); dv.setUint32(20 + jl, off, true); dv.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl); return out; }
    window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() {} }; },
      nativePromise: async (pl, m, o) => {
        if (pl === 'ScanFiles') { if (m === 'save') { files[o.name] = o.data; return { name: o.name }; } if (m === 'read') return { data: files[o.name] }; return { files: [] }; }
        if (pl === 'ObjectCapture') { if (m === 'available') return { capture: true, build: true }; if (m === 'capture') { files[o.name + '.glb'] = b64(await glb()); return { glb: o.name + '.glb', usdz: o.name + '.usdz', points: 3, triangles: 1, size: [0.1, 0.08, 0.1], textured: true, photos: 42 }; } }
        if (pl === 'ARTracking') { if (m === 'available') return { supported: true, lidar: true, depth: true }; if (m === 'start') return { started: true }; if (m === 'stop') return {}; throw new Error('not faked'); }
        throw new Error('no such method'); } }; });
  await po.goto('http://localhost:' + port + '/rock.html');
  await po.waitForFunction(() => !document.getElementById('photoRow').hidden, null, { timeout: 15000 }).catch(() => {});
  await po.click('#photoGo').catch(() => {}); await po.waitForFunction(() => window.rockScan.mode === 'done' && window.rockScan.textured, null, { timeout: 15000 }).catch(() => {});
  const phs = await po.evaluate(() => ({ st: window.rockScan, json: Object.keys(window.__files).filter((k) => k.endsWith('.json')) }));
  ok(phs.st.mode === 'done' && phs.st.textured && phs.json.length === 1 && /Object Capture/.test(phs.st.facts && phs.st.facts.method), 'Scan a rock with photos: the app\'s textured rock is shown with its picture and kept with a .json (' + phs.st.mode + ', ' + phs.json.join(', ') + ')');
  await po.close();
};
