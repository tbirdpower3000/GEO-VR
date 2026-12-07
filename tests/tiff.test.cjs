// The TIFF reader (src/tiff.js), on its own in node: the made-up lidar picture (zlib-packed strips, floating-point
// predictor, little-endian) and a plain big-endian strip picture built here. It does not show that anything works on a phone.
//   node tests/tiff.test.cjs
const fs = require('fs'), path = require('path');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const hgt = (x, y) => 1200 + 280 * Math.exp(-(((x - 64) / 40) ** 2 + ((y - 64) / 40) ** 2)) + 20 * Math.exp(-(((x - 30) / 25) ** 2 + ((y - 100) / 25) ** 2)) + 0.5 * Math.sin(x * 1.3) + 0.5 * Math.sin(y * 1.7);
(async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'tiff.js'), 'utf8'), { readTiff } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
  const f = fs.readFileSync(path.join(__dirname, 'fixtures', '3dep-tile.tif')), r = await readTiff(f.buffer.slice(f.byteOffset, f.byteOffset + f.length));
  ok(r.w === 128 && r.h === 128 && r.data.length === 128 * 128, 'the lidar fixture is 128 x 128 (' + r.w + ' x ' + r.h + ')');
  let worst = 0; for (const [x, y] of [[0, 0], [127, 0], [64, 64], [30, 100], [5, 77], [127, 127], [100, 20]]) worst = Math.max(worst, Math.abs(r.data[y * 128 + x] - hgt(x, y)));
  ok(worst < 0.001, 'heights at seven pixels match what was written (worst difference ' + worst.toExponential(1) + ' m)');
  let lo = 1e9, hi = -1e9; for (const v of r.data) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  ok(lo >= 1199 && hi <= 1501 && hi > 1450, 'all heights lie between 1200 and 1500 m (' + lo.toFixed(1) + ' to ' + hi.toFixed(1) + ')');
  // (0.8.21) LZW, as the USGS lidar map really comes (TIFF compression 5, predictor 3), written by another program (tifffile)
  const fz = fs.readFileSync(path.join(__dirname, 'fixtures', '3dep-lzw.tif')), z = await readTiff(fz.buffer.slice(fz.byteOffset, fz.byteOffset + fz.length));
  let zw = 0; for (let i = 0; i < 128 * 128; i++) zw = Math.max(zw, Math.abs(z.data[i] - r.data[i]));
  ok(z.w === 128 && z.h === 128 && zw < 0.001, 'an LZW-packed lidar map reads back the same hill (worst difference ' + zw.toExponential(1) + ' m)');
  // a plain big-endian picture, 3 wide, 2 high, two strips of one row, 32-bit decimals, no packing
  const vals = [10.5, 20.25, -3, 1000, 2000.5, 7], strips = [0, 1].map((s) => { const b = Buffer.alloc(12); for (let x = 0; x < 3; x++) b.writeFloatBE(vals[s * 3 + x], x * 4); return b; });
  const E = 9, ifdAt = 8, off = ifdAt + 2 + E * 12 + 4, t = Buffer.alloc(off + 16 + 24);
  t.write('MM', 0); t.writeUInt16BE(42, 2); t.writeUInt32BE(ifdAt, 4); t.writeUInt16BE(E, ifdAt);
  const tag = (i, tg, type, cnt, v) => { const e = ifdAt + 2 + i * 12; t.writeUInt16BE(tg, e); t.writeUInt16BE(type, e + 2); t.writeUInt32BE(cnt, e + 4); if (type === 3) t.writeUInt16BE(v, e + 8); else t.writeUInt32BE(v, e + 8); };
  tag(0, 256, 3, 1, 3); tag(1, 257, 3, 1, 2); tag(2, 258, 3, 1, 32); tag(3, 259, 3, 1, 1); tag(4, 273, 4, 2, off); tag(5, 277, 3, 1, 1); tag(6, 278, 3, 1, 1); tag(7, 279, 4, 2, off + 8); tag(8, 339, 3, 1, 3);
  t.writeUInt32BE(off + 16, off); t.writeUInt32BE(off + 28, off + 4); t.writeUInt32BE(12, off + 8); t.writeUInt32BE(12, off + 12); strips[0].copy(t, off + 16); strips[1].copy(t, off + 28);
  const q = await readTiff(t.buffer.slice(t.byteOffset, t.byteOffset + t.length));
  ok(q.w === 3 && q.h === 2 && vals.every((v, i) => q.data[i] === v), 'a plain big-endian strip picture reads back exactly (' + Array.from(q.data).join(', ') + ')');
  let msg = ''; try { const bad = Buffer.from(t); bad.writeUInt16BE(6, ifdAt + 2 + 3 * 12 + 8); await readTiff(bad.buffer.slice(bad.byteOffset, bad.byteOffset + bad.length)); } catch (e) { msg = e.message; }
  ok(/cannot read \(compression 6\)/.test(msg), 'another packing says so in plain words (' + msg + ')');
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
