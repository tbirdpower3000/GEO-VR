// The game controller's buttons, in one place: what each one does. The page reads the controller with it
// (src/main.js), the button card in the viewer is drawn from it (src/draw-worker.js), and a check makes sure no two
// actions share a button and nothing needs the right bumper (tests/corrections.test.cjs, C6).
// Button numbers are the standard gamepad's: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 left stick
// press, 11 right stick press, 12 to 15 the D-pad (up, down, left, right), 16 the Xbox button, 17 Share (the upload
// arrow, on newer Xbox controllers).
// (0.9.8, Brian 8 Dec: "maybe add a menu for the different functions so we can avoid conflicts") The core moves have a
// button each; everything else is a tool in the Tools ring, opened with LB. New functions go into TOOLS, not onto new
// buttons, each on a page of the wheel (TOOL_GROUPS, 0.11.19). The right bumper (5) and Share (17) are left free: Brian's right bumper does not work, Safari cannot read
// Share (WebKit bug 288840). Field notes are never on Y (Brian, 8 Dec: "lets not have field notes mapped to y").
// Sticks and triggers are axes or held values, read as they are: listed here for the card and the check.
export const PAD_MAP = [
  { act: 'pick', buttons: [0], badge: 'A', name: 'Pick', what: 'what the ring is on; in Tools: open, use' },
  { act: 'back', buttons: [1], badge: 'B', name: 'Back', what: 'to the table; in Tools: back' },
  { act: 'walk', axes: [0, 1], badge: 'LS', name: 'Left stick', what: 'walk, or slide the table; flying: roll; pull back to climb; in Tools: aim' },
  { act: 'detail', buttons: [2], badge: 'X', name: 'Build detail', what: 'where the ring is' },
  { act: 'turn', axes: [2, 3], badge: 'RS', name: 'Right stick', what: 'turn the table; in Tools: aim' },
  { act: 'here', buttons: [3], badge: 'Y', name: 'Where I am', what: 'go to your spot' },
  { act: 'zoom', buttons: [6, 7], badge: 'T', name: 'Triggers', what: 'zoom out, zoom in; flying: throttle down, up' },
  { act: 'step', buttons: [12, 13, 14, 15], badge: 'D', name: 'D-pad', what: 'places, turn; flying: up, the view; in Tools: aim' },
  { act: 'tools', buttons: [4], badge: 'LB', name: 'Tools', what: 'Fly, Field, Look, Sky and Earth' },
  { act: 'card', buttons: [8], badge: 'V', name: 'View', what: 'this card' },
  { act: 'stop', buttons: [9], badge: 'M', name: 'Menu', what: 'stop, back to the page' },
];
// the Tools, in order (within its group, round the group's wheel). cmd is the view's command; a tool with hold does
// something else while A is held (the field note: a voice memo). Each one is on a page of the wheel: TOOL_GROUPS below.
export const TOOLS = [
  { id: 'jet', name: 'Jet flight', sub: 'again or B: land', cmd: 'jet' }, /* (0.10.11, Brian 8 Dec: fly like a jet; only the camera moves, C10. 0.11.7: first in the ring, so LB then A takes off, after Brian could not get it started) */
  { id: 'note', name: 'Field note', sub: 'hold A: voice memo', cmd: 'note', hold: 'memo' },
  { id: 'pass', name: 'See-through', sub: 'camera: room, walk, off', cmd: 'pass' }, /* (0.11.11, Brian 8 Dec: "camera pass through", "so we can walk around with it") */
  { id: 'rock', name: 'What rock', sub: 'aim the ring; again: off', cmd: 'rock' }, /* (0.11.1, Brian 8 Dec: look at a spot to see what rock it is) */
  { id: 'scan', name: 'LiDAR scan', sub: 'again: finish', cmd: 'scan' },
  { id: 'compare', name: 'Compare', sub: 'scan vs USGS lidar', cmd: 'compare' }, /* (0.10.6, Brian 8 Dec: what changed since the USGS lidar map, on a scan on the table) */
  { id: 'look', name: 'Look', sub: 'the next light', cmd: 'look' },
  { id: 'under', name: 'Under the ground', sub: 'again: close', cmd: 'under' },
  { id: 'deeptime', name: 'Deep time', sub: 'again: further back', cmd: 'deeptime' }, /* (0.11.2, Brian 8 Dec: the same spot millions of years ago, sea or land) */
  { id: 'sextant', name: 'Sextant', sub: 'star sights vs GPS', cmd: 'sextant' }, /* (0.11.10, Brian 8 Dec: "add a sextant ... so we can compare star sightings to gps"; A: sight, B or again: close) */
  { id: 'earth', name: 'Earth globe', sub: 'spin it, pick a spot', cmd: 'earth' }, /* (0.10.0: the atlas's Earth; again: back to the table) */
  { id: 'moon', name: 'Moon globe', sub: 'the Apollo 11 site', cmd: 'moon' }, /* (the atlas's Moon: colour and relief; again: back to the table) */
  { id: 'moonland', name: 'Moon landing', sub: 'Apollo 11, easy', cmd: 'moonland' }, /* (Brian 8 Dec: ride the Apollo 11 lunar module down; the autopilot, then you fly the last part; again: back to the table) */
  { id: 'atlas', name: 'Gravity map', sub: 'gravity, geoid, off', cmd: 'atlas' }, /* (0.10.4: the atlas's gravity and geoid laid on the ground; the page steps it, src/main.js atlasCycle) */
  { id: 'sources', name: 'Sources', sub: 'where the data is from', cmd: 'sources' }, /* (0.10.1, Brian 8 Dec: say where data comes from and how accurate it is; C8) */
  { id: 'rings', name: 'Ring run', sub: 'a reaction game in flight', cmd: 'rings' }, /* (0.11.12, Brian 8 Dec: measure reaction time; a small game for the plane. Last, so the others keep their places: from Jet flight, left once) */
  { id: 'drone', name: 'Fly drone', sub: 'your drone; again or B: stop', cmd: 'drone' }, /* (0.11.13, Brian 8 Dec: test-fly the drones from My drones) */
  { id: 'balloon', name: 'Balloon drop', sub: 'glider from 28 km; again or B: stop', cmd: 'balloon' }, /* (14 Dec 2026, the space project: Brian's balloon-launched glider, "can we reuse the simulator from geo vr") */
  { id: 'scope', name: 'Microscope', sub: 'your Pi microscope; B: close', cmd: 'scope' }, /* (0.11.25, Brian 15 Dec: view and drive his Raspberry Pi microscope; the page opens it, src/microscope.js) */
];
// (0.11.19, Brian 8 Dec: the wheel was too crowded; he picked "category pages") LB opens a wheel of these groups; A opens
// the group's own smaller wheel of tools, B goes back to the groups. Fly is first, so LB, A, A still takes off.
export const TOOL_GROUPS = [
  { id: 'fly', name: 'Fly', sub: 'jet, ring run, drones, balloon', tools: ['jet', 'rings', 'drone', 'moonland', 'balloon'] },
  { id: 'field', name: 'Field', sub: 'notes, scans, sources', tools: ['note', 'scan', 'compare', 'sources'] },
  { id: 'look', name: 'Look', sub: 'see-through, light, under, deep time, microscope', tools: ['pass', 'look', 'under', 'deeptime', 'scope'] },
  { id: 'sky', name: 'Sky and Earth', sub: 'rocks, stars, globes, gravity', tools: ['rock', 'sextant', 'earth', 'moon', 'atlas'] },
];
// the tools of one group, in the group's order. A tool no group names (it should not happen: tests/corrections.test.cjs,
// C13) goes on the last page, so it can still be reached.
export const groupTools = (g) => { const G = TOOL_GROUPS.find((x) => x.id === g); if (!G) return [];
  const mine = G.tools.map((id) => TOOLS.find((t) => t.id === id)).filter(Boolean);
  return G === TOOL_GROUPS[TOOL_GROUPS.length - 1] ? mine.concat(TOOLS.filter((t) => !TOOL_GROUPS.some((x) => x.tools.includes(t.id)))) : mine; };
