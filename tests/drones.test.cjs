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
  process.exit(fails ? 1 : 0);
})();
