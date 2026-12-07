// Makes tests/fixtures/3dep-tile.tif, a stand-in for what the US lidar service sends: 128 x 128 heights (32-bit decimals,
// a smooth made-up hill with 1 m ripples, 1200 to 1500 m), little-endian, zlib-packed strips, predictor 3 (floating point).
//   node tests/fixtures/make-tiff.cjs
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const W = 128, H = 128, ROWS = 16;
const hgt = (x, y) => 1200 + 280 * Math.exp(-(((x - 64) / 40) ** 2 + ((y - 64) / 40) ** 2)) + 20 * Math.exp(-(((x - 30) / 25) ** 2 + ((y - 100) / 25) ** 2)) + 0.5 * Math.sin(x * 1.3) + 0.5 * Math.sin(y * 1.7);
const strips = [];
for (let s = 0; s < H / ROWS; s++) { const rows = Buffer.alloc(W * 4 * ROWS);
  for (let r = 0; r < ROWS; r++) { const f = Buffer.alloc(W * 4), planes = Buffer.alloc(W * 4); // planes: all first bytes, then all second bytes... (biggest byte first)
    for (let x = 0; x < W; x++) f.writeFloatBE(hgt(x, s * ROWS + r), x * 4);
    for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) planes[k * W + x] = f[x * 4 + k];
    for (let i = W * 4 - 1; i > 0; i--) planes[i] = (planes[i] - planes[i - 1]) & 255; // each byte as the step from the one before
    planes.copy(rows, r * W * 4); }
  strips.push(zlib.deflateSync(rows)); }
const entries = 12, ifdAt = 8, ifdLen = 2 + entries * 12 + 4, offTab = ifdAt + ifdLen, lenTab = offTab + strips.length * 4, dataAt = lenTab + strips.length * 4;
const out = Buffer.alloc(dataAt + strips.reduce((a, b) => a + b.length, 0));
out.write('II', 0); out.writeUInt16LE(42, 2); out.writeUInt32LE(ifdAt, 4); out.writeUInt16LE(entries, ifdAt);
const tag = (i, t, type, cnt, v) => { const e = ifdAt + 2 + i * 12; out.writeUInt16LE(t, e); out.writeUInt16LE(type, e + 2); out.writeUInt32LE(cnt, e + 4); if (type === 3) out.writeUInt16LE(v, e + 8); else out.writeUInt32LE(v, e + 8); };
let i = 0; tag(i++, 256, 3, 1, W); tag(i++, 257, 3, 1, H); tag(i++, 258, 3, 1, 32); tag(i++, 259, 3, 1, 8); tag(i++, 262, 3, 1, 1); tag(i++, 273, 4, strips.length, offTab); tag(i++, 277, 3, 1, 1);
tag(i++, 278, 3, 1, ROWS); tag(i++, 279, 4, strips.length, lenTab); tag(i++, 284, 3, 1, 1); tag(i++, 317, 3, 1, 3); tag(i++, 339, 3, 1, 3);
let at = dataAt; strips.forEach((s, k) => { out.writeUInt32LE(at, offTab + k * 4); out.writeUInt32LE(s.length, lenTab + k * 4); s.copy(out, at); at += s.length; });
fs.writeFileSync(path.join(__dirname, '3dep-tile.tif'), out); console.log('wrote 3dep-tile.tif', out.length, 'bytes');
