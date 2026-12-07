// A small reader for the one kind of TIFF picture the US lidar service sends: one band of heights, 32-bit decimal
// numbers (16-bit whole numbers also work), in strips or tiles, plain or zlib-packed, with the usual "predictor"
// tricks. No other code is needed, so the page stays free of extra files. readTiff(arrayBuffer) gives { w, h, data, nodata }:
// data is a Float32Array of w x h heights, row by row from the top; nodata is the file's own "no height" number, or null.
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
const plain = (m) => new Error('The lidar picture is in a form this page cannot read (' + m + ')');

async function inflate(u8) { // zlib, by the browser's own unpacker
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function readTiff(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); if (u8.length < 8) throw plain('not a TIFF');
  const bom = String.fromCharCode(u8[0], u8[1]), le = bom === 'II'; if (!le && bom !== 'MM') throw plain('not a TIFF');
  const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
  if (u16(2) === 43) throw plain('BigTIFF'); if (u16(2) !== 42) throw plain('not a TIFF');
  const tags = {}, ifd = u32(4), n = u16(ifd);
  for (let q = 0; q < n; q++) { const e = ifd + 2 + q * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), sz = (SIZE[type] || 1) * cnt, at = sz <= 4 ? e + 8 : u32(e + 8); let v;
    if (type === 2) { let s = ''; for (let i = 0; i < cnt; i++) { const c = u8[at + i]; if (c) s += String.fromCharCode(c); } v = [s]; }
    else { v = []; for (let i = 0; i < cnt; i++) { const o = at + i * SIZE[type];
      v.push(type === 3 ? u16(o) : type === 4 ? u32(o) : type === 1 || type === 7 ? u8[o] : type === 12 ? dv.getFloat64(o, le) : type === 11 ? dv.getFloat32(o, le) : type === 8 ? dv.getInt16(o, le) : type === 9 ? dv.getInt32(o, le) : 0); } }
    tags[tag] = v; }
  const one = (t, d) => (tags[t] && tags[t].length ? tags[t][0] : d);
  const w = one(256), h = one(257), bits = one(258, 1), comp = one(259, 1), spp = one(277, 1), fmt = one(339, 1), pred = one(317, 1), planar = one(284, 1);
  if (!w || !h) throw plain('no size');
  if (spp !== 1) throw plain(spp + ' bands'); if (planar !== 1 && spp !== 1) throw plain('separate planes');
  if (comp !== 1 && comp !== 8 && comp !== 32946) throw plain('compression ' + comp);
  const isFloat = fmt === 3 && bits === 32, isInt16 = bits === 16 && (fmt === 1 || fmt === 2);
  if (!isFloat && !isInt16) throw plain('sample format ' + fmt + ', ' + bits + ' bits');
  if (pred !== 1 && pred !== 2 && pred !== 3) throw plain('predictor ' + pred); if (pred === 3 && !isFloat) throw plain('predictor 3 on whole numbers'); if (pred === 2 && isFloat) throw plain('predictor 2 on decimals');
  const bps = bits / 8, tiled = !!tags[322], tw = tiled ? one(322) : w, th = tiled ? one(323) : Math.min(h, one(278, h));
  const offs = tags[tiled ? 324 : 273], lens = tags[tiled ? 325 : 279]; if (!offs || !lens) throw plain('no data');
  const across = Math.ceil(w / tw), out = new Float32Array(w * h);
  const sign = fmt === 2, sv = new DataView(new ArrayBuffer(4)); // sv: four bytes put together into one decimal number
  for (let k = 0; k < offs.length; k++) {
    let raw = u8.subarray(offs[k], offs[k] + lens[k]); if (comp !== 1) raw = await inflate(raw); else raw = raw.slice();
    const rows = Math.min(th, Math.floor(raw.length / (tw * bps))); // a last strip can be short
    // undo the predictor, row by row
    for (let r = 0; r < rows; r++) { const ro = r * tw * bps;
      if (pred === 3) for (let i = 1; i < tw * 4; i++) raw[ro + i] = (raw[ro + i] + raw[ro + i - 1]) & 255;
      else if (pred === 2) { if (bps === 1) for (let i = 1; i < tw; i++) raw[ro + i] = (raw[ro + i] + raw[ro + i - 1]) & 255;
        else { const v = new DataView(raw.buffer, raw.byteOffset + ro, tw * 2); for (let i = 1; i < tw; i++) v.setUint16(i * 2, (v.getUint16(i * 2, le) + v.getUint16((i - 1) * 2, le)) & 65535, le); } } }
    // where this piece sits in the picture
    const x0 = tiled ? (k % across) * tw : 0, y0 = tiled ? Math.floor(k / across) * th : k * th, cw = Math.min(tw, w - x0), fv = new DataView(raw.buffer, raw.byteOffset, raw.length);
    for (let r = 0; r < rows && y0 + r < h; r++) { const ro = r * tw * bps, oo = (y0 + r) * w + x0;
      if (pred === 3) { for (let i = 0; i < cw; i++) { const p = ro + i; sv.setUint8(0, raw[p]); sv.setUint8(1, raw[p + tw]); sv.setUint8(2, raw[p + 2 * tw]); sv.setUint8(3, raw[p + 3 * tw]); out[oo + i] = sv.getFloat32(0, false); } }
      else if (isFloat) for (let i = 0; i < cw; i++) out[oo + i] = fv.getFloat32(ro + i * 4, le);
      else for (let i = 0; i < cw; i++) out[oo + i] = sign ? fv.getInt16(ro + i * 2, le) : fv.getUint16(ro + i * 2, le); }
  }
  const nd = tags[42113] ? parseFloat(tags[42113][0]) : NaN;
  return { w, h, data: out, nodata: Number.isFinite(nd) ? nd : null };
}
