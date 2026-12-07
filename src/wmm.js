// The World Magnetic Model (WMM2025, valid 2025 to 2030): how far magnetic north lies from true north at a spot on
// the Earth. The iPhone's compass, as Safari gives it (webkitCompassHeading), is measured from magnetic north (WebKit's
// WebCoreMotionManager.mm passes CLHeading's magneticHeading; checked 7 Dec 2026), so the view adds this to it. The
// sum is done on the phone; nothing about where you are is kept or sent. Coefficients: NOAA's WMM2025 (public domain),
// degree and order 12, in nanotesla and nanotesla a year, in the order g(1,0), g(1,1), g(2,0), ... (index n(n+1)/2+m).
const G = [0,-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,0.9,4.6,7.8,3,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,0.2,2,-1,-0.6,-0.9,1.5,0.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1,-0.2,2.6,-2,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7];
const H = [0,0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10,0,3.3,0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1,0,0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,0.7,1,-1.4,0,0.6,-0.1,0.8,0.1,-1,0.1,0.2];
const GD = [0,12,9.7,-11.6,-5.2,-8,-1.3,-4.2,0.4,-15.6,-1.6,-2.4,-6,5.6,-7,0.6,1.4,0,0.6,2.2,0.9,-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9,0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8,-0.1,0.2,0,0.5,-0.1,0.3,0.2,0,0.2,0,-0.1,0.1,0.3,-0.3,0,0.3,-0.1,0.1,-0.1,0.1,0,0.1,0.1,0,-0.3,0,-0.1,-0.1,0,0,0,0,0,0,0,-0.1,0,0,-0.1,-0.1,-0.1,-0.1,0,0,0,0,0,0,0.1,0,0,0,-0.1,0,-0.1];
const HD = [0,0,-21.5,0,-27.7,-12.1,0,4,-0.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-0.5,2.2,0.4,1.7,1.9,0,0.3,-1.6,-0.4,0.9,0.7,0.9,0,0.6,0.5,-0.8,0,-1,0.6,-0.2,0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2,0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1,0,0,0,-0.2,0.1,-0.1,0.1,0,-0.1,0.2,0,0,0,0.1,0,0.1,0,0,0.1,0,0,0,0,0,0,0,-0.1,0.1,0,0,0,0,0,0,0,-0.1];
const N = 12, EPOCH = 2025, D = Math.PI / 180;
// the declination in degrees (east of true north is positive) at a latitude and longitude in degrees, height in metres
export function declination(lat, lon, hM = 0, when = new Date()) {
  const t = when.getUTCFullYear() + (when - Date.UTC(when.getUTCFullYear(), 0, 1)) / 31557600000 - EPOCH;
  // the spot on the ellipsoid (WGS 84), as a distance from the Earth's middle and a geocentric latitude
  const A = 6378.137, F = 1 / 298.257223563, E2 = F * (2 - F), h = hM / 1000, phi = lat * D, sp = Math.sin(phi), cp = Math.cos(phi);
  const Rc = A / Math.sqrt(1 - E2 * sp * sp), p = (Rc + h) * cp, z = (Rc * (1 - E2) + h) * sp, r = Math.hypot(p, z), phic = Math.asin(z / r);
  const ct = Math.sin(phic), st = Math.max(1e-9, Math.cos(phic)), lam = lon * D, Re = 6371.2;
  // the associated Legendre functions (Gauss normalised) and their slopes, then Schmidt's factors
  const P = [], dP = [], S = []; for (let n = 0; n <= N; n++) { P.push(new Float64Array(N + 1)); dP.push(new Float64Array(N + 1)); S.push(new Float64Array(N + 1)); }
  P[0][0] = 1; S[0][0] = 1;
  for (let n = 1; n <= N; n++) { S[n][0] = (S[n - 1][0] * (2 * n - 1)) / n;
    for (let m = 1; m <= n; m++) S[n][m] = S[n][m - 1] * Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m));
    for (let m = 0; m <= n; m++) {
      if (n === m) { P[n][m] = st * P[n - 1][m - 1]; dP[n][m] = st * dP[n - 1][m - 1] + ct * P[n - 1][m - 1]; }
      else if (n === 1 && m === 0) { P[n][m] = ct; dP[n][m] = -st; }
      else { const K = n > 1 ? ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3)) : 0, p2 = n - 2 >= m ? P[n - 2][m] : 0, d2 = n - 2 >= m ? dP[n - 2][m] : 0;
        P[n][m] = ct * P[n - 1][m] - K * p2; dP[n][m] = ct * dP[n - 1][m] - st * P[n - 1][m] - K * d2; } } }
  let bt = 0, bp = 0, br = 0;
  for (let n = 1; n <= N; n++) { const ar = (Re / r) ** (n + 2);
    for (let m = 0; m <= n; m++) { const i = (n * (n + 1)) / 2 + m, g = (G[i] + t * GD[i]) * S[n][m], hh = (H[i] + t * HD[i]) * S[n][m], cm = Math.cos(m * lam), sm = Math.sin(m * lam);
      const t1 = g * cm + hh * sm, t2 = g * sm - hh * cm;
      bt -= ar * t1 * dP[n][m]; bp += ar * m * t2 * P[n][m]; br += ar * (n + 1) * t1 * P[n][m]; } }
  bp /= st; const ca = Math.cos(phi - phic), sa = Math.sin(phi - phic), bx = -bt * ca - br * sa, by = bp;
  return Math.atan2(by, bx) / D;
}
