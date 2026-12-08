// The GEO-VR aircraft spec standard (version 1): one way to say how a plane, a drone or a helicopter flies, kept as a .json
// beside its .glb (the mesh standard, src/mesh-std.js), so any flying thing in GEO-VR is described the same way. Brian,
// 8 Dec 2026: "can we use real flight characteristics from online too" and "lets standardize that". docs/AIRCRAFT.md has
// the rules in plain words.
//   - Each figure has a fixed unit (below), a value, the source it came from and how accurate it is (rule C8). A figure no
//     source gives is left out, or given as value null with a why; it is never made up.
//   - What the game chooses itself (a gentler turn for a phone in a viewer, for example) goes under "game", named as a
//     game choice, never among the real figures.
//   - Every source has a link, and a fix route: where to correct the figure at the source (C8).
//   - No place: the file never holds a GPS position.
// Pure: no three.js, no page; used by the view (src/view/jet-plane.js), tests/aircraft.test.cjs and
// scripts/check-aircraft.cjs (node scripts/check-aircraft.cjs some.json [its.glb]).

export const AIRCRAFT_STD = 1;
export const KINDS = ['plane', 'drone', 'helicopter', 'lander'];
// every figure the standard knows: its unit, and what it means
export const FIGURES = {
  length: { unit: 'm', what: 'nose to tail' },
  span: { unit: 'm', what: 'wing tip to wing tip (or rotor tip to tip)' },
  height: { unit: 'm', what: 'ground to the top, standing' },
  massEmpty: { unit: 'kg', what: 'empty' },
  massTakeoff: { unit: 'kg', what: 'a normal take-off (fuel or battery in)' },
  massMax: { unit: 'kg', what: 'the most it may take off at' },
  thrustMax: { unit: 'N', what: 'the most thrust (a jet with afterburner; a drone all motors)' },
  thrustDry: { unit: 'N', what: 'a jet without afterburner' },
  vMax: { unit: 'm/s', what: 'top speed (say at what height in the accuracy)' },
  vCruise: { unit: 'm/s', what: 'cruising speed' },
  vStall: { unit: 'm/s', what: 'slowest it flies (stall)' },
  climb: { unit: 'm/s', what: 'fastest climb, from low down' },
  descent: { unit: 'm/s', what: 'fastest safe descent (drones)' },
  ceiling: { unit: 'm', what: 'service ceiling, above sea level' },
  gMax: { unit: 'g', what: 'the most load it is built for' },
  rollRate: { unit: 'deg/s', what: 'fastest roll' },
  turnRate: { unit: 'deg/s', what: 'fastest steady turn' },
  range: { unit: 'km', what: 'how far on one load of fuel or battery' },
  batteryWh: { unit: 'Wh', what: 'battery size (drones)' },
  flightTime: { unit: 'min', what: 'time in the air on one battery or tank' },
  windMax: { unit: 'm/s', what: 'the strongest wind it can fly in (drones)' },
  motors: { unit: 'count', what: 'how many motors or rotors (drones)' },
  propDiameter: { unit: 'm', what: 'one propeller, tip to tip (drones)' },
  dragArea: { unit: 'm2', what: 'drag coefficient times the front area (Cd x A)' },
  hoverPower: { unit: 'W', what: 'power drawn to hover (drones)' },
  cameraFov: { unit: 'deg', what: 'its camera, corner to corner across (drones)' },
  massPdi: { unit: 'kg', what: 'mass when the powered descent starts (landers)' },
  fuelPdi: { unit: 'kg', what: 'descent propellant left when the powered descent starts (landers)' },
  propDescent: { unit: 'kg', what: 'descent propellant, full load (landers)' },
  isp: { unit: 's', what: 'specific impulse of the engine (rockets)' },
  throttleMin: { unit: 'fraction', what: 'the lowest throttle, as a share of thrustMax (0 to 1)' },
  throttleMax: { unit: 'fraction', what: 'the highest usable throttle, as a share of thrustMax (0 to 1)' },
  contactProbe: { unit: 'm', what: 'length of the probes that touch the ground first (landers)' },
};
export const G = 9.80665;
const PLACE = [/"(lat|lon|lng|latitude|longitude|gps|geopose)"\s*:/i, /-?\d{2,3}\.\d{4,}\s*,\s*-?\d{2,3}\.\d{4,}/];

