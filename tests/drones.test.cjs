// My drones, step 1 (src/drone-file.js), checked with no browser in under a second: a drone's 3D file is told apart from
// files that are not 3D models, too big or empty; its units are guessed so a drone comes out a likely size; and the up
// side of an .obj or .stl is its thinnest. (The page itself, with a real file, is tests/quick/28-drones.cjs.)
//   node tests/drones.test.cjs
const path = require('path'), { pathToFileURL } = require('url');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const src = (f) => import(pathToFileURL(path.join(__dirname, '..', 'src', f)).href);
const bytes = (s) => new TextEncoder().encode(s);
(async () => {
  const { sniff, guessUnits, upAxis, spanOf, factsLine, MAX_BYTES } = await src('drone-file.js');
  const glb = new Uint8Array(32); new DataView(glb.buffer).setUint32(0, 0x46546c67, true);
  ok(sniff(glb).format === 'glb', 'a .glb is known by its first four bytes');
  const stl = new Uint8Array(84 + 2 * 50); new DataView(stl.buffer).setUint32(80, 2, true);
  ok(sniff(stl).format === 'stl', 'a binary .stl is known by its triangle count matching its size');
  ok(sniff(bytes('solid drone\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n')).format === 'stl', 'a text .stl is known');
  ok(sniff(bytes('# made in Blender\nmtllib d.mtl\no Body\nv 0.1 0.0 -0.2\nv 1e-2 2 3\nf 1 2 3\n')).format === 'obj', 'an .obj is known by its vertex lines');
  ok(sniff(bytes('{"asset":{"version":"2.0"},"buffers":[{"uri":"data:application/octet-stream;base64,AAAA","byteLength":3}]}')).format === 'gltf', 'a .gltf with its data inside is known');
  const outside = sniff(bytes('{"asset":{"version":"2.0"},"buffers":[{"uri":"drone.bin","byteLength":3}]}'));
  ok(!outside.ok && /\.glb/.test(outside.problem), 'a .gltf that needs files beside it is refused, saying to export one .glb (' + outside.problem.slice(0, 50) + '...)');
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const j = sniff(jpg); ok(!j.ok && /isn't a 3D model/.test(j.problem), 'a picture named .glb is refused in plain words');
  const e = sniff(new Uint8Array(0)); ok(!e.ok && /empty/.test(e.problem), 'an empty file is refused');
  const big = sniff(null, 300 * 1048576); ok(!big.ok && /300 MB/.test(big.problem) && /50 MB/.test(big.problem), 'a 300 MB file is refused before it is read: ' + big.problem.slice(0, 60));
  ok(sniff(glb, MAX_BYTES).ok && !sniff(glb, MAX_BYTES + 1).ok, 'the limit is exactly 50 MB');
  // units: glTF in metres stays metres; a 350-unit .stl is millimetres; a 35-unit .obj is centimetres; a 14-unit one is inches
  const g = guessUnits('glb', 0.35); ok(g.m === 1 && g.sure, 'a 0.35 m glTF drone is taken as metres, and sure');
  const g2 = guessUnits('glb', 350); ok(g2.m === 0.001 && !g2.sure, 'a glTF drone 350 "metres" across is taken as millimetres, and the page asks');
  ok(guessUnits('stl', 350).unit === 'mm', 'a .stl 350 across is millimetres (35 cm)');
  ok(guessUnits('obj', 35).unit === 'cm', 'an .obj 35 across is centimetres');
  ok(guessUnits('stl', 0.3).unit === 'm', 'a .stl 0.3 across is metres');
  ok(['in', 'cm'].includes(guessUnits('obj', 14).unit), 'an .obj 14 across is a likely size (' + guessUnits('obj', 14).unit + ')');
  ok(upAxis('glb', [1, 5, 1]) === 1, 'glTF is always y up (its rule)');
  ok(upAxis('stl', [350, 350, 80]) === 2 && upAxis('obj', [350, 80, 350]) === 1, 'an .stl or .obj is stood on its thinnest side (z up from CAD, or y up)');
  ok(spanOf([0.3, 0.1, 0.35]) === 0.35, 'the width across the arms is the larger flat side');
  ok(factsLine({ size: [0.35, 0.09, 0.35], tris: 48000 }) === '35 cm across, 9.0 cm tall, 48,000 triangles', 'the facts line reads plainly: ' + factsLine({ size: [0.35, 0.09, 0.35], tris: 48000 }));
  ok(/simplified/.test(factsLine({ size: [1, 0.2, 1], tris: 600000 })), 'over 500,000 triangles it says it will be simplified');
  // (0.11.11, 0.11.11) flying it (src/drone.js), with the typical mini drone's figures unless said: it sits until the left
  // stick lifts it, climbs, holds its height when let go, flies the way its nose points no faster than its top speed, and
  // its weight, the wind, the battery and the ground do what they would
  const { droneFly, specOf, TEMPLATES } = await src('drone.js'), flat = () => 0, hill = (x, z) => Math.max(0, -z - 20) * 0.5; /* (a 1 in 2 slope rising north of 20 m) */
  const run = (d, sec, inp, g = flat, half = 5000, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) d.step(dt, inp, g, half); };
  for (const k in TEMPLATES) { const t = specOf(TEMPLATES[k]); ok(t.ok && !t.problem && t.twr > 1.3 && t.hoverW > 10 && t.hoverW < 1000, 'the typical ' + t.name + ' flies: thrust ' + t.twr.toFixed(1) + ' times its weight, ' + t.hoverW.toFixed(0) + ' W to hover'); }
  const d = droneFly(); d.start(0, 0, 0, 0); run(d, 1, { rx: 1, ry: 1 });
  ok(d.landed && d.y === 0 && d.x === 0 && d.z === 0, 'on the ground only the left stick lifts it off (the right stick alone moves nothing)');
  run(d, 4, { ly: 1 }); const y4 = d.y;
  ok(!d.landed && y4 > 12 && y4 < 4 * d.spec.climb + 0.5 && d.takeoffs === 1, 'four seconds of full climb: ' + y4.toFixed(1) + ' m up (its climb is ' + d.spec.climb + ' m/s)');
  run(d, 2, {}); const yA = d.y; run(d, 10, {});
  ok(Math.abs(d.y - yA) < 0.5 && Math.abs(d.vy) < 0.05, 'let go, it holds its height for 10 s (moved ' + Math.abs(d.y - yA).toFixed(2) + ' m)');
  const z0 = d.z; run(d, 8, { ry: 1 });
  ok(z0 - d.z > 80 && Math.abs(d.x) < 1e-6 && d.top <= d.spec.vMax + 0.1, 'the right stick forward flies it the way its nose points (north, ' + (z0 - d.z).toFixed(0) + ' m in 8 s, top ' + d.top.toFixed(1) + ' m/s of ' + d.spec.vMax + ')');
  const h0 = d.hdg; run(d, 1, { lx: 1 });
  ok(d.hdg < h0 - 0.5, 'the left stick right turns it right on the spot (' + ((h0 - d.hdg) * 180 / Math.PI).toFixed(0) + ' degrees in 1 s)');
  const fp = droneFly(TEMPLATES.fpv5); fp.start(0, 0, 0, 0); run(fp, 2, { ly: 1 }); run(fp, 8, { ry: 1 });
  ok(fp.top > 25 && fp.top > d.top * 1.5, 'a 5-inch FPV quad, leaning further on stronger motors, goes much faster (' + fp.top.toFixed(1) + ' m/s against the mini\'s ' + d.top.toFixed(1) + ')');
  const hv = droneFly({ ...TEMPLATES.mini, thrustMax: 2 }); hv.start(0, 0, 0, 0); run(hv, 2, { ly: 1 });
  ok(hv.landed && hv.y === 0 && hv.tooHeavy > 0 && /Too heavy to fly/.test(hv.spec.problem), 'motors that push less than it weighs never lift it, and say so (' + hv.spec.problem + ')');
  const w8 = droneFly(); w8.setWind({ speed: 8, from: 0 }); w8.start(0, 0, 0, 0); run(w8, 3, { ly: 1 }); run(w8, 6, {}); const wx0 = w8.x, wz0 = w8.z; run(w8, 20, {});
  ok(Math.hypot(w8.x - wx0, w8.z - wz0) < 0.5 && w8.lean > 0.05, 'in a steady 8 m/s wind it leans into it and holds its place (' + Math.hypot(w8.x - wx0, w8.z - wz0).toFixed(2) + ' m in 20 s, leaning ' + (w8.lean * 180 / Math.PI).toFixed(0) + ' degrees)');
  const wz1 = w8.z; run(w8, 10, { ry: 1 }); const into = (wz1 - w8.z) / 10;
  ok(into < d.spec.vMax - 6 && into > 2, 'flown into that wind it is slower over the ground (' + into.toFixed(1) + ' m/s; ' + d.spec.vMax + ' in still air)');
  const w20 = droneFly(); w20.setWind({ speed: 20, from: 0 }); w20.start(0, 0, 0, 0); run(w20, 3, { ly: 1 }); run(w20, 10, {});
  ok(w20.vz > 2, 'a wind stronger than it can lean into blows it away (' + w20.vz.toFixed(1) + ' m/s downwind in a 20 m/s wind)');
  const ld = droneFly(); ld.start(0, 0, 0, 0); run(ld, 4, { ly: 1 }); run(ld, 1, {}); run(ld, 12, { ly: -1 });
  ok(ld.landed && !ld.crashed && ld.landings === 1, 'held full down from 20 m it slows for the last 2 m and sets down (landed, no crash)');
  const bt = droneFly(); bt.start(0, 0, 0, 0); run(bt, 4, { ly: 1 }); const at = {}; let mins = 0; while (!bt.crashed && mins < 40 * 60) { run(bt, 1, {}, flat, 5000, 0.1); mins++; if (!(bt.warn in at)) at[bt.warn] = mins / 60; }
  ok(at.low > 22 && at.low < 26 && at.land > 25 && at.land < 29 && bt.crashed && mins / 60 > 29 && mins / 60 < 31, 'hovering, the battery warns at ' + at.low.toFixed(1) + ' min (20 %), says land now at ' + at.land.toFixed(1) + ' (10 %) and runs out at ' + (mins / 60).toFixed(1) + ' (hover time 30); then it falls and crashes (' + (bt.crashed && bt.crashed.speed) + ' m/s)');
  const e2 = droneFly(); e2.start(0, 0, 0, 0); run(e2, 0.5, { ly: 1 }, hill); run(e2, 1, {}, hill); run(e2, 15, { ry: 1 }, hill);
  ok(e2.crashed && e2.crashed.speed > 3 && e2.crashes === 1, 'flown fast and low into a rising slope it crashes (' + (e2.crashed && e2.crashed.speed) + ' m/s into it)');
  const e3 = droneFly(); e3.start(0, 0, 0, 0); run(e3, 0.5, { ly: 1 }, hill); run(e3, 1, {}, hill);
  let under3 = 0; for (let i = 0; i < 60 * 30; i++) { e3.step(1 / 60, { ry: 0.15 }, hill, 5000); if (e3.y < hill(e3.x, e3.z) - 1e-9) under3++; }
  ok(under3 === 0 && !e3.landed && !e3.crashed && e3.z < -40, 'flown slowly up a slope, the rising ground lifts it and it keeps flying (' + (-e3.z).toFixed(0) + ' m on, never under the ground)');
  const f = droneFly(); f.start(0, 0, 0, 0); run(f, 1, { ly: 1 }, flat, 100); run(f, 20, { ry: 1 }, flat, 100);
  ok(Math.abs(f.z) <= 100 && f.edgeStops > 0, 'flown flat out at the map\'s edge it stops there, inside the place (' + f.z.toFixed(0) + ' m, half 100)');
  process.exit(fails ? 1 : 0);
})();
