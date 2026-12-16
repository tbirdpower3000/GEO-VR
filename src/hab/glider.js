// (hab 4) The glider after release: how fast it must fly in thin air, how fast it sinks, and the speed it picks for the
// wind. One job. Its figures come from its aircraft spec (docs/AIRCRAFT.md: massTakeoff, dragArea, and wingArea under
// otherFigures), so another airframe is a new .json, not new code. Pure sums (tests/hab.test.cjs).
// The sums: lift = weight, so airspeed v = sqrt(2 W / (rho S CL)); drag coefficient CD = f CD0 + k CL^2, where f is a
// labelled ASSUMPTION for thin, slow air (low Reynolds number): f = max(1, (150,000 / Re)^0.3). k is set so the best
// glide ratio at sea level is the spec's (or 12) at CL 0.6.
//   gliderOf(spec)              -> the plain numbers { m, S, c (mean chord: otherFigures.meanChord, else S / span), CD0, k }
//   polar(gl, h, CL)            -> { v, sink, Re, LD }   (airspeed and sink m/s)
//   bestFor(gl, h, headwind)    -> the CL, v and sink that carry it furthest over the ground into that wind
import { isa } from './atmosphere.js';
const G = 9.80665;
export function gliderOf(spec) {
  const f = (spec && spec.figures) || {}, o = (spec && spec.otherFigures) || {}, v = (b, k, d) => (b[k] && typeof b[k].value === 'number' ? b[k].value : d);
  const m = v(f, 'massTakeoff', 1.8), S = v(o, 'wingArea', 0.32), span = v(f, 'span', 1.2), CD0 = v(f, 'dragArea', 0.008) / S, LDmax = v(o, 'glideRatio', 12);
  const CLb = 0.6, k = (CLb / LDmax - CD0) / (CLb * CLb);   // at CL 0.6 the drag gives the best glide ratio
  return { m, S, c: v(o, 'meanChord', S / span), CD0, k: Math.max(k, 0.01) };
}
export function polar(gl, h, CL) {
  const { T, rho, mu } = isa(h), mu_ = mu, W = gl.m * G, v = Math.sqrt(2 * W / (rho * gl.S * CL)), Re = rho * v * gl.c / mu_;
  const CD = Math.max(1, (150e3 / Re) ** 0.3) * gl.CD0 + gl.k * CL * CL;
  return { v, sink: v * CD / CL, Re, LD: CL / CD, T };
}
export function bestFor(gl, h, headwind) {
  let b = null;
  for (let i = 1; i < 90; i++) { const CL = 0.1 + i * 0.01, p = polar(gl, h, CL), s = (p.v - headwind) / p.sink; if (!b || s > b.score) b = { score: s, CL, ...p }; }
  return b;
}
// cruise(gl, h, headwind, eta): the powered speed that costs least battery per metre over the ground into that wind
export function cruise(gl, h, headwind, eta = 0.45) {
  let b = null;
  for (let i = 30; i < 110; i++) { const CL = i / 100, p = polar(gl, h, CL); if (p.v <= headwind) continue; const P = gl.m * G * p.sink / eta, J = P / (p.v - headwind); if (!b || J < b.J) b = { J, P, CL, ...p }; }
  return b;
}
