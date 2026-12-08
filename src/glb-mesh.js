// (F-104 plane) Reads a small .glb (glTF 2.0 binary) into one coloured mesh, with no three.js and no loader: what jet flight's
// plane needs from assets/models/f104.glb, and the same shape My drones bakes ({ pos, col, idx }: positions in metres,
// colours as 0-255 RGBA in sRGB, triangle list), so one builder can draw either. Workers cannot use three's GLTFLoader
// without an import map, and a model made to the mesh standard (docs/MESHES.md) needs none of its extras.
// It reads: every mesh of every node (with the node's own move, turn and size, one level deep), POSITION, NORMAL (if every part has
// it: smooth shading as made), the triangle list (or none), and each part's colour from its material's baseColorFactor (or COLOR_0 if the part has it). Not read:
// pictures (textures), Draco or meshopt squeezing, skins and animations. Pure: Node can run it (tests/aircraft.test.cjs).
const lin2srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function glbMesh(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 28 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('Not a glTF binary file (.glb).');
  const jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl))), b0 = 20 + jl;
  const bin = u8.byteLength > b0 + 8 ? u8.subarray(b0 + 8, b0 + 8 + dv.getUint32(b0, true)) : new Uint8Array(0);
  if ((json.extensionsUsed || []).some((e) => /draco|meshopt/i.test(e))) throw new Error('The model is squeezed (Draco or meshopt): save it plain.');
  const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array, 5120: Int8Array, 5122: Int16Array };
  const read = (i) => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], C = T[a.componentType], n = N[a.type], st = bv.byteStride || n * C.BYTES_PER_ELEMENT, out = new Float32Array(a.count * n);
    const at = (bv.byteOffset || 0) + (a.byteOffset || 0), d = new DataView(bin.buffer, bin.byteOffset + at), sz = C.BYTES_PER_ELEMENT, max = { 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType];
    const get = { 1: (o) => d.getUint8(o), 2: (o) => d.getUint16(o, true), 4: (o) => (C === Float32Array ? d.getFloat32(o, true) : d.getUint32(o, true)) }[sz];
    for (let k = 0; k < a.count; k++) for (let j = 0; j < n; j++) { let v = get(k * st + j * sz); if (a.normalized && max) v /= max; out[k * n + j] = v; }
    return { v: out, n }; };
  const pos = [], nrm = [], col = [], idx = []; let base = 0, allN = true;
  const nodes = json.nodes && json.nodes.length ? json.nodes.filter((n) => n.mesh != null) : (json.meshes || []).map((m, i) => ({ mesh: i }));
  for (const nd of nodes) {
    const t = nd.translation || [0, 0, 0], s = nd.scale || [1, 1, 1], q = nd.rotation || [0, 0, 0, 1];
    const turnN = (x, y, z) => { const a = turn(x, y, z), o = turn(0, 0, 0), d = [a[0] - o[0], a[1] - o[1], a[2] - o[2]], l = Math.hypot(...d) || 1; return d.map((v) => v / l); };
    const turn = (x, y, z) => { x *= s[0]; y *= s[1]; z *= s[2]; const [qx, qy, qz, qw] = q, ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
      return [ix * qw + iw * -qx + iy * -qz - iz * -qy + t[0], iy * qw + iw * -qy + iz * -qx - ix * -qz + t[1], iz * qw + iw * -qz + ix * -qy - iy * -qx + t[2]]; };
    for (const pr of json.meshes[nd.mesh].primitives || []) {
      if (pr.mode != null && pr.mode !== 4) continue; /* (triangles only) */
      const p = read(pr.attributes.POSITION).v, n = p.length / 3, m = pr.material != null && json.materials ? json.materials[pr.material] : null;
      const bc = (m && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor) || [0.8, 0.8, 0.8, 1], vc = pr.attributes.COLOR_0 != null ? read(pr.attributes.COLOR_0) : null;
      const nn = pr.attributes.NORMAL != null ? read(pr.attributes.NORMAL).v : null; if (!nn) allN = false;
      for (let k = 0; k < n; k++) { pos.push(...turn(p[k * 3], p[k * 3 + 1], p[k * 3 + 2])); if (nn) nrm.push(...turnN(nn[k * 3], nn[k * 3 + 1], nn[k * 3 + 2]));
        for (let j = 0; j < 3; j++) col.push(Math.round(255 * lin2srgb(Math.min(1, bc[j] * (vc ? vc.v[k * vc.n + j] : 1))))); col.push(255); }
      if (pr.indices != null) { const ii = read(pr.indices).v; for (let k = 0; k < ii.length; k++) idx.push(base + ii[k]); } else for (let k = 0; k < n; k++) idx.push(base + k);
      base += n;
    }
  }
  if (!idx.length) throw new Error('No triangles in the model.');
  return { pos: new Float32Array(pos), nrm: allN && nrm.length === pos.length ? new Float32Array(nrm) : null, col: new Uint8Array(col), idx: base > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), tris: idx.length / 3, asset: json.asset || {} };
}
