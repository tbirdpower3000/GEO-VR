// Checks 3D files against the GEO-VR mesh standard (docs/MESHES.md): that each is a glTF binary file in metres, y up,
// -z north, set on the floor, that it names its source and accuracy (rule C8), and that it holds no GPS position.
//   node scripts/check-mesh.cjs scan-20261208-101500.glb [more.glb ...]
// It only reads the files. It prints one line a problem and ends with 0 when every file passes.
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
(async () => {
  const files = process.argv.slice(2); if (!files.length) { console.log('Give one or more .glb files.'); process.exit(2); }
  const { checkGlb } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'mesh-std.js')).href);
  let bad = 0;
  for (const f of files) { const r = checkGlb(new Uint8Array(fs.readFileSync(f)));
    const h = r.header, c = r.counts || {};
    console.log((r.ok ? 'PASS ' : 'FAIL ') + f + (h ? '  (' + h.kind + ', ' + (c.points || 0) + ' points, ' + Math.round(c.triangles || 0) + ' triangles, ' + (c.size ? c.size.join(' x ') + ' m' : '') + ')' : ''));
    for (const p of r.problems) console.log('     ' + p); if (!r.ok) bad++; }
  process.exit(bad ? 1 : 0);
})();
