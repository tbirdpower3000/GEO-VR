// (0.11.15, app 9, Brian 8 Dec: "I want the tiles") The page's aerial photos for the Swift view: one picture over each
// place's whole ground, stitched from the same photo tiles the page drapes (src/layers.js, USGS National Map imagery,
// two zoom steps finer than the heights: about 10 m a pixel over a 20 km place), sent to the app as op placePic. And the
// tiles string ("z/x0-x1/y0-y1") for Where I am, three height tiles across round a spot, as sites.json has for the
// places. The spot is never kept or sent anywhere but to the map services, as the page itself does.
import { LAYERS } from './layers.js';

export const PHOTO_SOURCE = 'Aerial photos: USGS National Map (imagery only); public domain, about 10 m a pixel in the Swift view';

// '12/656-658/1453-1455' -> { z, x0, x1, y0, y1 }
export function parseTiles(s) {
  const m = /^(\d+)\/(\d+)-(\d+)\/(\d+)-(\d+)$/.exec(String(s || ''));
  return m ? { z: +m[1], x0: +m[2], x1: +m[3], y0: +m[4], y1: +m[5] } : null;
}

// three tiles across at zoom 12 round a spot, and their width in metres
export function tilesAround(lat, lon, z = 12) {
  const n = 2 ** z, x = Math.floor(((lon + 180) / 360) * n), r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  const sizeM = Math.round(((40075016.686 * Math.cos(r)) / n) * 3);
  return { tiles: z + '/' + (x - 1) + '-' + (x + 1) + '/' + (y - 1) + '-' + (y + 1), sizeM };
}

// the photo over a place, as a JPEG in base64 (null if too few tiles came)
export async function placePhoto(tiles, { px = 2048, finer = 2, quality = 0.82, at = 6 } = {}) {
  const t = parseTiles(tiles); if (!t || typeof OffscreenCanvas === 'undefined') return null;
  const L = LAYERS.imagery, z = Math.min(L.maxZ || 16, t.z + finer), k = 2 ** (z - t.z);
  const cols = (t.x1 - t.x0 + 1) * k, rows = (t.y1 - t.y0 + 1) * k, cw = px / cols, ch = px / rows;
  const cv = new OffscreenCanvas(px, px), g = cv.getContext('2d'); g.fillStyle = '#6b6152'; g.fillRect(0, 0, px, px);
  const jobs = []; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) jobs.push([i, j]);
  let got = 0, next = 0;
  const one = async () => { while (next < jobs.length) { const [i, j] = jobs[next++];
    try { const r = await fetch(L.url(z, t.x0 * k + i, t.y0 * k + j)); if (!r.ok) continue;
      const im = await createImageBitmap(await r.blob()); g.drawImage(im, i * cw, j * ch, cw + 0.5, ch + 0.5); im.close && im.close(); got++; } catch (e) {} } };
  await Promise.all(Array.from({ length: at }, one)); /* (a few at a time) */
  if (got < jobs.length * 0.5) return null;
  const blob = await cv.convertToBlob({ type: 'image/jpeg', quality }), u8 = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return { b64: btoa(s), tiles: got, of: jobs.length, bytes: u8.length };
}
