// (hab 6) The glider's swap-in payload bays: four slots with one mount and one plug, and a check that a load-out fits.
// One job. Pure sums (tests/hab.test.cjs).
// Why the slots sit where they do: a flying wing has no tail to fix a trim change, so the centre bay and both wing bays
// sit on the balance line (0.158 m behind the root's leading edge, which leaves a 7-11% static margin ahead of the
// neutral point at about 0.175-0.186 m; moved forward from 0.174 m on 16 Dec 2026, when a vortex-lattice check with the
// pod counted put the neutral point there): any mass on the line leaves pitch trim alone. The nose bay is ahead of it, so it is always made up to its full 40 g with ballast. The wing bays
// must match within 10 g, or the lighter side gets ballast, so the roll trim stays put.
// The wing is about 26 mm thick there (10% of a 0.26 m chord), so a wing bay is 20 mm deep, between the skins; the spar
// runs just behind it.
// Power: the six lithium AA cells give about 27 Wh, 80% of it usable in the cold, over a flight of up to 5.5 h (a summer
// flight, circling down over home). The rest of the avionics, the logger included, draw 2.45 W, which leaves 1.4 W for
// all the bays together ((21.6 Wh - 2.45 W x 5.5 h) / 5.5 h = 1.48 W, rounded down). A module that needs more brings its own cells.
// The plug: JST-GH 4-pin (5 V, ground, serial out, serial in) to the logger. Each module says hello on power-up with
// one line, BAY,<id>,<grams>,<milliwatts>, so the log records what flew.
//   SLOTS, MODULES, LOADOUT (the planned flight), BUS_W, NOSE_G, MATCH_G, HARDWARE_G
//   check(loadout) -> { ok, problems[], massG (modules + ballast + bay hardware), ballastG { nose, left, right }, busW }
export const BUS_W = 1.4, NOSE_G = 40, MATCH_G = 10, HARDWARE_G = 40;   // HARDWARE_G: four trays, hatches, plugs and leads
export const SLOTS = {
  nose:   { name: 'Nose bay', size: [50, 40, 35], maxG: 40, where: 'front of the pod, ahead of the balance line' },
  centre: { name: 'Centre bay', size: [110, 75, 55], maxG: 200, where: 'in the pod and a belly fairing under it, on the balance line' },
  left:   { name: 'Left wing bay', size: [130, 60, 20], maxG: 90, where: 'inside the left wing under a flush hatch, 0.24 m out, on the balance line' },
  right:  { name: 'Right wing bay', size: [130, 60, 20], maxG: 90, where: 'inside the right wing under a flush hatch, 0.24 m out, on the balance line' },
};
// size in mm (length, width, height); W drawn from the 5 V line (0 if it brings its own cells)
export const MODULES = {
  muonPair: { name: 'Cosmic-ray pair (two stacked CosmicWatch-type detectors, counting coincidences)', g: 160, W: 0.54, size: [100, 70, 55], slots: ['centre'] },
  geiger:   { name: 'Geiger tube (SBM-20 module)', g: 60, W: 0.15, size: [125, 45, 18], slots: ['left', 'right', 'centre'] },
  air:      { name: 'Air sensors (pressure, temperature, humidity; vented and shaded) and magnetometer', g: 20, W: 0.16, size: [80, 40, 18], slots: ['left', 'right'] },
  camera:   { name: 'Camera (records in bursts, about a quarter of the time)', g: 15, W: 0.3, size: [40, 35, 30], slots: ['nose'] },
};
export const LOADOUT = { nose: 'camera', centre: 'muonPair', left: 'geiger', right: 'air' };
const fits = (m, s) => { const a = [...m].sort((x, y) => y - x), b = [...s].sort((x, y) => y - x); return a.every((v, i) => v <= b[i]); };
export function check(loadout = LOADOUT, modules = MODULES) {
  const problems = [], g = {}; let busW = 0;
  for (const slot of Object.keys(loadout)) {
    const id = loadout[slot]; if (!id) continue;
    const s = SLOTS[slot], m = modules[id];
    if (!s) { problems.push(`There is no bay called "${slot}".`); continue; }
    if (!m) { problems.push(`The ${s.name.toLowerCase()} holds "${id}", which is not in the module list.`); continue; }
    if (m.slots && !m.slots.includes(slot)) problems.push(`${m.name} is not meant for the ${s.name.toLowerCase()}.`);
    if (!fits(m.size, s.size)) problems.push(`${m.name} (${m.size.join(' x ')} mm) does not fit the ${s.name.toLowerCase()} (${s.size.join(' x ')} mm).`);
    if (m.g > s.maxG) problems.push(`${m.name} weighs ${m.g} g; the ${s.name.toLowerCase()} takes ${s.maxG} g at most.`);
    g[slot] = m.g; busW += m.W;
  }
  const ballastG = { nose: Math.max(0, NOSE_G - (g.nose || 0)), left: 0, right: 0 };
  const d = (g.left || 0) - (g.right || 0);
  if (Math.abs(d) > MATCH_G) ballastG[d > 0 ? 'right' : 'left'] = Math.abs(d) - MATCH_G;
  if (busW > BUS_W + 1e-9) problems.push(`The bays draw ${busW.toFixed(2)} W; the batteries can give them ${BUS_W} W for a full flight. Give a module its own cells.`);
  const massG = Object.values(g).reduce((a, b) => a + b, 0) + ballastG.nose + ballastG.left + ballastG.right + HARDWARE_G;
  return { ok: problems.length === 0, problems, massG, ballastG, busW };
}