// each button's name, for the report's count of presses
export const PAD_NAMES = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 10: 'left stick press', 11: 'right stick press', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 16: 'Xbox', 17: 'Share' };
// (0.11.33, Brian 24 Dec: the Quest's own main controls) what the button card shows on a headset: its Touch controllers in
// Meta's layout (src/xr.js reads them), or bare hands. With an Xbox controller it is the map above, unchanged.
const CARDS = { pad: PAD_MAP.slice(), touch: [
  { act: 'pick', badge: 'T', name: 'Triggers', what: 'pick where you point; flying: slower, faster' },
  { act: 'grab', badge: 'G', name: 'Grips', what: 'grab the table; both: zoom and turn it' },
  { act: 'walk', badge: 'LS', name: 'Left stick', what: 'walk, or slide the table; flying: steer' },
  { act: 'turn', badge: 'RS', name: 'Right stick', what: 'turn; on the table, up and down zooms' },
  { act: 'pick2', badge: 'A', name: 'Pick', what: 'the same as a trigger' },
  { act: 'back', badge: 'B', name: 'Back', what: 'to the table; in Tools: back' },
  { act: 'tools', badge: 'X', name: 'Tools', what: 'or the menu button; point at one' },
  { act: 'here', badge: 'Y', name: 'Where I am', what: 'go to your spot' },
  { act: 'card', badge: 'L3', name: 'Left stick press', what: 'this card' },
  { act: 'detail', badge: 'R3', name: 'Right stick press', what: 'build detail; flying: the view' }],
hands: [
  { act: 'pick', badge: '1', name: 'Pinch', what: 'pick where your hand points' },
  { act: 'grab', badge: '2', name: 'Pinch and move', what: 'grab the table: turn it, slide it' },
  { act: 'zoom', badge: '3', name: 'Pinch with both hands', what: 'pull apart to zoom, twist to turn' },
  { act: 'card', badge: '4', name: 'Look at your feet', what: 'Tools, places, back to the table' }] };
