// (0.11.12) My drones, step 1: what a drone's 3D file is, checked before anything is drawn (Brian, 8 Dec 2026: "build a
// way to import 3-d model drones and have the ability to test them in the engine"; spec: the Claude Doc "GEO-VR drone
// import and test: spec"). Plain sums with no three.js, so tests/drones.test.cjs runs them in Node.
//
//   sniff(bytes, size)          which kind of 3D file this is, from its contents (never its name), or the plain reason
//                               it cannot be used. size: the file's size in bytes (checked first, before reading it)
//   guessUnits(format, span)    how many metres one of the file's units is: glTF says metres, .obj and .stl say nothing,
//                               so the unit that makes a drone of a likely size is taken, and the page asks to confirm
//   upAxis(format, size)        which of the file's axes points up: y for glTF (its rule); the thinnest for .obj and .stl
//                               (a drone is wider than it is tall; CAD files are often z up)
//   spanOf(size)                the width across the arms: the larger of the two flat sides, in the file's units
//   factsLine(d)                "35 cm across, 9 cm tall, 48,000 triangles" for the page
export const MAX_MB = 50, MAX_BYTES = MAX_MB * 1024 * 1024;
export const SIMPLIFY_TRIS = 500000; /* (over this, flying it simplifies it first: smooth before sharp) */
export const SPAN_MIN = 0.05, SPAN_MAX = 3, SPAN_LIKELY = 0.35; /* (metres across the arms: a tiny whoop to a big lifter; a 5-inch racer or a camera quad is about 0.35) */
export const FORMATS = { glb: 'glTF binary (.glb)', gltf: 'glTF (.gltf)', obj: 'Wavefront (.obj)', stl: 'STL (.stl)' };
export const ACCEPT = '.glb,.gltf,.obj,.stl,model/gltf-binary,model/gltf+json,model/obj,model/stl';
const NOT_3D = 'This isn\'t a 3D model GEO-VR can open. It takes .glb, .gltf, .obj and .stl files.';

const text = (u8, n) => { let s = ''; const k = Math.min(u8.length, n); for (let i = 0; i < k; i++) s += String.fromCharCode(u8[i]); return s; };

export function sniff(u8, size) {
  size = size == null ? (u8 ? u8.length : 0) : size;
  if (!(size > 0)) return { ok: false, problem: 'This file is empty.' };
  if (size > MAX_BYTES) return { ok: false, problem: 'This file is too big for the phone: ' + Math.round(size / 1048576) + ' MB, and the limit is ' + MAX_MB + ' MB. Export it with fewer triangles or smaller pictures.' };
  if (!u8 || u8.length < 4) return { ok: false, problem: NOT_3D };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) === 0x46546c67) return { ok: true, format: 'glb' }; /* ('glTF') */
  // binary STL: 80 bytes of header, a count, then 50 bytes a triangle (the header may begin with "solid" too, so the sum decides)
  if (u8.length >= 84) { const n = dv.getUint32(80, true); if (n > 0 && 84 + n * 50 === u8.length) return { ok: true, format: 'stl' }; }
  const head = text(u8, 4096).replace(/^﻿/, ''), t = head.trimStart();
  if (/^solid\b/.test(t) && /facet\s+normal|vertex\s/.test(head)) return { ok: true, format: 'stl' };
  if (t[0] === '{' && /"asset"\s*:/.test(head)) {
    // a .gltf whose buffers are other files cannot be opened alone
    let j = null; try { j = JSON.parse(new TextDecoder().decode(u8)); } catch (e) { return { ok: false, problem: 'This .gltf file is damaged (it is not complete JSON).' }; }
    const outside = [...(j.buffers || []), ...(j.images || [])].some((b) => b && b.uri && !/^data:/.test(b.uri));
    if (outside) return { ok: false, problem: 'This .gltf needs other files that sit beside it. Export it as one .glb file instead (Blender: File, Export, glTF 2.0, format glTF Binary).' };
    return { ok: true, format: 'gltf' };
  }
  if (!head.includes('\0') && /^\s*v\s+[-+]?[\d.]+(e[-+]?\d+)?\s+[-+]?[\d.]/im.test(head)) return { ok: true, format: 'obj' }; /* (text with vertex lines; its faces come later) */
  return { ok: false, problem: NOT_3D };
}

export function spanOf(size) { return Math.max(size[0], size[2]); }

// size: the box in the file's own units, already stood up (x, y up, z)
export function guessUnits(format, span) {
  if (!(span > 0)) return { unit: 'm', m: 1, sure: false };
  const fits = (m) => span * m >= SPAN_MIN && span * m <= SPAN_MAX;
  if ((format === 'glb' || format === 'gltf') && fits(1)) return { unit: 'm', m: 1, sure: true };
  const units = [['mm', 0.001], ['cm', 0.01], ['in', 0.0254], ['m', 1]];
  let best = units[0], bestD = Infinity;
  for (const u of units) { const d = Math.abs(Math.log(span * u[1] / SPAN_LIKELY)); if (fits(u[1]) && d < bestD) { best = u; bestD = d; } }
  if (bestD === Infinity) for (const u of units) { const d = Math.abs(Math.log(span * u[1] / SPAN_LIKELY)); if (d < bestD) { best = u; bestD = d; } }
  return { unit: best[0], m: best[1], sure: false };
}

export function upAxis(format, size) {
  if (format === 'glb' || format === 'gltf') return 1;
  let k = 0; for (let i = 1; i < 3; i++) if (size[i] < size[k]) k = i;
  return k;
}

const cm = (m) => (m < 1 ? (m * 100).toFixed(m < 0.1 ? 1 : 0) + ' cm' : m.toFixed(2) + ' m');
export function factsLine(d) {
  const s = d.size || [0, 0, 0], tris = d.tris || 0;
  return cm(spanOf(s)) + ' across, ' + cm(s[1]) + ' tall, ' + tris.toLocaleString('en-US') + ' triangles' + (tris > SIMPLIFY_TRIS ? ' (it will be simplified to fly smoothly)' : '');
}
