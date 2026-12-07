// Makes tests/fixtures/city3d: a made-up 3D Tiles set for the buildings check (tests/quick.test.cjs), three groups of
// grey blocks in the middle of the bundled Mount St. Helens place (a public landmark, not anyone's home), deliberately
// 1000 m above the ellipsoid so the check sees GEO-VR set them on its own ground. Each block is a glTF made by
// src/scans.js's own writer. Run: node tests/fixtures/make-city3d.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { toGlb } from '../../src/scans.js';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, 'city3d');
// blocks 20 m across and 10 to 30 m tall, set on y = 0, y up (as a 3D Tiles piece's glTF is)
const pos = [], col = [], idx = [];
function block(cx, cz, w, h) { const o = pos.length / 3, xs = [cx - w / 2, cx + w / 2], zs = [cz - w / 2, cz + w / 2];
  for (const y of [0, h]) for (const z of zs) for (const x of xs) { pos.push(x, y, z); col.push(170, 170, 176, 255); }
  for (const f of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) idx.push(o + f[0], o + f[1], o + f[2], o + f[0], o + f[2], o + f[3]); }
block(0, 0, 20, 30); block(40, 10, 20, 10); block(-30, 40, 20, 20);
const glb = toGlb({ pos: new Float32Array(pos), col: new Uint8Array(col), idx: new Uint32Array(idx), dif: null }, { made: 'GEO-VR test blocks' });
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'blocks.glb'), glb);
// an east-north-up frame on the WGS84 ellipsoid at a latitude, longitude (degrees) and height (m), as a 3D Tiles transform
function enu(latD, lonD, ht) { const R = 6378137, E2 = 6.69437999014e-3, la = latD * Math.PI / 180, lo = lonD * Math.PI / 180, sl = Math.sin(la), cl = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo);
  const N = R / Math.sqrt(1 - E2 * sl * sl); return [-so, co, 0, 0, -sl * co, -sl * so, cl, 0, cl * co, cl * so, sl, 0, (N + ht) * cl * co, (N + ht) * cl * so, (N * (1 - E2) + ht) * sl, 1]; }
// the bundled place's middle (sites.json: tiles 12/656-658/1453-1455), and three spots a few hundred metres from it
const n = 2 ** 12, mx = 657.5, my = 1454.5, lat0 = Math.atan(Math.sinh(Math.PI * (1 - 2 * my / n))) * 180 / Math.PI, lon0 = mx / n * 360 - 180;
const kids = [[0, 0], [300, -200], [-250, 350]].map(([e, nn]) => ({ transform: enu(lat0 + nn / 111320, lon0 + e / (111320 * Math.cos(lat0 * Math.PI / 180)), 1000),
  boundingVolume: { sphere: [0, 15, 0, 80] }, geometricError: 0, content: { uri: 'blocks.glb' } }));
const ts = { asset: { version: '1.1' }, geometricError: 500, root: { boundingVolume: { sphere: [...kids[0].transform.slice(12, 15), 2000] }, geometricError: 500, refine: 'ADD', children: kids } };
fs.writeFileSync(path.join(out, 'tileset.json'), JSON.stringify(ts, null, 1));
console.log('wrote', out);