let way = 'pad'; const BUTTONS = Object.fromEntries(PAD_MAP.map((p) => [p.act, p.buttons || []]));
export const setScheme = (s) => { way = CARDS[s] ? s : 'pad'; PAD_MAP.splice(0, PAD_MAP.length, ...CARDS[way]); };
export const schemeNow = () => way;
// the glyph for A in a prompt: the trigger or a pinch where that is the main way to pick
export const pickGlyph = () => (way === 'hands' ? '1' : 'A');
// and for the Tools (on the button card by hand: 4, look at your feet)
export const toolsGlyph = () => (way === 'touch' ? 'X' : way === 'hands' ? '4' : 'LB');
// and in the words of the cards, which name the buttons of an Xbox controller and the ring you aim with your head
export const schemeWords = (s) => { if (way === 'pad') return String(s);
  const p = way === 'hands' ? ['Pinch', 'pinch'] : ['Pull the trigger', 'pull the trigger'];
  return String(s).replace(/The right stick turns it; the triggers zoom\./, 'The right stick turns and zooms it, or grab it with a grip.').replace(/The sticks spin it, the triggers zoom, X changes the map\./, way === 'hands' ? 'Pinch and move to spin it.' : 'The sticks spin and zoom it, or grab it with a grip. The right stick, pressed, changes the map.')
    .replace(/Aim the ring at/g, 'Point at').replace(/Put the ring on the (model|ground)/g, 'Point at the $1').replace(/under the ring/g, 'where you point')
    .replace(/Press A\b/g, p[0]).replace(/press A\b/g, p[1]).replace(/D-pad up/g, 'Right stick press').replace(/; down: watch it/g, '; right grip: watch it').replace(/D-pad down/g, 'Right grip')
    .replace(/\bX:/g, 'Right stick press:').replace(/\bLB\b/g, 'X').replace(/the View button/gi, 'the left stick, pressed,'); };
// the buttons of one action
export const padButtons = (act) => BUTTONS[act] || [];
