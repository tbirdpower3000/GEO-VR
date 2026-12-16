// (hab 1) The air at any height up to 47 km: the International Standard Atmosphere (ICAO / US Standard Atmosphere 1976,
// the same numbers). Brian, 14 Dec 2026: the balloon-launched glider from the "space" project, "can we make this
// modular". One job: temperature, pressure, density, the speed of sound and the air's stickiness at a height. Pure sums,
// no three.js, so tests/hab.test.cjs runs them in Node. Used by src/hab/balloon.js, src/hab/glider.js and the mission.
//   isa(h)   h: metres above sea level (geopotential) -> { T K, p Pa, rho kg/m3, a m/s, mu Pa s }
// Above 47 km it holds the 47 km values (nothing in GEO-VR flies higher); below 0 it runs on the first layer.
export const G0 = 9.80665, R = 287.053, GAMMA = 1.4;
// layer bases: height m, temperature K, lapse rate K/m, pressure Pa (from the 1976 tables)
export const LAYERS = [[0, 288.15, -0.0065, 101325], [11000, 216.65, 0, 22632.06], [20000, 216.65, 0.001, 5474.889], [32000, 228.65, 0.0028, 868.0187], [47000, 270.65, 0, 110.9063]];
export function isa(h) {
  h = Math.min(h, 47000); let i = 0;
  while (i < LAYERS.length - 1 && h >= LAYERS[i + 1][0]) i++;
  const [hb, Tb, L, pb] = LAYERS[i], T = Tb + L * (h - hb);
  const p = L === 0 ? pb * Math.exp(-G0 * (h - hb) / (R * Tb)) : pb * Math.pow(T / Tb, -G0 / (L * R));
  return { T, p, rho: p / (R * T), a: Math.sqrt(GAMMA * R * T), mu: 1.458e-6 * T ** 1.5 / (T + 110.4) };
}
// heightAt(p): the height where the pressure is p (Pa), for a balloon's burst; 0 to 47 km
export function heightAt(p) {
  let lo = 0, hi = 47000;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (isa(m).p > p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
