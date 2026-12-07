// (LiDAR step 2) Strike and dip: the way a rock face, a bed or a joint leans, the field geologist's two numbers.
// A pinch on a scanned model picks a spot; the scan's points within 15 cm of it are fitted with a flat plane (the
// least-squares plane: the direction in which the points spread least is the plane's normal), and the plane's lean is
// read against true north:
// - dip: how steeply the face leans from level, 0 to 90 degrees
// - dip direction: the compass bearing it leans down toward, 0 to 360 degrees from true north
// - strike: the bearing of a level line on the face, 90 degrees anticlockwise from the dip direction (right-hand rule)
// The fit also says how flat the patch is (the points' spread off the plane), so a lumpy patch is not read as a face.

// the eigenvalues and eigenvectors of a 3 by 3 symmetric matrix (Jacobi's method; a few sweeps are enough)
export function eig3(a) {
  const A = [[a[0], a[1], a[2]], [a[1], a[3], a[4]], [a[2], a[4], a[5]]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) {
    const off = A[0][1] ** 2 + A[0][2] ** 2 + A[1][2] ** 2; if (off < 1e-30) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(A[p][q]) < 1e-30) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  return [0, 1, 2].map((i) => ({ val: A[i][i], vec: [V[0][i], V[1][i], V[2][i]] })).sort((x, y) => x.val - y.val);
}

// the plane through the points (a flat array x, y, z, ...): its middle, its normal (pointing up), the spread off it
// (metres, root mean square) and how flat it is (the smallest spread over the next: under about 0.05 is a clean face)
export function fitPlane(pts) {
  const n = pts.length / 3; if (n < 6) return null;
  let cx = 0, cy = 0, cz = 0; for (let i = 0; i < n; i++) { cx += pts[i * 3]; cy += pts[i * 3 + 1]; cz += pts[i * 3 + 2]; } cx /= n; cy /= n; cz /= n;
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let i = 0; i < n; i++) { const x = pts[i * 3] - cx, y = pts[i * 3 + 1] - cy, z = pts[i * 3 + 2] - cz; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
  const e = eig3([xx / n, xy / n, xz / n, yy / n, yz / n, zz / n]); let v = e[0].vec; if (v[1] < 0) v = v.map((x) => -x);
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return { at: [cx, cy, cz], normal: [v[0] / l, v[1] / l, v[2] / l], rms: Math.sqrt(Math.max(0, e[0].val)), flat: Math.max(0, e[0].val) / Math.max(1e-12, e[1].val), points: n };
}

// strike and dip from an upward normal in the view's frame (y up), where true north is the frame's -z turned by
// northYaw about y (as the terrain is: world.rotation.y = northYaw). For a saved scan (-z is true north) it is 0.
const deg = (r) => (r * 180) / Math.PI, wrap = (d) => ((Math.round(d) % 360) + 360) % 360;
export function strikeDip(normal, northYaw = 0) {
  const [nx, ny, nz] = normal, dip = deg(Math.acos(Math.min(1, Math.abs(ny))));
  if (Math.hypot(nx, nz) < 1e-6) return { dip: 0, dipDir: null, strike: null };
  // the horizontal part of the upward normal points down the slope; turn it back so -z is north, then read its bearing
  const c = Math.cos(-northYaw), s = Math.sin(-northYaw), x = c * nx + s * nz, z = -s * nx + c * nz;
  const dipDir = wrap(deg(Math.atan2(x, -z)));
  return { dip: Math.round(dip), dipDir, strike: wrap(dipDir - 90) };
}
const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compassPoint = (d) => POINTS[Math.round(d / 22.5) % 16];
export const three = (d) => String(d).padStart(3, '0');
// the words for the view and the saved note, as a geologist writes them: dip direction / dip, then strike
export function dipWords(sd) {
  if (sd.dipDir === null || sd.dip < 1) return 'Level (dip under 1 degree)';
  return 'Dip ' + sd.dip + '° toward ' + three(sd.dipDir) + '° (' + compassPoint(sd.dipDir) + '); strike ' + three(sd.strike) + '°';
}
