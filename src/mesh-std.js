// The GEO-VR mesh standard (version 1): one way every 3D scan is saved, so a room or rock scanned on the phone opens the
// same way on a computer, in a headset and in Scan and compare. The rules in plain words are in docs/MESHES.md.
//   - The file is glTF 2.0 binary (.glb): Blender, Windows' 3D Viewer, three.js, Unity and the headsets all open it.
//   - Metres; y is up; -z points to true north; x to the east. The scan's middle is at x = z = 0, its floor at y = 0.
//   - The file says what it is, where its shape came from and how accurate it is (rule C8), under asset.extras.geovr.
//   - The file holds NO place: no GPS position. Where it was made is kept only in the .json beside it on the phone, as an
//     OGC GeoPose (geoPose below), so a shared .glb never gives away where someone was.
// This file has no page or thread of its own: src/scans.js stamps every .glb it writes, and checkGlb is used by
// tests/mesh.test.cjs and scripts/check-mesh.cjs (node scripts/check-mesh.cjs some.glb) to check any file.
import { SOURCES } from './sources.js';

export const MESH_STD = 1;
export const FRAME = { units: 'm', up: '+y', north: '-z', east: '+x', origin: 'middle of the scan at x = z = 0, its lowest point (the floor or table) at y = 0' };
// the kinds of mesh, and which entry of src/sources.js says where each comes from and how accurate it is
export const KINDS = {
  scan: { source: 'scans', maxM: 300, what: 'a room or a patch of ground, from Tools: LiDAR scan (iPhone app)' },
  rock: { source: 'scans', maxM: 3, what: 'a rock or object close up, from Scan a rock (rock.html, iPhone app)' },
  'photo-scan': { source: 'scans', maxM: 3, what: "a rock or object from photos (Apple's Object Capture, iPhone app)" },
  model: { source: 'aircraft', maxM: 100, what: 'a model made by hand or from code (Blender), at true size: a plane, a drone (assets/models)' }, /* (8 Dec: the F-104 for jet flight) */
};

// the block every .glb carries under asset.extras.geovr
export function stdHeader(kind, made) {
  const k = KINDS[kind] ? kind : 'scan', src = SOURCES.find((s) => s.id === KINDS[k].source) || {};
  return { standard: 'geo-vr-mesh', v: MESH_STD, kind: k, what: KINDS[k].what, ...FRAME, made: made || new Date().toISOString(),
    source: { id: src.id || KINDS[k].source, from: src.from || '', accuracy: src.accuracy || src.short || '' }, place: 'not in this file (kept on the phone only)' };
}

// where a scan was made, as an OGC GeoPose 1.0 "Basic-Quaternion" (https://www.ogc.org/standards/geopose): the GPS
// position, and the turn from east-north-up to this file's frame (x east, y up, z south: a quarter turn about east).
// For the .json beside the scan only, never the .glb. h is the phone's GPS height above sea level as the phone gives it
// (GeoPose asks for height above the WGS 84 ellipsoid: up to about 100 m different; noted in 'note').
export function geoPose(g) {
  if (!g || !isFinite(g.lat) || !isFinite(g.lon)) return null;
  const r = Math.SQRT1_2;
  return { position: { lat: g.lat, lon: g.lon, h: isFinite(g.alt) ? g.alt : 0 }, quaternion: { x: r, y: 0, z: 0, w: r },
    note: 'GeoPose 1.0 Basic-Quaternion; h is GPS height above sea level, not the ellipsoid; position good to about ' + (isFinite(g.acc) ? Math.round(g.acc) + ' m' : '5 to 10 m') };
}