// checkSpec(spec, glbSize) -> { ok, problems: [plain words] }. glbSize: [x, y, z] metres of its .glb (from checkGlb), if
// there is one: the length, span and height must then match the model within 10% (height: the model may be wheels up).
export function checkSpec(s, glbSize) {
  const problems = [], bad = (t) => problems.push(t);
  if (!s || typeof s !== 'object') return { ok: false, problems: ['Not a spec (a JSON object).'] };
  if (s.standard !== 'geo-vr-aircraft' || s.v !== AIRCRAFT_STD) bad('The standard is not geo-vr-aircraft version ' + AIRCRAFT_STD + '.');
  if (!KINDS.includes(s.kind)) bad('Unknown kind "' + s.kind + '" (plane, drone, helicopter or lander).');
  if (!s.name) bad('No name.');
  const src = new Map();
  for (const x of s.sources || []) {
    if (!x.id || !x.title) { bad('A source has no id or title.'); continue; }
    if (!/^https:\/\//.test(x.url || '')) bad('Source "' + x.id + '" has no https link.');
    if (!x.fix || !(x.fix.url || x.fix.none)) bad('Source "' + x.id + '" has no fix route (a link to correct it, or why there is none; rule C8).');
    src.set(x.id, x);
  }
  if (!src.size) bad('No sources: every figure must say where it came from (rule C8).');
  const f = s.figures || {};
  if (!Object.keys(f).length) bad('No figures.');
  for (const [k, v] of Object.entries(f)) {
    const def = FIGURES[k]; if (!def) { bad('Unknown figure "' + k + '".'); continue; }
    if (!v || typeof v !== 'object') { bad(k + ': not a figure.'); continue; }
    if (v.unit !== def.unit) bad(k + ': the unit is "' + v.unit + '", not "' + def.unit + '".');
    if (v.value === null) { if (!v.why) bad(k + ': no value and no why.'); continue; }
    if (typeof v.value !== 'number' || !isFinite(v.value) || v.value < 0) bad(k + ': the value is not a number of 0 or more.');
    if (!src.has(v.source)) bad(k + ': its source "' + v.source + '" is not in the sources list.');
    if (!v.accuracy) bad(k + ': no accuracy (rule C8).');
  }
  // sums that must hold for anything that flies
  const n = (k) => (f[k] && typeof f[k].value === 'number' ? f[k].value : null);
  if (n('vStall') != null && n('vMax') != null && n('vStall') >= n('vMax')) bad('The stall speed is not below the top speed.');
  if (n('massEmpty') != null && n('massTakeoff') != null && n('massEmpty') > n('massTakeoff')) bad('Empty is heavier than at take-off.');
  if (s.kind === 'plane' && n('vStall') == null && !(s.game && s.game.vMin)) bad('A plane needs vStall (or game.vMin) so it never hangs still in the air.');
  if (s.seat && !(s.seat.unit === 'm' && Array.isArray(s.seat.value) && s.seat.value.length === 3 && s.seat.value.every((x) => typeof x === 'number' && isFinite(x)))) bad('seat: needs { value: [x, y, z], unit: "m" } (the pilot\'s eye in the model).');
  for (const [k, v] of Object.entries(s.game || {})) if (!v || typeof v !== 'object' || typeof v.value !== 'number' || !v.why) bad('game.' + k + ': needs a value and a why (a game choice, said as one).');
  if (glbSize) for (const [k, i, lo] of [['span', 0, 0.9], ['length', 2, 0.9], ['height', 1, 0.6]]) {
    const want = n(k); if (want == null) continue; const got = glbSize[i];
    if (got < want * lo || got > want * 1.1) bad(k + ': the model is ' + got.toFixed(2) + ' m, the spec ' + want + ' m (is the model in metres, nose to -z?).');
  }
  if (PLACE.some((re) => re.test(JSON.stringify(s)))) bad('The spec holds what looks like a place (a GPS position).');
  return { ok: !problems.length, problems };
}

// What the flight sums use, from a spec: the real figures in plain numbers (SI units, radians), each one only if the spec
// has it, plus the game's own choices. Anything missing is left for the flight's own defaults.
export function flightPerf(s) {
  const f = (s && s.figures) || {}, g = (s && s.game) || {}, v = (k) => (f[k] && typeof f[k].value === 'number' ? f[k].value : undefined), D = Math.PI / 180;
  const p = { vMax: v('vMax'), dragArea: v('dragArea'), mass: v('massTakeoff'), vStall: v('vStall'), climb: v('climb'), ceiling: v('ceiling'), gMax: v('gMax'),
    roll: v('rollRate') != null ? v('rollRate') * D : undefined, turn: v('turnRate') != null ? v('turnRate') * D : undefined };
  const m = v('massTakeoff'), t = v('thrustMax'); if (m && t) p.accel = t / m; /* (thrust over mass: the push at low speed, before drag) */
  for (const k of Object.keys(g)) { const deg = k.endsWith('Deg'), name = deg ? k.slice(0, -3) : k; if (p[name] === undefined) p[name] = deg ? g[k].value * D : g[k].value; } /* (a real figure always wins over the game's choice) */
  for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k];
  return p;
}
