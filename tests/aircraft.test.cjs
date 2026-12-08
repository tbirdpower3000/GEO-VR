// The GEO-VR aircraft spec standard (docs/AIRCRAFT.md, src/aircraft-std.js) and the F-104 in assets/models, checked with
// no browser in under a second: the spec passes, its model passes the mesh standard at the spec's size, the reader the
// view uses (src/glb-mesh.js) reads the model the right way round, and the checker catches specs that break the rules.
//   node tests/aircraft.test.cjs
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const src = (f) => import(pathToFileURL(path.join(__dirname, '..', 'src', f)).href);
const M = path.join(__dirname, '..', 'assets', 'models');
(async () => {
  const { checkSpec, flightPerf, FIGURES } = await src('aircraft-std.js'), { checkGlb } = await src('mesh-std.js'), { glbMesh } = await src('glb-mesh.js');
  const spec = JSON.parse(fs.readFileSync(path.join(M, 'f104.json'), 'utf8')), glb = new Uint8Array(fs.readFileSync(path.join(M, spec.model)));
  const g = checkGlb(glb);
  ok(g.ok && g.header.kind === 'model', 'the F-104 model passes the mesh standard as kind "model"' + (g.ok ? '' : ': ' + g.problems.join(' ')));
  ok(g.counts.triangles < 40000, 'the F-104 model is kept light for a phone (' + g.counts.triangles + ' triangles, under 40,000)');
  const r = checkSpec(spec, g.counts.size);
  ok(r.ok, 'the F-104 spec passes the aircraft standard and matches its model\'s size' + (r.ok ? '' : ': ' + r.problems.join(' ')));
  ok(Object.values(spec.figures).every((f) => f.value === null || (f.source && f.accuracy)), 'every F-104 figure names its source and accuracy (C8), or says why it has none');
  // the reader: the nose is to -z (north), the tail fin up, and it stands on y = 0
  const m = glbMesh(glb); let nose = 0, top = 0, low = 1e9;
  for (let i = 0; i < m.pos.length; i += 3) { if (m.pos[i + 2] < m.pos[nose + 2]) nose = i; if (m.pos[i + 1] > m.pos[top + 1]) top = i; low = Math.min(low, m.pos[i + 1]); }
  ok(m.tris === g.counts.triangles && m.col.length === (m.pos.length / 3) * 4, 'src/glb-mesh.js reads every triangle, with a colour for every point');
  ok(m.pos[nose + 2] < -8 && m.pos[top + 2] > 5 && Math.abs(low) < 0.01, 'read back, the nose points to -z, the tail fin is at the back and it stands on y = 0');
  const p = flightPerf(spec);
  ok(p.vMax === 592 && Math.abs(p.accel - 65830 / 10258) < 1e-9 && Math.abs(p.turn - 20 * Math.PI / 180) < 1e-9 && p.gMax === undefined && p.gLimit === 7, 'flightPerf gives the real figures in SI units, a missing one left out, and the game\'s choices as such');
  // the checker catches broken specs
  const bad = (change, what) => { const s = JSON.parse(JSON.stringify(spec)); change(s); ok(!checkSpec(s).ok, 'the checker catches ' + what); };
  bad((s) => { s.figures.vMax.unit = 'km/h'; }, 'a figure in the wrong unit');
  bad((s) => { delete s.figures.vMax.source; }, 'a figure with no source');
  bad((s) => { delete s.figures.climb.accuracy; }, 'a figure with no accuracy');
  bad((s) => { s.figures.gMax = { value: null, unit: 'g' }; }, 'a missing figure with no why');
  bad((s) => { s.sources[1].fix = {}; }, 'a source with no fix route');
  bad((s) => { s.figures.vStall.value = 900; }, 'a stall speed over the top speed');
  bad((s) => { s.game.turnDeg = { value: 20 }; }, 'a game choice not said as one');
  bad((s) => { s.note = 'at ' + (10 + 0.12345).toFixed(5) + ', ' + (20 + 0.54321).toFixed(5); }, 'a place written into the spec (a made-up spot)');
  ok(!checkSpec(spec, [g.counts.size[0] * 100, g.counts.size[1] * 100, g.counts.size[2] * 100]).ok, 'the checker catches a model in centimetres');
  ok(['motors', 'propDiameter', 'dragArea', 'hoverPower', 'cameraFov', 'batteryWh', 'thrustMax'].every((k) => FIGURES[k]), 'the drone figures are in the standard (My drones uses it)');
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
