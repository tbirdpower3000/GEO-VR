// Checks aircraft spec files against GEO-VR's aircraft standard (docs/AIRCRAFT.md, src/aircraft-std.js), and, when the
// .glb its "model" names is beside it, that the model passes the mesh standard and is the size the spec says.
//   node scripts/check-aircraft.cjs assets/models/f104.json [more.json ...]
// One PASS or FAIL line a file, then one line a problem. Exits 1 if any fails.
const fs = require('fs'), path = require('path'), url = require('url');
(async () => {
  const { checkSpec } = await import(url.pathToFileURL(path.join(__dirname, '..', 'src', 'aircraft-std.js')));
  const { checkGlb } = await import(url.pathToFileURL(path.join(__dirname, '..', 'src', 'mesh-std.js')));
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    let spec, size = null, probs = [];
    try { spec = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { probs.push('Does not read as JSON: ' + e.message); }
    if (spec && spec.model) { const g = path.join(path.dirname(f), spec.model);
      if (fs.existsSync(g)) { const r = checkGlb(new Uint8Array(fs.readFileSync(g))); size = r.counts && r.counts.size; probs.push(...r.problems.map((p) => spec.model + ': ' + p)); }
      else probs.push('Its model ' + spec.model + ' is not beside it.'); }
    if (spec) probs.push(...checkSpec(spec, size && [size[0], size[1], size[2]]).problems);
    console.log((probs.length ? 'FAIL  ' : 'PASS  ') + f); for (const p of probs) console.log('      ' + p);
    if (probs.length) bad++;
  }
  process.exit(bad ? 1 : 0);
})();
