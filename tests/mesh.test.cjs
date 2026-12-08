// The GEO-VR mesh standard (docs/MESHES.md, src/mesh-std.js), checked with no browser in under a second:
// a room scan and a rock scan made by the app's own .glb writer (src/scans.js) pass the standard, never carry the GPS
// position even when a caller passes it, read back the same, and the checker catches files that break the rules.
//   node tests/mesh.test.cjs
const path = require('path'), { pathToFileURL } = require('url');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const src = (f) => import(pathToFileURL(path.join(__dirname, '..', 'src', f)).href);
(async () => {
  const { toGlb, fromGlb, scanInfo } = await src('scans.js'), { checkGlb, geoPose, stdHeader, FRAME } = await src('mesh-std.js');
  // a made-up 4 m by 3 m room, 2.5 m high: a floor and one wall, middle at x = z = 0, floor at y = 0
  const room = { pos: new Float32Array([-2, 0, -1.5, 2, 0, -1.5, 2, 0, 1.5, -2, 0, 1.5, -2, 2.5, -1.5, 2, 2.5, -1.5]), col: new Uint8Array(24).fill(200), idx: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 1, 5, 0, 5, 4]), size: [4, 2.5, 3] };
  const gps = { lat: 46.2, lon: -122.19, acc: 6, alt: 1200, altAcc: 3 }; /* (a made-up spot at a public demo site, never a real walk) */
  const info = scanInfo(room, gps, 'test room');
  ok(info.geopose && info.geopose.position.lat === gps.lat && Math.abs(info.geopose.quaternion.x - Math.SQRT1_2) < 1e-9, 'the .json beside a scan carries the place as an OGC GeoPose too');
  let r = checkGlb(toGlb(room, info)); /* (the whole info, gps and geopose included: toGlb must leave them out itself) */
  ok(r.ok, 'a room scan from the app\'s writer passes the standard' + (r.ok ? ' (' + r.counts.points + ' points, ' + r.counts.size.join(' x ') + ' m)' : ': ' + r.problems.join(' ')));
  ok(r.header && r.header.kind === 'scan' && r.header.units === 'm' && r.header.up === '+y' && r.header.north === '-z', 'it says it is a scan, in metres, y up, -z north');
  ok(r.header && r.header.source.id === 'scans' && /cm/.test(r.header.source.accuracy), 'it names its source and accuracy from src/sources.js (rule C8): ' + (r.header && r.header.source.accuracy));
  const txt = new TextDecoder().decode(toGlb(room, info));
  ok(!/46\.2|122\.19|"gps"|"geopose"/.test(txt), 'the .glb holds no GPS position, though the caller passed it');
  const back = fromGlb(toGlb(room, info)); ok(back.pos.length === room.pos.length && back.idx.length === room.idx.length && back.extras.geovr && back.extras.note === 'test room', 'it reads back the same shape, with its note and standard block');
  // a rock, 12 cm across, on the table at y = 0
  const rock = { pos: new Float32Array([-0.06, 0, -0.05, 0.06, 0, -0.05, 0, 0, 0.05, 0, 0.08, 0]), col: new Uint8Array(16).fill(120), idx: new Uint32Array([0, 1, 2, 0, 1, 3, 1, 2, 3, 2, 0, 3]), size: [0.12, 0.08, 0.1] };
  const ri = scanInfo(rock, null, ''); ri.kind = 'rock'; r = checkGlb(toGlb(rock, ri));
  ok(r.ok && r.header.kind === 'rock', 'a rock scan passes the standard as kind "rock"' + (r.ok ? '' : ': ' + r.problems.join(' ')));
  // what the checker must catch
  const plain = toGlb(room, {}); r = checkGlb(plain); ok(r.ok, 'a scan with no info still gets the standard block');
  const leak = (() => { const u = toGlb(room, {}), dv = new DataView(u.buffer), jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(u.subarray(20, 20 + jl)));
    j.asset.extras.where = { lat: 1 }; delete j.asset.extras.geovr; j.asset.extras.spot = [10.5, -20.5].map((v) => v.toFixed(5)).join(', '); /* (a made-up pair, built here so the location scan of the code stays clean) */
    const jb = new TextEncoder().encode(JSON.stringify(j)), pad = (x) => (x + 3) & ~3, bin = u.subarray(20 + jl), out = new Uint8Array(20 + pad(jb.length) + bin.length), o = new DataView(out.buffer);
    out.set(u.subarray(0, 20)); out.fill(0x20, 20, 20 + pad(jb.length)); out.set(jb, 20); out.set(bin, 20 + pad(jb.length)); o.setUint32(8, out.length, true); o.setUint32(12, pad(jb.length), true); return out; })();
  r = checkGlb(leak); ok(!r.ok && r.problems.some((p) => /place/.test(p)) && r.problems.some((p) => /extras\.geovr/.test(p)), 'a file with a position in it, or no standard block, fails (' + r.problems.length + ' problems)');
  const cm = { ...room, pos: room.pos.map((v) => v * 100) }; r = checkGlb(toGlb(cm, {})); ok(!r.ok && r.problems.some((p) => /in metres/.test(p)), 'a room drawn in centimetres fails (' + r.problems.join(' ') + ')');
  const lifted = { ...room, pos: room.pos.map((v, i) => i % 3 === 1 ? v + 1 : v) }; r = checkGlb(toGlb(lifted, {})); ok(!r.ok && r.problems.some((p) => /floor/.test(p)), 'a scan floating 1 m above the floor fails');
  ok(!checkGlb(new Uint8Array(40)).ok, 'something that is not a .glb fails');
  ok(stdHeader('nonsense').kind === 'scan' && FRAME.north === '-z' && geoPose(null) === null, 'unknown kinds fall back to "scan"; no GPS means no GeoPose');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL the mesh test ran: ' + e.message); process.exit(1); });
