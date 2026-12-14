// (hab 3) The balloon: how much gas, how hard it pulls, where it bursts, and the climb drifting with the wind. One job.
// The method is the Cambridge University Spaceflight (CUSF) burst calculator's: pick the gas volume that gives the
// climb rate asked for (drag coefficient 0.3), then the balloon bursts where that gas, swelling as the pressure falls,
// reaches the maker's burst diameter. Pure sums (tests/hab.test.cjs).
//   size({ balloonG, payloadKg, gas: 'He' | 'H2', climb })  -> { fillM3, neckLiftKg, freeLiftKg, burstM }
//   climb(profile, topM, climbRate, dt) -> { e, n, t, track: [{ e, n, h, t }] }   drift from the launch, m and s
import { isa, heightAt } from './atmosphere.js';
import { windAt } from './winds.js';
// Burst diameters (m) the makers list (Kaymont / Totex). Real bursts scatter by about +-2 km.
export const BURST_D = { 600: 6.02, 800: 7.0, 1000: 7.86, 1200: 8.63, 1500: 9.44, 2000: 10.54 };
export const GAS_RHO = { He: 0.1786, H2: 0.0899 }, CD = 0.3;
export function size({ balloonG = 1200, payloadKg = 2.0, gas = 'He', climb = 5 } = {}) {
  const rho0 = isa(0).rho, rg = GAS_RHO[gas] * rho0 / 1.225, g = 9.80665;
  let V = 1;
  for (let k = 0; k < 200; k++) {
    const r = Math.cbrt(3 * V / (4 * Math.PI)), A = Math.PI * r * r, free = V * (rho0 - rg) - (balloonG / 1000 + payloadKg);
    if (free <= 0) { V *= 1.1; continue; }
    V *= Math.sqrt(climb / Math.sqrt(2 * free * g / (CD * rho0 * A)));
  }
  const d = BURST_D[balloonG]; if (!d) throw new Error('No burst size for a ' + balloonG + ' g balloon: use one of ' + Object.keys(BURST_D).join(', '));
  const Vb = 4 / 3 * Math.PI * (d / 2) ** 3;
  return { fillM3: V, neckLiftKg: V * (rho0 - rg) - balloonG / 1000, freeLiftKg: V * (rho0 - rg) - balloonG / 1000 - payloadKg, burstM: heightAt(101325 * V / Vb) };
}
export function climb(profile, topM, climbRate = 5, dt = 2) {
  let e = 0, n = 0, h = 0, t = 0; const track = [{ e, n, h, t }];
  while (h < topM) { const w = windAt(profile, h); e += w.e * dt; n += w.n * dt; h = Math.min(topM, h + climbRate * dt); t += dt; if (t % 60 < dt) track.push({ e, n, h, t }); }
  track.push({ e, n, h, t }); return { e, n, t, track };
}