// ---------- checking a file ----------
// anything that looks like a place: a lat/lon/gps key, or two numbers with 4 or more decimals side by side
const PLACE = [/"(lat|lon|lng|latitude|longitude|gps|geopose)"\s*:/i, /-?\d{2,3}\.\d{4,}\s*,\s*-?\d{2,3}\.\d{4,}/];
// checkGlb(bytes) -> { ok, problems: [plain words], header, counts }. It reads the file; it changes nothing.
export function checkGlb(u8) {
  const problems = [], bad = (s) => problems.push(s);
  if (!u8 || u8.byteLength < 28) return { ok: false, problems: ['Too short to be a glTF binary file.'] };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) return { ok: false, problems: ['Not a glTF binary file (.glb).'] };
  if (dv.getUint32(4, true) !== 2) bad('Not glTF version 2.');
  if (dv.getUint32(8, true) !== u8.byteLength) bad('The length written in the file does not match its size.');
  const jl = dv.getUint32(12, true); if (dv.getUint32(16, true) !== 0x4e4f534a) return { ok: false, problems: ['The first part is not the JSON part.'] };
  const text = new TextDecoder().decode(u8.subarray(20, 20 + jl)); let json;
  try { json = JSON.parse(text); } catch (e) { return { ok: false, problems: ['Its JSON part does not read.'] }; }
  const binAt = 20 + jl, binLen = u8.byteLength > binAt + 8 ? dv.getUint32(binAt, true) : 0, bin = binLen ? u8.subarray(binAt + 8, binAt + 8 + binLen) : new Uint8Array(0);
  if (!json.asset || json.asset.version !== '2.0') bad('asset.version is not "2.0".');
  const h = json.asset && json.asset.extras && json.asset.extras.geovr;
  if (!h) bad('No asset.extras.geovr: the file does not say what it is, its frame, or its source.');
  else {
    if (h.standard !== 'geo-vr-mesh' || h.v !== MESH_STD) bad('The standard is not geo-vr-mesh version ' + MESH_STD + '.');
    if (!KINDS[h.kind]) bad('Unknown kind "' + h.kind + '".');
    for (const k of ['units', 'up', 'north', 'east']) if (h[k] !== FRAME[k]) bad('Frame: ' + k + ' is "' + h[k] + '", not "' + FRAME[k] + '".');
    if (!h.source || !SOURCES.some((s) => s.id === h.source.id)) bad('The source is not one named in src/sources.js (rule C8).');
    if (!h.source || !h.source.accuracy) bad('No accuracy given (rule C8).');
  }
  if (PLACE.some((re) => re.test(text))) bad('The file holds what looks like a place (a GPS position): it must stay in the .json beside it.');
  const counts = { meshes: 0, points: 0, triangles: 0, size: null }, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of json.meshes || []) for (const pr of m.primitives || []) { counts.meshes++;
    const pa = json.accessors && json.accessors[pr.attributes && pr.attributes.POSITION];
    if (!pa || pa.componentType !== 5126 || pa.type !== 'VEC3') { bad('A part has no POSITION of three 32-bit numbers.'); continue; }
    if (!pa.min || !pa.max) bad('POSITION has no min and max (headsets and 3D Tiles need them).');
    else for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pa.min[k]); hi[k] = Math.max(hi[k], pa.max[k]); }
    counts.points += pa.count;
    if (pr.indices == null) { counts.triangles += pa.count / 3; continue; }
    const ia = json.accessors[pr.indices], bv = ia && json.bufferViews[ia.bufferView];
    if (!ia || !bv) { bad('The triangle list is missing.'); continue; }
    counts.triangles += ia.count / 3;
    const T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[ia.componentType];
    if (!T) { bad('The triangle list is not whole numbers.'); continue; }
    const off = (bv.byteOffset || 0) + (ia.byteOffset || 0), end = off + ia.count * T.BYTES_PER_ELEMENT;
    if (end > bin.byteLength) { bad('The triangle list runs past the end of the file.'); continue; }
    const idx = new T(bin.slice(off, end).buffer); let top = 0; for (let i = 0; i < idx.length; i++) if (idx[i] > top) top = idx[i];
    if (idx.length && top >= pa.count) bad('A triangle points past the last point.');
  }
  if (!counts.meshes) bad('No mesh in the file.');
  if (isFinite(lo[0])) { counts.size = [0, 1, 2].map((k) => Math.round((hi[k] - lo[k]) * 1000) / 1000);
    const most = (h && KINDS[h.kind] && KINDS[h.kind].maxM) || 1000; /* (a LiDAR scan reaches about 5 m round a walk; a rock fits a table) */
    if (counts.size.some((v) => v > most)) bad('Over ' + most + ' m across for a ' + ((h && h.kind) || 'mesh') + ': is it in metres?');
    if (Math.abs(lo[1]) > 0.05) bad('The lowest point is ' + lo[1].toFixed(3) + ' m, not on the floor at y = 0.');
    if (Math.abs((lo[0] + hi[0]) / 2) > 0.05 || Math.abs((lo[2] + hi[2]) / 2) > 0.05) bad('The middle is not at x = z = 0.'); }
  return { ok: !problems.length, problems, header: h || null, counts };
}
