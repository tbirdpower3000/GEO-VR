// The view, drawn in a background thread of its own (a module worker with an OffscreenCanvas), so nothing the page does
// can make a picture late. The page sends: the canvas once, the turn of the head whenever the motion sensor gives it,
// taps from the viewer's button, and the screen's size; the hand thread sends its pinches through a channel of its own.
// This builds the terrain from an elevation tile (Terrain Tiles on AWS, bundled with the terrain demo), shows it as a
// model on a table or at full size around you, and draws both eyes, fitted to the Cardboard's lenses, as often as the
// screen allows. Once a second it tells the page how it is going.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { LAYERS, drapeFor } from './layers.js';
import { makeLooks } from './looks.js';
const looks = makeLooks(THREE); /* (0.7.1: the looks, src/looks.js) */
import { makeCity3d } from './city3d.js';
import { makeGridLod } from './lod.js';
import { makeStanding } from './standing.js';
import { makeUnder, parseColumn } from './under.js';
import { makeGlobe } from './globe.js'; /* (0.10.0: the Earth globe, from the Planetary Modeling Atlas) */
import { makePanels, fwd, textPanel, menu, placeMenu, panels, panelHit, lp } from './view/panels.js';
import { srcLine, hint, showWeather, padCardStep, hudStep, hudOverlaps, padMesh, hud, listenCue, hintMesh, makeListen, listenMesh, padCardNew } from './view/hud.js';
import { srcToggle, srcStep, srcShown } from './view/sources-card.js';
import { toolsDraw } from './view/tools-ring.js';
import { guide, gTot, guideStep } from './view/guide-card.js';
import { makeHand, placeHand, handJoints, handBones } from './view/hand.js';
import { QLEGEND, quakesClear, quakeLayout, quakes, quakeEx, showQuake, makeQuakes, quakeHit, qMark, quakeGroup, quakesSet, qv, qRings, qLines, qDots, qc } from './view/quakes.js';
import { scanCol, scanColours, scanMapped, scanMeshes, scanStart, scanPts, scanTris, scanG, scanEnd, measureDip, dips, scanFromMap, bumpN, onScan, box3, bc } from './view/scan.js';
import { pinsMake, pinsScale, dropNote } from './view/note-pins.js';
import { compareIn, compareTool, cmpStep, cmpClose } from './view/compare-card.js';
import { rockLens, rockLensStep, rockLensStats } from './view/rock-lens.js'; /* (0.11.1: What rock, the card under the ring) */ /* (0.10.6: scan and compare) */
import { deepTool, deepClose, deepStep, deepCounts } from './view/deep-time.js'; /* (0.11.2: deep time) */
import { sxTool, sxClose, sxOn, sxSight, sxStep, sxCounts, sxClock, sxWarm } from './view/sextant.js'; /* (0.11.10: the Sextant, star sights against the GPS) */
import { handMoves, moves2, handTurn } from './view/hand-moves.js';
import { lens, heat, lensBuild, lensRender, plainRender, eyesPace, heatS, eyes, heatSet } from './view/lenses.js';
import { xrv, xrBegin, xrHead, xrRender } from './view/xr-eyes.js'; import { setScheme } from './padmap.js'; import { guideWords } from './guide.js'; import { xr as xrs } from './xr.js'; import { handsPoint, handsRing, ringScale, onPanel, handsTap, handsTaken, handsGrab, handsShade, handsAway, handsStats } from './view/xr-hands.js'; /* (0.11.33: pointing, grabbing, the controllers seen) */ /* (0.11.32: a WebXR headset, Meta Quest) */
import { V } from './view/state.js';
import { ease as kease, HEX } from './hud-kit.js'; /* (0.11.0: the one look for every card and readout, src/hud-kit.js) */
import { ringStart, ringStep, ringStats } from './view/ring-run.js'; import { lagCount } from './lag.js'; /* (0.11.12: Ring run, the reaction game; how fast the app answers) */
import { passAcross, pass, passSet, passRefused, passFrame, passStep, passStats } from './view/pass-through.js'; /* (0.11.11: see-through, the camera in both eyes) */
import { scopeOn, scopeFrame, scopeHint, scopeFlash, scopeStep, scopeStats } from './view/microscope.js'; /* (0.11.25: the Pi microscope's picture, src/microscope.js drives it) */
import { flight } from './flight.js'; import { warnMake, warnStep, warnShown, warnWarm } from './view/flight-warn.js'; /* (0.11.9: flight's warnings, C11) */ /* (0.10.11: jet flight, only the camera moves; Brian 8 Dec, C10) */
import { mlStart, mlEnd, mlOn, mlStep, mlStats, mlSpeed } from './view/moon-landing.js'; /* (Moon landing, easy mode: the Apollo 11 lunar module) */
import { droneCmd, droneStep, droneStats, droneOn, droneInput, droneWind } from './view/drone.js'; import { habCmd, habPick, habStep, habStats, habOn, habInput } from './view/balloon-drop.js'; /* (Balloon drop: the space project's balloon-launched glider) */ /* (0.11.13: Fly drone, your drone from My drones) */
import { planeShow, planeStep, planeCmd, planeStats, planePerf, planeLights, planeWarm } from './view/jet-plane.js'; /* (F-104: the plane you fly, 3rd or 1st person, and its exhaust; Brian 8 Dec) */
// What the parts in src/view/ read from this thread (and the few they set), by name: each is a getter on the live
// value here, so a part sees what this file sees. A part that needs another name adds a line below.
Object.defineProperties(V, {
  ACCENT: { get: () => ACCENT },
  aimed: { get: () => aimed },
  aimedQuake: { get: () => aimedQuake, set: (v) => { aimedQuake = v; } },
  arkit: { get: () => arkit },
  arPos: { get: () => arPos },
  base: { get: () => base },
  blink: { get: () => blink },
  building: { get: () => building },
  buildPatch: { get: () => buildPatch },
  cam: { get: () => cam },
  camAcross: { get: () => camAcross },
  camYOver: { get: () => camYOver, set: (v) => { camYOver = v; } },
  CHALK: { get: () => CHALK },
  city: { get: () => city },
  ctl: { get: () => ctl },
  D: { get: () => D },
  EYE_H: { get: () => EYE_H },
  fadeAct: { get: () => fadeAct, set: (v) => { fadeAct = v; } },
  fl: { get: () => fl },
  flyIn: { get: () => flyIn },
  flyStart: { get: () => flyStart },
  following: { get: () => following, set: (v) => { following = v; } },
  frame: { get: () => frame },
  frameLatLon: { get: () => frameLatLon },
  geo: { get: () => geo },
  globe: { get: () => globe },
  globeLayer: { get: () => globeLayer },
  groundDone: { get: () => groundDone },
  groundSnap: { get: () => groundSnap },
  guideWant: { get: () => guideWant, set: (v) => { guideWant = v; } },
  H: { get: () => H },
  handFresh: { get: () => handFresh, set: (v) => { handFresh = v; } },
  handNow: { get: () => handNow },
  handPtsIn: { get: () => handPtsIn },
  handRel: { get: () => handRel },
  handSeen: { get: () => handSeen },
  hAt: { get: () => hAt },
  head: { get: () => head },
  heights: { get: () => heights },
  here: { get: () => here },
  hereXZ: { get: () => hereXZ },
  hintUntil: { get: () => hintUntil, set: (v) => { hintUntil = v; } },
  inv: { get: () => inv },
  lastDip: { get: () => lastDip, set: (v) => { lastDip = v; } },
  lastEvent: { get: () => lastEvent },
  layerOn: { get: () => layerOn },
  ld3: { get: () => ld3 },
  lidarDy: { get: () => lidarDy },
  LIDAR: { get: () => LIDAR },
  lift: { get: () => lift },
  listenUntil: { get: () => listenUntil, set: (v) => { listenUntil = v; } },
  lo3: { get: () => lo3 },
  loadSite: { get: () => loadSite },
  lodStep: { get: () => lodStep },
  looks: { get: () => looks },
  menuOn: { get: () => menuOn, set: (v) => { menuOn = v; } },
  menuYaw: { get: () => menuYaw },
  mercator: { get: () => mercator },
  mode: { get: () => mode },
  mono: { get: () => mono },
  northKnown: { get: () => northKnown },
  northYaw: { get: () => northYaw, set: (v) => { northYaw = v; } },
  note: { get: () => note },
  noteLL: { get: () => noteLL },
  notePins: { get: () => notePins, set: (v) => { notePins = v; } },
  notesDropped: { get: () => notesDropped, set: (v) => { notesDropped = v; } },
  openGlobe: { get: () => openGlobe },
  padShown: { get: () => padShown, set: (v) => { padShown = v; } },
  padWant: { get: () => padWant, set: (v) => { padWant = v; } },
  passOn: { get: () => pass.on !== 'off' }, /* (0.11.11: See-through is Room or Walk; read by the Sextant) */
  patches: { get: () => patches },
  pendingModel: { get: () => pendingModel, set: (v) => { pendingModel = v; } },
  picAspect: { get: () => picAspect },
  pick: { get: () => pick },
  pinch: { get: () => pinch },
  pulse: { get: () => pulse },
  quakePicks: { get: () => quakePicks, set: (v) => { quakePicks = v; } },
  quakesOn: { get: () => quakesOn },
  rayD: { get: () => rayD },
  rayO: { get: () => rayO },
  ready: { get: () => ready },
  renderer: { get: () => renderer },
  rot: { get: () => rot },
  scanErr: { get: () => scanErr, set: (v) => { scanErr = v; } },
  scanMat: { get: () => scanMat },
  scene: { get: () => scene },
  setMode: { get: () => setMode },
  site: { get: () => site },
  siteKey: { get: () => siteKey },
  SITES: { get: () => SITES },
  size: { get: () => size },
  snapPort: { get: () => snapPort },
  spot: { get: () => spot },
  srcUntil: { get: () => srcUntil, set: (v) => { srcUntil = v; } },
  standHere: { get: () => standHere },
  stereo: { get: () => stereo },
  tableEx: { get: () => tableEx },
  tilesOnly: { get: () => tilesOnly },
  toolsNow: { get: () => toolsNow },
  tv: { get: () => tv },
  un: { get: () => un },
  UP: { get: () => UP },
  W: { get: () => W },
  walkIn: { get: () => walkIn },
  world: { get: () => world },
  wxQuiet: { get: () => wxQuiet, set: (v) => { wxQuiet = v; } },
  wxUntil: { get: () => wxUntil, set: (v) => { wxUntil = v; } },
  zoomTable: { get: () => zoomTable },
});
let standing = null, un = null, unAsk = 0, lastDip = null; /* (0.9.9: under the ground, src/under.js; lastDip: this run's last strike and dip) */ /* (0.9.0: the compass band, peak names and ring labels, src/standing.js) */

const D = Math.PI / 180;
const raf = typeof self.requestAnimationFrame === 'function' ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
let renderer = null, scene = null, cam = null, stereo = null, backend = '', W = 1, H = 1, dpr = 1;
let going = false, ready = false;
const head = new THREE.Quaternion();
// (0.7.0) ARKit, in the iPhone app: where the head is, in metres, as well as its turn. arBase is where it was when the
// view last changed (Start, a move, the table): on the table and in a scan the view moves with you from there; standing
// on the terrain, walking moves your spot on it and crouching lowers your eyes. A jump of more than 30 cm in one picture
// (ARKit finding its place again) is left out.
const arPos = new THREE.Vector3(), arBase = new THREE.Vector3(), arOff = new THREE.Vector3(), arPrev = new THREE.Vector3(); let arOn = false, arJumps = 0, arTrack = '', arkit = null;
function rebase() { arBase.copy(arPos); }
// (0.6.1, after the review) the head, guessed ahead: a reading of the motion sensor is a little old by the time its
// picture reaches the screen, so VR Portal's Rust part (wasm/portal_core.wasm, the same copy the hand thread uses) keeps
// the last readings, works out how fast and about which axis the head is turning, and gives the turn as it will be 25 ms
// on, as VR Portal's view does (VR-Portal-WebGpu/src/draw-worker.js). Without it (or with ?nopredict=1) the last
// reading is drawn as before.
let core = null, coreOut = null, predictOn = true, predictUsed = 0, predictFrames = 0; const LEAD_MS = 25, predicted = new THREE.Quaternion(), fwdH = new THREE.Vector3();
const abs = () => performance.timeOrigin + performance.now(); /* (the page's clock: its readings carry their time on it) */
fetch(new URL('../wasm/portal_core.wasm', import.meta.url)).then((r) => r.arrayBuffer()).then((b) => WebAssembly.instantiate(b, {})).then(({ instance }) => { core = instance.exports; coreOut = new Float64Array(core.memory.buffer, core.out_ptr(), 4); }, () => { core = null; });
const headPrev = new THREE.Quaternion(); let headPrevT = 0, headJumps = 0;
function headNow() { predictFrames++;
  if (predictOn && core && core.head_at(abs() + LEAD_MS)) { if (coreOut.buffer !== core.memory.buffer) coreOut = new Float64Array(core.memory.buffer, core.out_ptr(), 4); predicted.set(coreOut[0], coreOut[1], coreOut[2], coreOut[3]); predictUsed++; }
  else predicted.copy(head); return predicted; }
// what the view last started doing, so a late picture can be put down to it in the report
let lastEvent = { what: '', t: -1e9 }; const note = (what) => { lastEvent = { what, t: performance.now() }; };
// (0.9.6) the view's own work between two pictures, timed, so a gap says how much of it was the view's thread (a message
// handled, a picture made, a place or a patch put in) and how much was waiting on the graphics chip or on iOS: Brian's 0.9.2
// report had gaps of 302, 166 and 140 ms that "the page kept going" through, and nothing said where they went
const blk = { sum: 0, top: 0, what: '' }; const busy = (what, ms) => { blk.sum += ms; if (ms > blk.top) { blk.top = ms; blk.what = what; } };

// ---------- the terrain ----------
// Heights come as Terrarium-coded pixels (red x 256 + green + blue / 256 - 32768 metres), 512 across. The model is a
// grid of 257 x 257 points; its colours (height bands and hill shading) are worked out once, here, into a picture.
// (sandstone, Brian 7 Dec 20:42 UTC) the action colour, the chalk of the ring at rest, and blue kept only for what is live
const ACCENT = 0xc9854a, CHALK = 0xf0ebe4, LIVE = 0x6cc4e6;
const M = 257, TABLE_W = 1.4, TABLE_EX = 1.5, EYE_H = 1.6;
// (0.10.3) zoomed in on the table, the ground grows wider but its heights stop growing at twice: at eight times a volcano
// stood over a metre tall and the model reached past you, so you stood inside the terrain
const tableEx = () => TABLE_EX * Math.min(tv.zoom, 2) / tv.zoom;
let tBaseY = new Float32Array(M * M), tLod = null, lodOn = true, lodTick = 0; /* (0.9.0: the heights as drawn before the far ground is thinned, src/lod.js) */
let loHi = { lo: 0, hi: 1 }, SITES = {}, siteKey = '', site = null, size = 20000, base = 0, heights = null, terrain = null, terrainMat = null, terrainTex = null, buildMs = 0;
const world = new THREE.Group(); // the terrain's own place: on the table, or round you at full size
let tableTop = null, mode = 'table', spot = { x: 0, z: 0 }, tableClip = null;

// (step 2) Where you are: the phone's GPS position, and the nine elevation tiles round it (Terrain Tiles on AWS, zoom
// 12, each about 9.8 km across at the equator and less further north), fetched and stitched here. You are put at your
// own spot in them, at full size.
const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/', LIDAR = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage';
let geo = null, here = null, following = false; /* (here: the stitched place's corner tile and size; following: your spot moves with the GPS) */
function mercator(lat, lon, z) { const n = 2 ** z, la = lat * D; return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n }; }
function hereXZ(lat, lon) { const m = mercator(lat, lon, here.z); return { x: ((m.x - here.x0) / 3 - 0.5) * here.size, z: ((m.y - here.y0) / 3 - 0.5) * here.size }; }
// Every place is three by three map tiles (the bundled ones too: sites.json gives them), so a spot's x and z in metres
// and its place on the map go both ways by the same straight sum. frame: the place's corner tile, zoom and size.
let frame = null;
let notePins = null, noteLL = [], notesDropped = 0; /* (field notes, set before any setMode can run) */
function frameLatLon(x, z) { const n = 2 ** frame.z, mx = frame.x0 + (x / frame.size + 0.5) * 3, my = frame.y0 + (z / frame.size + 0.5) * 3;
  return { lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * my) / n))) / D, lon: (mx / n) * 360 - 180 }; }
// the tiles round the GPS position, and the place they make
function hereJob(again) {
  if (again && here) { const z = here.z, x0 = here.x0, y0 = here.y0; return { s: { name: 'Where you are', sizeM: here.size }, tiles: [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => [TILES + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png', i, j])) }; } /* (the same place again, only its picture redone) */
  if (!geo) throw new Error('No GPS position yet'); const z = 12, m = mercator(geo.lat, geo.lon, z), x0 = Math.floor(m.x) - 1, y0 = Math.floor(m.y) - 1;
  const tileM = (40075016.686 * Math.cos(geo.lat * D)) / 2 ** z;
  here = { z, x0, y0, size: 3 * tileM, lat: geo.lat, lon: geo.lon };
  return { s: { name: 'Where you are' /* (never the position itself: the report is pasted where others read it) */, sizeM: 3 * tileM }, tiles: [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => [TILES + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png', i, j])) };
}
// (0.10.0) a spot picked on the Earth globe: the nine zoom-12 tiles round it, the same way as Where I am round the GPS
let spotAt = null;
function spotJob(lat, lon) { const z = 12, la = Math.max(-84, Math.min(84, lat)), m = mercator(la, lon, z), x0 = Math.floor(m.x) - 1, y0 = Math.floor(m.y) - 1, tileM = (40075016.686 * Math.cos(la * D)) / 2 ** z;
  spotAt = { z, x0, y0, size: 3 * tileM, name: 'Picked on the globe' }; /* (the name only: never the spot's numbers, the report is pasted where others read it) */
  return { s: { name: spotAt.name, sizeM: spotAt.size }, tiles: [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => [TILES + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png', i, j])) }; }
// the tile thread (src/tile-worker.js): each job answered by its number
const tileW = new Worker(new URL('./tile-worker.js', import.meta.url), { type: 'module' }); let tileN = 0; const tileWait = new Map();
tileW.onmessage = (e) => { const w = tileWait.get(e.data.id); if (!w) return; tileWait.delete(e.data.id); if (e.data.error) w[1](new Error(e.data.error)); else w[0](e.data); };
function tileJob(job) { return new Promise((ok, bad) => { const id = ++tileN; tileWait.set(id, [ok, bad]); tileW.postMessage({ id, job });
  /* (a backstop: the tile thread gives up on each tile after 10 s; this gives up on the whole job after 30 s, so "building" can never stay on) */
  setTimeout(() => { if (tileWait.has(id)) { tileWait.delete(id); bad(new Error('No signal: ' + (job.what || 'the tiles').toLowerCase() + ' did not come in 30 s')); } }, 30000); }); }
// ---------- (0.7.5) map layers draped on the terrain (src/layers.js) ----------
// The page says which layers are on ({layers}). A place is draped one zoom finer than its own tiles, a detail patch one
// finer than its own; all the fetching and drawing is done in the tile thread. Turning a layer on or off redoes the
// picture of the place you are in and of each detail patch (where you stand, the patches and the heights stay).
let drapedSig = '', layerOn = {}, restyling = 0, rockMode = false, rockPicks = 0, rockErr = '', creditSeen = {}, hintLater = null; const layStats = {}; for (const id of Object.keys(LAYERS)) layStats[id] = { asked: 0, got: 0, failed: 0, ms: 0 };
const anyLayer = () => Object.keys(LAYERS).some((id) => layerOn[id]), layerSig = () => Object.keys(LAYERS).filter((id) => layerOn[id]).join(',');
function drapeOf(fr, zWant) { return anyLayer() && fr ? drapeFor(layerOn, { z: fr.z, x0: fr.x0, y0: fr.y0, n: 3 }, zWant) : undefined; }
function drapeCount(r, place) { const d = r.drapeStats; if (!d) return; for (const id in d.by) { for (const k of ['asked', 'got', 'failed', 'none']) layStats[id][k] = (layStats[id][k] || 0) + (d.by[id][k] || 0); layStats[id].ms = Math.max(layStats[id].ms || 0, d.by[id].ms || 0); if (d.by[id].span && place) layStats[id].span = d.by[id].span; } if (d.err) rockErr = d.err; }
function creditNow(quiet) {
  // (0.9.0) standing, the credits are in the compass band (src/standing.js), not a card in the middle of the view
  if (standing) standing.mapCredit(Object.keys(LAYERS).filter((id) => layerOn[id] && layStats[id].got > 0).map((id) => LAYERS[id].credit.replace(/ \(.*$/, '')).join(' \u00b7 '));
  for (const id of Object.keys(LAYERS)) { const sp = LAYERS[id].local && layStats[id].span, key = sp ? spanText(id, sp) : 1;
    if (layerOn[id] && creditSeen[id] !== key && layStats[id].got > 0) { if (mode === 'stand') continue; creditSeen[id] = key; const h = sp ? [LAYERS[id].name.replace(/ \(atlas\)/, '') + ' here', key + (layStats[id].span && layStats[id].span.fine === false ? ' One value every half degree (about 55 km apart), so only the broad trend shows. ' : ' One value every sixth of a degree (about 18 km apart), so features tens of km across show, not single hills. ') + LAYERS[id].credit.replace(/;.*$/, '') + '.'] : ['Map data', LAYERS[id].credit]; if (quiet) hintLater = h; else hint(h[0], h[1]); } } }
// (0.10.4) the atlas's value over the place, in words: "+12 to +48 mGal across this place."
function spanText(id, s) { const L = LAYERS[id], f = (v) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(L.unit === 'm' ? 1 : 0); return (Math.abs(s.hi - s.lo) < (L.unit === 'm' ? 0.1 : 1) ? f(s.mid) + ' ' + s.unit + ' over this place.' : f(s.lo) + ' to ' + f(s.hi) + ' ' + s.unit + ' across this place.'); }
function siteFrame(k, s) { if (k === 'here') return here ? { z: here.z, x0: here.x0, y0: here.y0, size: s.sizeM } : null;
  if (k === 'spot') return spotAt ? { z: spotAt.z, x0: spotAt.x0, y0: spotAt.y0, size: spotAt.size } : null;
  const t = /^(\d+)\/(\d+)-\d+\/(\d+)-\d+$/.exec(s.tiles || ''); return t ? { z: +t[1], x0: +t[2], y0: +t[3], size: s.sizeM } : null; }
async function loadSite(k, keep) {
  const t0 = performance.now(); let s = SITES[k], tiles; note(keep ? 'redoing the map layers' : 'changing place');
  if (k === 'here') { const h = hereJob(keep); s = h.s; tiles = h.tiles; }
  else if (k === 'spot') { if (!spotAt) return; const z = spotAt.z, x0 = spotAt.x0, y0 = spotAt.y0; s = { name: spotAt.name, sizeM: spotAt.size }; tiles = [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => [TILES + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png', i, j])); }
  else { if (!s) return; tiles = [[new URL('../demo/sites/' + k + '.png', import.meta.url).href, 0, 0]]; }
  const myPlace = placeN; drapedSig = layerSig(); const fr = siteFrame(k, s), r = await tileJob({ tiles, n: k === 'here' || k === 'spot' ? 3 : 1, M, sizeM: s.sizeM, what: 'The terrain', drape: drapeOf(fr, fr ? fr.z + 1 : 0) }); note('placing the new place'); const tPl = performance.now(); drapeCount(r, true);
  const N = r.N, img = r.img, lo = r.lo, hi = r.hi;
  if (keep) { if (siteKey !== k || myPlace !== placeN) return; } /* (the person went elsewhere while it was made: this picture is for the old place) */
  else { flyEnd(); if (un && un.on) un.close(); placeN++; glidesEnd(); eyeOff0 = eyeOff = 0; siteKey = k; site = s; size = s.sizeM; gpsF = null; gpsAt = null; base = lo; looks.U.base.value = lo; loHi = { lo, hi }; clearPatches(); Object.assign(tv, { yaw: 0, zoom: 1, cx: 0, cz: 0 }); }
  frame = fr; heights = keep ? heights : r.grid; /* (the grid's heights, in metres above the lowest point) */
  if (noteLL.length) pinsMake();
  // the mesh: made once, its heights and colours replaced for each place
  if (!terrain) {
    const g2 = new THREE.BufferGeometry(), pos = new Float32Array(M * M * 3), uvs = new Float32Array(M * M * 2), idx = new Uint32Array((M - 1) * (M - 1) * 6);
    let n = 0; for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + 1, c2 = a + M, d = c2 + 1; idx.set([a, c2, b, b, c2, d], n); n += 6; }
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k2 = j * M + i; uvs[k2 * 2] = i / (M - 1); uvs[k2 * 2 + 1] = j / (M - 1); }
    g2.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g2.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g2.setIndex(new THREE.BufferAttribute(idx, 1));
    terrainTex = new THREE.DataTexture(img, N, N, THREE.RGBAFormat); terrainTex.flipY = false; terrainTex.colorSpace = THREE.SRGBColorSpace; terrainTex.magFilter = THREE.LinearFilter; terrainTex.minFilter = THREE.LinearMipmapLinearFilter; terrainTex.generateMipmaps = true; terrainTex.anisotropy = 4; terrainTex.needsUpdate = true;
    terrainMat = looks.terrainMaterial(terrainTex); terrain = new THREE.Mesh(g2, terrainMat); terrain.frustumCulled = false; world.add(terrain); tLod = makeGridLod(M, 32);
  } else if (keep) { // (0.10.10) the same place, a layer switched: the new picture is sent to the graphics chip a picture ahead, then cross-faded in
    const t2 = texLike(img, N), old = terrainTex; await nextFrame(); if (siteKey !== k || myPlace !== placeN) { t2.dispose(); return; } renderer.initTexture(t2); await nextFrame();
    if (siteKey !== k || myPlace !== placeN) { t2.dispose(); return; } glideEnd(terrainMat); terrainMat.userData.from.value = old; looks.setTexture(terrainMat, t2); terrainTex = t2;
    glideStart(terrainMat, () => { terrainMat.userData.from.value = terrainTex; if (old !== terrainTex) old.dispose(); }); }
  else if (terrainTex.image.width === N) { terrainTex.image.data.set(img); terrainTex.needsUpdate = true; }
  else { const t2 = texLike(img, N); terrainTex.dispose(); terrainTex = t2; looks.setTexture(terrainMat, t2); terrainMat.userData.from.value = t2; } /* (a picture of another size: Where you are's is 768 across; 0.10.10: the material's own picture is changed, not .map, which a node material does not read: the old place's picture stayed) */
  refillLater(r, () => loadSite(siteKey, true), myPlace);
  if (keep) { creditNow(false); return; }
  const pos = terrain.geometry.attributes.position.array;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k2 = j * M + i; pos[k2 * 3] = (i / (M - 1) - 0.5) * size; pos[k2 * 3 + 1] = tBaseY[k2] = heights[k2]; pos[k2 * 3 + 2] = (j / (M - 1) - 0.5) * size; }
  terrain.geometry.attributes.position.needsUpdate = true; terrain.geometry.computeBoundingSphere(); lodStep(true); skirtBuild();
  buildMs = performance.now() - t0; if (k !== 'here' && k !== 'spot') self.postMessage({ saveSite: k });
  if (city) city.place(); /* (0.9.1: buildings and city 3D, turned for the new place) */
  quakesClear(); if (frame) { const nw = frameLatLon(-size / 2, -size / 2), se = frameLatLon(size / 2, size / 2); self.postMessage({ quakeArea: { key: k, n: nw.lat, w: nw.lon, s: se.lat, e: se.lon } }); self.postMessage({ peakArea: { key: k, n: nw.lat, w: nw.lon, s: se.lat, e: se.lon } }); }
  if (standing) standing.setSummits(standing.summits(heights, M, size, base)); /* (the ground's own high points until names come, if they do) */
  if (k === 'here') { standHere(); hint('Where you are', northKnown ? 'Lined up with north by the compass. Walk, and you move in it.' : 'No compass yet: north may be off. Walk, and you move in it.'); }
  else { following = false; setMode('table'); makePanels(); hint(site.name, 'Look at a spot and pinch to stand there. Look down at your feet for other places.'); }
  creditNow(true); busy('placing the new place', performance.now() - tPl);
  try { renderer.initTexture(terrainTex); } catch (e) {} await nextFrame(); /* (0.10.10: the new place's picture goes to the graphics chip while the view is still dark, not in the first picture after) */
}

// ---------- (0.10.10) seamless loading: new ground glides in, never pops ----------
// A detail patch, the USGS lidar map that sharpens it, a layer switched, a tile filled in later: each is sent to the
// graphics chip a picture or two ahead (nextFrame), then glides in over GLIDE_MS (its picture cross-faded, its heights
// eased, src/looks.js), and where you stand your eyes ease with the ground under them rather than jump.
const GLIDE_MS = 700; let glides = [], glideCount = 0, placeN = 0, eyeOff = 0, eyeOff0 = 0, eyeT0 = 0, refills = 0; const frameWaits = [];
function nextFrame() { if (picGap > 100) return Promise.resolve(); return new Promise((ok) => { frameWaits.push(ok); setTimeout(ok, 150); }); } /* (after the next picture; 150 ms at most, so a stopped view never holds it. When pictures already come over 100 ms apart, spreading the work only makes it late: then it is done at once) */
function texLike(img, N) { const t = new THREE.DataTexture(img, N, N, THREE.RGBAFormat); for (const k2 of ['flipY', 'colorSpace', 'magFilter', 'minFilter', 'generateMipmaps', 'anisotropy']) t[k2] = terrainTex[k2]; t.needsUpdate = true; return t; }
function glideStart(m, done) { glideEnd(m); m.userData.grow.value = 0; glides.push({ m, t0: performance.now(), done }); glideCount++; }
function glideEnd(m) { const i = glides.findIndex((g) => g.m === m); if (i < 0) return; const g = glides[i]; glides.splice(i, 1); m.userData.grow.value = 1; if (g.done) g.done(); }
function glidesEnd() { for (const g of glides.slice()) glideEnd(g.m); }
function eyeFrom(wasH) { const nh = mode === 'stand' ? hAt(spot.x, spot.z) : NaN; if (Number.isNaN(wasH) || Number.isNaN(nh) || Math.abs(wasH - nh) < 0.05) return; eyeOff0 = eyeOff + wasH - nh; eyeT0 = performance.now(); eyeOff = eyeOff0; }
function glideStep() { const t = performance.now();
  for (const g of glides.slice()) { const e = Math.min(1, (t - g.t0) / GLIDE_MS); g.m.userData.grow.value = e * e * (3 - 2 * e); if (e >= 1) glideEnd(g.m); }
  if (eyeOff0) { const e = Math.min(1, (t - eyeT0) / GLIDE_MS); eyeOff = eyeOff0 * (1 - e * e * (3 - 2 * e)); if (e >= 1) eyeOff0 = eyeOff = 0; if (mode === 'stand') setMode('stand', spot.x, spot.z); }
  if (frameWaits.length) for (const f of frameWaits.splice(0)) f(); }
// (0.10.10) a picture with tiles that may still come (no answer, or too slow; not those the service does not have) is
// redone quietly 20 s later, up to twice, and the tiles that came are cross-faded in
function refillLater(r, redo, myPlace, p) { const d = r && r.drapeStats; if (!d || !d.again) return; const tries = p ? (p.refill = (p.refill || 0) + 1) : (placeRefill = myPlace === placeRefillN ? placeRefill + 1 : 1, placeRefillN = myPlace, placeRefill);
  if (tries > 2) return; setTimeout(() => { if (myPlace !== placeN || (p && !patches.includes(p)) || !anyLayer()) return; refills++; redo().catch(() => {}); }, 20000); }
let placeRefill = 0, placeRefillN = -1;
// (0.10.10, for the checks) every patch draws its own latest picture and heights (the middle point of each, as drawn, against
// the heights it was given): before 0.10.10 a patch sharpened by the late lidar map failed both
function patchesTrue() { const mid = ((PM - 1) / 2) * PM + (PM - 1) / 2; return patches.every((p) => p.mesh.material.userData.tex.value === p.tex && Math.abs(p.mesh.geometry.attributes.position.array[mid * 3 + 1] - p.h[mid]) < 0.01); }
// ---------- (step 3) detail on demand ----------
// Look at an area and pinch (with Pinch: builds detail chosen at your feet): USGS lidar map heights (USGS 3DEP) for that area, or
// where there are none the nine elevation tiles at zoom 15 round
// it are fetched (each about 1.2 km across at the equator, one height every 5 m or so) and built into a patch of finer
// ground laid over the place. Under a patch the coarse ground is let down out of sight. Up to three patches are kept.
const PM = 257, DETAIL_Z = 15, SINK = 400; let patchIdx = null, patchUv = null, patches = [], pinchBuilds = false, building = false, patchMs = 0, patchesBuilt = 0, patchErr = '', tilesOnly = false, patchSrc = { '3DEP': 0, tiles: 0 }, patchWhy = '', patchLast = '', lidarMs = 0, LIDAR_WAIT = 1500;
function clearPatches() { for (const p of patches) { world.remove(p.mesh); p.mesh.geometry.dispose(); p.tex.dispose(); matFree(p.mesh.material); } patches = []; }
// (0.10.10) the patches' materials are kept and used again: making one costs the view's thread 25 ms or more (its program is
// put together from its parts each time), which was the hitch as a patch was placed. Four are made before Start (warm).
const matPool = []; let matBlank = null, matMade = 0;
function matGet(tex) { const m = matPool.pop() || (matMade++, looks.terrainMaterial(tex, true)); looks.setTexture(m, tex); m.userData.from.value = tex; m.userData.uvA.value.set(1, 1, 0, 0); m.userData.grow.value = 1; return m; }
// (0.10.10) a new object's programs made as it will be drawn: in its place under the table's clipping (which adds to its
// program), and for each eye's camera and picture as drawn (lens or plain). Made otherwise (on its own, for the screen),
// the program made ahead was not the one drawn, and the first patch paid for its real one in the middle of a picture
// (80 ms on the PC). It is in the scene only while its programs are asked for, so it is not shown before it is ready.
function compileAsDrawn(obj, parent) {
  if (!renderer.compileAsync) return Promise.resolve(); const ps = [], vis = obj.visible; obj.visible = true; parent.add(obj);
  const go = (c, rt) => { try { renderer.setRenderTarget(rt); ps.push(renderer.compileAsync(scene, c)); } catch (e) {} };
  if (lens.on && lens.eyes && lens.eyes.length) for (const e of lens.eyes) go(e.cam, e.rt);
  else if (mono) go(cam, null); else { cam.updateMatrixWorld(); stereo.update(cam); go(stereo.cameraL, null); go(stereo.cameraR, null); }
  renderer.setRenderTarget(null); parent.remove(obj); obj.visible = vis; return Promise.all(ps).catch(() => {});
}
function matFree(m) { glides = glides.filter((g) => g.m !== m); if (!matBlank) matBlank = texLike(new Uint8Array(16), 2); /* (made like every ground picture, colour space and smaller copies alike: one made otherwise changed the material's program, and the first patch after paid for a new one, 107 ms on the PC) */
  looks.setTexture(m, matBlank); m.userData.from.value = matBlank; if (matPool.length < 4) matPool.push(m); else m.dispose(); }
// (0.8.18, memory) a patch's picture is sent to the graphics chip at once, and the page's own copy of it (up to 9 MB a
// patch with photos on) is let go: three.js reads it again only if the picture is marked changed, and a patch's picture
// never is (a layer switch makes a new one). The place's own picture keeps its copy: it is refilled for each place.
function gpuOnly(tex) { try { renderer.initTexture(tex); const im = tex.image; tex.image = { width: im.width, height: im.height, data: null }; } catch (e) {} return tex; }
// (0.8.18) what is held, worked out from the sizes (a guess at the bytes, not read from the phone): the map pictures (with
// their smaller copies for distance, a third more), the shapes, the LiDAR scan and the eyes' pictures, in MB
function memNow() { const MB = 1048576, pic = (t) => (t && t.image ? t.image.width * t.image.height * 4 * 4 / 3 : 0), grid = (m) => m * m * 20 + (m - 1) * (m - 1) * 24;
  let eyes = 0; for (const e of (lens.eyes || [])) if (e.rt) eyes += e.rt.width * e.rt.height * (4 + 4) * Math.max(1, e.rt.samples || 0) + (e.rt.samples ? e.rt.width * e.rt.height * 4 : 0);
  const inf = renderer && renderer.info && renderer.info.memory;
  return { map: Math.round((pic(terrainTex) + patches.reduce((a, p) => a + pic(p.tex), 0)) / MB), shapes: Math.round((grid(M) + patches.length * grid(PM)) / MB), scan: Math.round((scanPts * 24 + scanTris * 12) / MB * 10) / 10,
    eyes: Math.round(eyes / MB), pictures: inf ? inf.textures : 0, geometries: inf ? inf.geometries : 0, patches: patches.length }; }
setInterval(() => { if (renderer) self.postMessage({ mem: memNow() }); }, 1000); /* (0.8.18: the Memory figures, once a second, as a message of their own) */
function coarseHeights() { if (!terrain) return; const pos = terrain.geometry.attributes.position.array;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k2 = j * M + i, x = (i / (M - 1) - 0.5) * size, z = (j / (M - 1) - 0.5) * size, edge = (size / (M - 1)) * 1.01;
    const under = patches.some((p) => x > p.x0 + edge && x < p.x0 + p.size - edge && z > p.z0 + edge && z < p.z0 + p.size - edge); pos[k2 * 3 + 1] = tBaseY[k2] = heights[k2] - (under ? SINK : 0); }
  terrain.geometry.attributes.position.needsUpdate = true; lodStep(true, true); }
// a patch's picture again, after a layer was switched (its heights and place stay)
async function restylePatch(p) { const sig = layerSig(), r = await tileJob({ ...p.job, drape: drapeOf(p.fr, DETAIL_Z + 1) }); drapeCount(r); if (!patches.includes(p)) return; p.sig = sig;
  const t2 = texLike(r.img, r.N); await nextFrame(); if (!patches.includes(p)) { t2.dispose(); return; } gpuOnly(t2); await nextFrame(); if (!patches.includes(p)) { t2.dispose(); return; }
  patchPicture(p, t2); refillLater(r, () => restylePatch(p), placeN, p); }
// (0.10.10) a patch's new picture cross-faded in over its old one (its heights stay); the old one is let go at the end.
// (Before, the new picture was set as .map, which a node material does not read, and the old one was let go at once:
// the patch was drawn black, as when the USGS lidar map came in after the standard detail.)
function patchPicture(p, t2) { const m = p.mesh.material, u = m.userData, old = p.tex; glideEnd(m);
  const fy = p.mesh.geometry.attributes.fromY; fy.array.set(p.baseY); fy.needsUpdate = true;
  u.from.value = old; u.uvA.value.set(1, 1, 0, 0); looks.setTexture(m, t2); p.tex = t2;
  glideStart(m, () => { u.from.value = p.tex; if (old !== p.tex) old.dispose(); }); }
// the layers changed: the place's picture, then each patch's, one after another (so the tile thread is never flooded)
async function restyle() { const my = ++restyling;
  try { if (siteKey) await loadSite(siteKey, true); for (const p of patches.slice()) { if (my !== restyling) return; await restylePatch(p); } creditNow(false); if (!anyLayer()) hint('Map layers', 'Back to the plain relief.'); }
  catch (e) { hint('Map layers', e.message); } }
// where the detail patch round x, z lies, and the addresses of its heights
function detailPlan(x, z) {
    const ll = frameLatLon(x, z), m = mercator(ll.lat, ll.lon, DETAIL_Z), x0 = Math.floor(m.x) - 1, y0 = Math.floor(m.y) - 1;
    // where the patch lies in the place's own metres: the zoom-15 corner in zoom-12 tiles, by the same straight sum
    const sc = 2 ** (DETAIL_Z - frame.z), pxs = ((x0 / sc - frame.x0) / 3 - 0.5) * frame.size, pzs = ((y0 / sc - frame.y0) / 3 - 0.5) * frame.size, psize = ((3 / sc) / 3) * frame.size;
    // First choice: USGS lidar map from the USGS 3DEP service, asked for the same square (in Web Mercator metres) as one 1024 x 1024
    // picture of heights. Where it has none, or cannot be reached, the nine standard zoom-15 tiles are used as before.
    const R = 6378137, mx = (t) => (t / 2 ** DETAIL_Z) * 2 * Math.PI * R - Math.PI * R, my = (t) => Math.PI * R - (t / 2 ** DETAIL_Z) * 2 * Math.PI * R;
    const bbox = [mx(x0), my(y0 + 3), mx(x0 + 3), my(y0)].map((v) => v.toFixed(2)).join(',');
    const lidarUrl = LIDAR + '?bbox=' + bbox + '&bboxSR=3857&imageSR=3857&size=1024,1024&format=tiff&pixelType=F32&compression=LZ77&interpolation=RSP_BilinearInterpolation&noDataInterpretation=esriNoDataMatchAny&renderingRule=%7B%22rasterFunction%22%3A%22None%22%7D&f=image';
    return { x0, y0, pxs, pzs, psize, lidarUrl, pfr: { z: DETAIL_Z, x0, y0 } }; }
// (0.10.10) fetched ahead into the tile thread's memory, so the ground is ready sooner when you get there: the detail
// round a spot on the table that the ring rests on (0.6 s; its heights and map tiles), and with a pick there the USGS
// lidar map too (2 to 4 MB, so only once you go); the place round your GPS position when the places at your feet show.
let warmed = new Set(), warmAsked = 0, aheadOn = true;
function warmDetail(x, z, lidar) { if (!aheadOn || !frame || tilesOnly && !anyLayer()) return; const d = detailPlan(x, z), key = d.x0 + '/' + d.y0 + (lidar ? 'L' : ''); if (warmed.has(key)) return; warmed.add(key);
  const urls = [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => TILES + DETAIL_Z + '/' + (d.x0 + i) + '/' + (d.y0 + j) + '.png'));
  for (const L of drapeOf(d.pfr, DETAIL_Z + 1) || []) for (const t of L.tiles) urls.push(t[0]); if (lidar && !tilesOnly) urls.unshift(d.lidarUrl);
  warmAsked += urls.length; tileW.postMessage({ warm: urls }); }
function warmHere() { if (!aheadOn || !geo || (siteKey === 'here' && following)) return; const z = 12, m = mercator(geo.lat, geo.lon, z), x0 = Math.floor(m.x) - 1, y0 = Math.floor(m.y) - 1, key = 'here' + x0 + '/' + y0; if (warmed.has(key)) return; warmed.add(key);
  const urls = [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => TILES + z + '/' + (x0 + i) + '/' + (y0 + j) + '.png')); for (const L of drapeOf({ z, x0, y0 }, z + 1) || []) for (const t of L.tiles) urls.push(t[0]);
  warmAsked += urls.length; tileW.postMessage({ warm: urls }); }
let restAt = null, restSince = 0;
function warmStep(t) { if (mode !== 'table' || !aimed || fadeAct) { restAt = null; return; } if (!restAt || Math.hypot(aimed.x - restAt.x, aimed.z - restAt.z) > size / 60) { restAt = { x: aimed.x, z: aimed.z }; restSince = t; return; }
  if (t - restSince > 600) { warmDetail(restAt.x, restAt.z, false); restSince = 1e12; } }
async function buildPatch(x, z, quiet) {
  if (!frame || building) return; building = true; const t0 = performance.now(), myPlace = placeN; note('building detail');
  try {
    const { x0, y0, pxs, pzs, psize, lidarUrl, pfr } = detailPlan(x, z), sig = layerSig(), drape = drapeOf(pfr, DETAIL_Z + 1);
    let r = null, src = 'tiles', why = '', pjob = null, lj = null, lidarP = null;
    if (tilesOnly) why = 'switched off with ?detail=tiles';
    else if (self.navigator && navigator.onLine === false) why = 'no signal: saved or cached tiles used'; /* (lidar is never in a saved pack: asking would only wait out the timeout) */
    else { // (0.8.21) USGS lidar map is a big picture (2 to 4 MB) and can take seconds on a phone: if it is not in within 1.5 s, the
      // standard detail is built at once and the lidar, still coming, sharpens the same patch when it lands (sharpen below)
      lj = { tiff: lidarUrl, n: 1, M: PM, sizeM: psize, base, loHi, what: 'The USGS lidar map' }; lidarP = tileJob({ ...lj, drape }).then((v) => ({ v }), (e) => ({ e }));
      const first = await Promise.race([lidarP, new Promise((ok) => setTimeout(() => ok(null), LIDAR_WAIT))]);
      if (first && first.v) { r = first.v; pjob = lj; src = '3DEP'; lidarP = null; } else if (first) { why = first.e.message; lidarP = null; } else why = 'USGS lidar map still coming'; }
    if (!r) { pjob = { tiles: [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => [TILES + DETAIL_Z + '/' + (x0 + i) + '/' + (y0 + j) + '.png', i, j])), n: 3, M: PM, sizeM: psize, base, loHi, what: 'A detail tile' }; r = await tileJob({ ...pjob, drape }); }
    drapeCount(r); /* (the job is kept with the patch, so a layer switch can redo its picture from the same heights) */
    note('placing the detail'); let tPd = performance.now(); const N = r.N, ph = r.grid;
    if (!patchIdx) { const idx = new Uint32Array((PM - 1) * (PM - 1) * 6), uvs = new Float32Array(PM * PM * 2); let n = 0; /* (the patch grid's triangles and picture places, made once for all patches) */
      for (let j = 0; j < PM - 1; j++) for (let i = 0; i < PM - 1; i++) { const a = j * PM + i, b = a + 1, c2 = a + PM, d = c2 + 1; idx.set([a, c2, b, b, c2, d], n); n += 6; }
      for (let j = 0; j < PM; j++) for (let i = 0; i < PM; i++) { uvs[(j * PM + i) * 2] = i / (PM - 1); uvs[(j * PM + i) * 2 + 1] = j / (PM - 1); }
      patchIdx = new THREE.BufferAttribute(idx, 1); patchUv = new THREE.BufferAttribute(uvs, 2); }
    const geo2 = new THREE.BufferGeometry(), pos = new Float32Array(PM * PM * 3);
    for (let j = 0; j < PM; j++) for (let i = 0; i < PM; i++) { const k2 = j * PM + i; pos[k2 * 3] = pxs + (i / (PM - 1)) * psize; pos[k2 * 3 + 1] = ph[k2]; pos[k2 * 3 + 2] = pzs + (j / (PM - 1)) * psize; }
    // (0.10.10) each point's height as the ground is drawn there now (the place's, or an older patch's), to glide from
    const fromY = new Float32Array(PM * PM); for (let k2 = 0; k2 < PM * PM; k2++) { const hn = hAt(pos[k2 * 3], pos[k2 * 3 + 2]); fromY[k2] = Number.isNaN(hn) ? ph[k2] : hn; }
    geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo2.setAttribute('fromY', new THREE.BufferAttribute(fromY, 1)); geo2.setAttribute('uv', patchUv.clone()); geo2.setIndex(patchIdx.clone()); /* (copies: a patch's buffers are freed with it) */ geo2.computeBoundingSphere();
    const tex = texLike(r.img, N), mesh = new THREE.Mesh(geo2, matGet(tex)), u = mesh.material.userData; mesh.frustumCulled = false;
    u.from.value = terrainTex; u.uvA.value.set(psize / size, psize / size, pxs / size + 0.5, pzs / size + 0.5); u.grow.value = 0; /* (it starts as the place's own picture of that square) */
    busy('making a detail patch', performance.now() - tPd);
    // (0.10.10) spread over pictures: the picture to the graphics chip in one, its program in the next, the patch shown after
    const gone = () => myPlace !== placeN || !frame; const drop = () => { geo2.dispose(); tex.dispose(); matFree(mesh.material); };
    await nextFrame(); if (gone()) { drop(); building = false; return; } tPd = performance.now(); gpuOnly(tex); busy('sending a detail picture to the graphics chip', performance.now() - tPd);
    tPd = performance.now(); const cp = mesh.material.userData.warm ? null : compileAsDrawn(mesh, world); /* (0.11.5: a material made at Start has its programs already; asking again cost 38 ms on the phone) */ busy('getting a detail patch ready to draw', performance.now() - tPd); if (picGap <= 100) try { await cp; } catch (e) {} /* (its program and shape made before it is shown, not in the middle of a picture) */
    await nextFrame(); if (gone()) { drop(); building = false; return; }
    tPd = performance.now(); const wasH = mode === 'stand' ? hAt(spot.x, spot.z) : NaN; world.add(mesh);
    const pp = { mesh, tex, x0: pxs, z0: pzs, size: psize, h: ph, job: pjob, fr: pfr, sig, baseY: new Float32Array(ph), lod: makeGridLod(PM, 32), dirty: true }; patches.push(pp); edgeFlash(pp); if (patches.length > 3) { const o = patches.shift(); world.remove(o.mesh); o.mesh.geometry.dispose(); o.tex.dispose(); matFree(o.mesh.material); }
    coarseHeights(); quakeLayout(); eyeFrom(wasH); if (mode === 'stand') setMode('stand', spot.x, spot.z);
    glideStart(mesh.material, () => { u.from.value = pp.tex; u.uvA.value.set(1, 1, 0, 0); }); refillLater(r, () => restylePatch(pp), myPlace, pp);
    patchMs = performance.now() - t0; patchesBuilt++; patchErr = ''; patchSrc[src]++; patchLast = src; patchWhy = why;
    const km = Math.round(psize / 100) / 10, model = Math.round((psize / (PM - 1)) * 10) / 10, pic = Math.round((psize / N) * 10) / 10, secs = (patchMs / 1000).toFixed(1);
    const dSpec = { kicker: 'Detail', stats: [[String(km), 'km', 'Across'], [String(src === '3DEP' ? pic : model), 'm', 'Between heights'], quiet ? null : [String(secs), 's', 'To build']].filter(Boolean), source: srcLine(src === '3DEP' ? 'detail' : 'terrain') };
    if (quiet) hint('Sharper ground round you', src === '3DEP' ? 'USGS lidar map heights, every ' + pic + ' m, ' + km + ' km across' : 'Heights every ' + model + ' m, ' + km + ' km across', dSpec);
    else hint('Detail built', src === '3DEP' ? 'USGS lidar map (3DEP): ' + km + ' km across, heights every ' + pic + ' m in the picture, ' + model + ' m in the model, in ' + secs + ' s'
      : 'Standard detail' + (tilesOnly ? ' (USGS lidar map switched off)' : why ? ' (USGS lidar map not reachable here: ' + why + ')' : '') + ': ' + km + ' km across, one height every ' + model + ' m, in ' + secs + ' s', dSpec); creditNow(true);
    if (pp.sig !== layerSig() && patches.includes(pp)) restylePatch(pp).catch(() => {}); /* (a layer was switched while it was being built) */
    busy('putting in a detail patch', performance.now() - tPd);
    if (lidarP) lidarP.then((a) => sharpen(pp, a, lj, sig, t0)); /* (not awaited: the next pinch need not wait for it) */
  } catch (e) { patchErr = e.message; if (quiet) autoNext = performance.now() + 30000; /* (no signal: tried again in 30 s, without a word) */ else hint('No detail', e.message); }
  building = false;
}
// (0.8.21) the USGS lidar map that came after the standard detail was shown: the same patch takes its heights and picture, in place
async function sharpen(pp, a, lj, sig, t0) {
  if (!patches.includes(pp)) return; /* (the patch was dropped or the place changed meanwhile) */
  if (a.e) { if (patchLast === 'tiles') patchWhy = a.e.message; return; }
  const r = a.v, ph = r.grid, t2 = texLike(r.img, r.N), stay = () => patches.includes(pp);
  // (0.10.10) the picture to the graphics chip a picture ahead; then the patch glides from the standard detail's heights
  // and picture to the lidar map's (before: the heights were put back by the next far-ground step, and the patch went black)
  await nextFrame(); if (!stay()) { t2.dispose(); return; } gpuOnly(t2); await nextFrame(); if (!stay()) { t2.dispose(); return; }
  const wasH = mode === 'stand' ? hAt(spot.x, spot.z) : NaN, m = pp.mesh.material, u = m.userData, old = pp.tex; glideEnd(m);
  const fy = pp.mesh.geometry.attributes.fromY; fy.array.set(pp.baseY); fy.needsUpdate = true; pp.baseY.set(ph); pp.h = ph; pp.job = lj; pp.dirty = true;
  u.from.value = old; u.uvA.value.set(1, 1, 0, 0); looks.setTexture(m, t2); pp.tex = t2; drapeCount(r);
  coarseHeights(); quakeLayout(); eyeFrom(wasH); if (mode === 'stand') setMode('stand', spot.x, spot.z);
  glideStart(m, () => { u.from.value = pp.tex; if (old !== pp.tex) old.dispose(); }); refillLater(r, () => restylePatch(pp), placeN, pp);
  patchSrc.tiles = Math.max(0, patchSrc.tiles - 1); patchSrc['3DEP']++; if (pp === patches[patches.length - 1]) { patchLast = '3DEP'; patchWhy = ''; }
  lidarMs = performance.now() - t0; const pic = Math.round((pp.size / r.N) * 10) / 10;
  hint('Detail sharpened', 'USGS lidar map (3DEP) came in: heights every ' + pic + ' m in the picture, ' + (lidarMs / 1000).toFixed(1) + ' s from the pinch', { kicker: 'Detail', stats: [[String(pic), 'm', 'Between heights'], [(lidarMs / 1000).toFixed(1), 's', 'From the pick']], source: srcLine('detail') }); creditNow(true);
  if (sig !== layerSig()) restylePatch(pp).catch(() => {}); }
// (0.9.0) detail by itself: standing at full size with no detail patch round you (you are in none, or near its edge), one
// is built where you stand, at most every 4 s, without a pinch, so the ground at your feet is sharp when you arrive and
// stays sharp as you walk. ?autodetail=0 leaves it to the pinch (the checks).
let autoOn = true, autoNext = 0, autoBuilt = 0;
function autoDetail(now) {
  if (!autoOn || mode !== 'stand' || building || !frame || fadeAct || now < autoNext) return;
  if (fl.on) return; /* (0.10.11, 0.11.14: never while flying: close-up detail comes too late to see, and each patch placed costs pictures and heat. It was built when slow and low, as after a stall) */
  if (patches.some((p) => spot.x > p.x0 + p.size * 0.2 && spot.x < p.x0 + p.size * 0.8 && spot.z > p.z0 + p.size * 0.2 && spot.z < p.z0 + p.size * 0.8)) return;
  autoNext = now + 4000; autoBuilt++; buildPatch(spot.x, spot.z, true); }

// the height of the ground (metres above the lowest point) at x, z in the terrain's own metres; NaN off the edge
function hAt(x, z) { if (!heights) return NaN;
  for (let q = patches.length - 1; q >= 0; q--) { const p = patches[q], fx = ((x - p.x0) / p.size) * (PM - 1), fz = ((z - p.z0) / p.size) * (PM - 1);
    if (fx >= 0 && fz >= 0 && fx <= PM - 1 && fz <= PM - 1) { const i = Math.min(PM - 2, fx | 0), j = Math.min(PM - 2, fz | 0), u = fx - i, v = fz - j, G = p.h;
      const hp = G[j * PM + i] * (1 - u) * (1 - v) + G[j * PM + i + 1] * u * (1 - v) + G[(j + 1) * PM + i] * (1 - u) * v + G[(j + 1) * PM + i + 1] * u * v;
      /* (in the outer 6% of a patch, its height is blended into the coarse ground's, so walking off its edge is a slope, not a step) */
      const w = Math.min(1, Math.min(fx, fz, PM - 1 - fx, PM - 1 - fz) / (0.06 * (PM - 1))); if (w >= 1) return hp; const hc = coarseAt(x, z); return Number.isNaN(hc) ? hp : hp * w + hc * (1 - w); } }
  return coarseAt(x, z); }
function coarseAt(x, z) { const fx = (x / size + 0.5) * (M - 1), fz = (z / size + 0.5) * (M - 1); if (fx < 0 || fz < 0 || fx > M - 1 || fz > M - 1) return NaN;
  const i = Math.min(M - 2, fx | 0), j = Math.min(M - 2, fz | 0), u = fx - i, v = fz - j, G = heights;
  return G[j * M + i] * (1 - u) * (1 - v) + G[j * M + i + 1] * u * (1 - v) + G[(j + 1) * M + i] * (1 - u) * v + G[(j + 1) * M + i + 1] * u * v; }

// (0.9.0) the far ground with fewer triangles (src/lod.js): standing at full size, each chunk of the ground (the place's
// and each detail patch's) is given its step by its distance from you, looked at every 8 pictures and whenever the
// ground changes; a chunk of the place's ground that touches a detail patch keeps every point (the ground let down under
// a patch must stay out of sight), and one wholly under a patch is not drawn. On the table every point is drawn.
let lodTris = 0;
function lodStep(force, fresh) { /* (0.10.10: fresh = only the patches that changed are rewritten, not every one) */
  if (!terrain || !tLod) return; if (!force && ++lodTick % 8) return;
  const full = !lodOn || mode !== 'stand', minL = lodOn && (mode === 'table' || fl.on) && heat >= 2 ? 1 : 0, /* (0.11.16: flying on a hot phone too: the ground is far below, every 2nd point is plenty) */ ex = spot.x, ez = spot.z, ey = fl.on ? Math.max(0, fl.y - (hAt(fl.x, fl.z) || 0)) : 0, /* (0.11.16: flying, the height counts too) */ cs = size / (M - 1), C = tLod.C, edge = cs * 1.01;
  const box = (ci, cj) => [-size / 2 + ci * C * cs, -size / 2 + cj * C * cs, -size / 2 + (ci + 1) * C * cs, -size / 2 + (cj + 1) * C * cs];
  const touches = (ci, cj) => { const [a, b, c, d] = box(ci, cj); return patches.some((p) => a < p.x0 + p.size && c > p.x0 && b < p.z0 + p.size && d > p.z0); };
  const under = (ci, cj) => { const [a, b, c, d] = box(ci, cj); return patches.some((p) => a > p.x0 + edge && c < p.x0 + p.size - edge && b > p.z0 + edge && d < p.z0 + p.size - edge); };
  // (0.9.9) the hole under the ring: the chunks round it drawn whole, and its cells left out
  const ub = un && un.box, hits = (x0, z0, cl) => (ci, cj) => !!ub && x0 + ci * C * cl < ub.x1 && x0 + (ci + 1) * C * cl > ub.x0 && z0 + cj * C * cl < ub.z1 && z0 + (cj + 1) * C * cl > ub.z0;
  const cut = (x0, z0, cl) => (ub ? (i, j) => un.inside(x0 + i * cl, z0 + j * cl) : null), coarseHit = hits(-size / 2, -size / 2, cs);
  // the coarse ground's cells are 78 m: one that only reaches into the hole is left out too where a detail patch covers
  // the rest of it, or it showed inside the hole as a strip of ground in front of the far wall (Yosemite, 7 Dec)
  const patched = (a, b, c, d) => patches.some((p) => a >= p.x0 && c <= p.x0 + p.size && b >= p.z0 && d <= p.z0 + p.size);
  const coarseCut = ub ? (i, j) => { const x = -size / 2 + i * cs, z = -size / 2 + j * cs, h = cs / 2; if (un.inside(x, z)) return true;
    return x - h < ub.x1 && x + h > ub.x0 && z - h < ub.z1 && z + h > ub.z0 && patched(x - h, z - h, x + h, z + h); } : null;
  let t = 0;
  if (tLod.update({ ex, ez, ey, x0: -size / 2, z0: -size / 2, cell: cs, maxL: 1, full, minL, keep: (ci, cj) => touches(ci, cj) || coarseHit(ci, cj), hide: under }) || force) tLod.apply(terrain.geometry, tBaseY, coarseCut); t += tLod.tris;
  for (const p of patches) { const pc = p.size / (PM - 1); if (p.lod.update({ ex, ez, ey, x0: p.x0, z0: p.z0, cell: pc, maxL: 2, full, minL, keep: hits(p.x0, p.z0, pc) }) || (force && (!fresh || p.dirty))) { p.lod.apply(p.mesh.geometry, p.baseY, cut(p.x0, p.z0, pc)); p.dirty = false; } t += p.lod.tris; }
  lodTris = t; }
// (0.9.9) under the ground: a hole where the ring is (standing: ahead of you if the ring is on nothing, and never
// round your own feet), its walls showing the rock column for that spot, depths, and the quakes in it
function underToggle() {
  if (!un || !terrain || (mode !== 'stand' && mode !== 'table')) return;
  if (un.on) { un.close(); pulse('back'); lodStep(true); hint('Ground closed', 'Say "Geo, underground" again to look under the ring.'); return; }
  let cx, cz, rim = null;
  if (mode === 'stand') { const yaw = Math.atan2(-lookD.x, -lookD.z) - northYaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw); cx = spot.x; cz = spot.z; /* (standing: at your feet, opening the way you face) */
    rim = Math.abs(fx) > Math.abs(fz) ? { axis: 'x', sign: Math.sign(fx), at: spot.x } : { axis: 'z', sign: Math.sign(fz), at: spot.z }; }
  else if (aimed) { cx = aimed.x; cz = aimed.z; } else { hint('Aim at the ground', 'Put the ring on the model, then say "Geo, underground".'); return; }
  if (Number.isNaN(hAt(cx, cz))) { hint('Off the map', 'Aim at ground inside the place.'); return; }
  pulse('panel'); const gp = patches.find((p) => cx > p.x0 && cx < p.x0 + p.size && cz > p.z0 && cz < p.z0 + p.size); /* (the detail patch under the spot: the hole's edges go on its grid) */
  un.open({ cx, cz, rim, grid: gp ? { x0: gp.x0, z0: gp.z0, cell: gp.size / (PM - 1) } : null, minHalf: mode === 'table' ? size * 0.07 : 0, cell: size / (M - 1), base, quakes, dip: siteKey === 'here' ? lastDip : null, northYaw }); lodStep(true); underColumn(cx, cz);
  hint(mode === 'stand' ? 'Under your feet' : 'Under the ring', (mode === 'stand' ? 'Look down: the rock under the ground ahead of you' : 'The rock under that spot') + ', down past the deepest quake. Right bumper again to close.'); }
const colCache = new Map();
async function underColumn(x, z) { const my = ++unAsk; if (!frame) { un.setColumn({ units: [], from: 'none', err: 'no map frame for this place' }); return; }
  const ll = frameLatLon(x, z), key = ll.lat.toFixed(3) + ',' + ll.lon.toFixed(3); /* (rounded to about 100 m, as the rock name is: the exact spot stays on the phone) */
  if (colCache.has(key)) { un.setColumn(colCache.get(key)); return; }
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000);
  const q = 'lat=' + ll.lat.toFixed(3) + '&lng=' + ll.lon.toFixed(3);
  // (the rock the map shows at the spot, asked at the same time: the column starts there; without it, the whole column)
  const surfP = fetch('https://macrostrat.org/api/v2/geologic_units/map?' + q, { signal: ac.signal }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.success && j.success.data && j.success.data[0]) || null).catch(() => null);
  try { const r = await fetch('https://macrostrat.org/api/v2/units?' + q + '&response=long', { signal: ac.signal }); if (!r.ok) throw new Error('the rock column answered ' + r.status);
    const units = parseColumn(await r.json(), await surfP), c = { units, from: 'macrostrat' }; clearTimeout(tm); colCache.set(key, c); if (my === unAsk && un.on) un.setColumn(c); }
  catch (e) { clearTimeout(tm); if (my === unAsk && un.on) un.setColumn({ units: [], from: 'none', err: e && e.name === 'AbortError' ? 'the rock column did not answer in 12 s' : 'not reachable (' + ((e && e.message) || 'failed').slice(0, 40) + ')' }); } }
// (0.9.0) the land's edge: standing, the place ends 10 km or so away and the sky showed below the horizon there, a thin
// pale line along far ridges (the RTX 3060 shots, 7 Dec). A skirt carries the edge of the place out to about 2.2 times
// its size, sloping gently down, its picture the edge's own colours drawn out, so the haze takes it as land going on.
// Only drawn standing; picking and standing still use the place's own heights.
let skirt = null, skirtOn = true; /* (?skirt=0 leaves it out) */
function skirtBuild() { if (!terrain) return; const B = 4 * (M - 1), ring = [];
  for (let i = 0; i < M - 1; i++) ring.push(i); for (let j = 0; j < M - 1; j++) ring.push(j * M + M - 1); for (let i = M - 1; i > 0; i--) ring.push((M - 1) * M + i); for (let j = M - 1; j > 0; j--) ring.push(j * M);
  if (!skirt) { const g2 = new THREE.BufferGeometry(), idx = new Uint32Array(B * 6);
    g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(B * 6), 3)); g2.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(B * 4), 2)); g2.setIndex(new THREE.BufferAttribute(idx, 1));
    skirt = new THREE.Mesh(g2, terrainMat); skirt.frustumCulled = false; skirt.visible = false; world.add(skirt); }
  const pos = skirt.geometry.attributes.position.array, uv = skirt.geometry.attributes.uv.array, idx = skirt.geometry.index.array, tuv = terrain.geometry.attributes.uv.array, R = size * 2.2;
  let mean = 0; for (const k2 of ring) mean += heights[k2]; mean /= B;
  ring.forEach((k2, q) => { const x = (k2 % M / (M - 1) - 0.5) * size, z = (Math.floor(k2 / M) / (M - 1) - 0.5) * size, r = Math.hypot(x, z) || 1, y = heights[k2];
    pos.set([x, y, z], q * 3); pos.set([(x / r) * R, Math.min(y, mean) - 0.3 * Math.abs(y - mean) - 150, (z / r) * R], (B + q) * 3); /* (out to the far edge a little below the edge's mean, as the Earth curves away) */
    uv.set([tuv[k2 * 2], tuv[k2 * 2 + 1]], q * 2); uv.set([tuv[k2 * 2], tuv[k2 * 2 + 1]], (B + q) * 2); });
  // the winding chosen so each piece faces up (the terrain's material draws one side)
  for (let q = 0; q < B; q++) { const a = q, b = (q + 1) % B, c2 = B + q, d = B + b, up = (pos[c2 * 3 + 2] - pos[a * 3 + 2]) * (pos[b * 3] - pos[a * 3]) - (pos[c2 * 3] - pos[a * 3]) * (pos[b * 3 + 2] - pos[a * 3 + 2]) > 0;
    idx.set(up ? [a, c2, b, b, c2, d] : [a, b, c2, b, d, c2], q * 6); }
  skirt.geometry.attributes.position.needsUpdate = true; skirt.geometry.attributes.uv.needsUpdate = true; skirt.geometry.index.needsUpdate = true; skirt.geometry.computeBoundingSphere(); skirt.visible = mode === 'stand' && skirtOn; }
// the two ways of seeing it: a model on a table 1.4 m across, its heights 1.5 times, or at full size with you standing at a spot
// The terrain is turned so its north lies where the compass says north is (step 2), slowly, so the ground does not swing.
let northYaw = 0, northTarget = 0, northKnown = false, northAcc = -1, camYOver = null; /* (camYOver: the eye's height when a drone's view sets it, src/view/drone.js) */
const UP = new THREE.Vector3(0, 1, 0), wp = new THREE.Vector3();
// (easier controls) the table's own turn, zoom and middle: turned by tilting the head, a voice or two fingers; zoomed in
// on the spot under the ring; tv.cx, tv.cz is the place's spot at the table's middle
const tv = { yaw: 0, zoom: 1, cx: 0, cz: 0 }, TABLE_AT = new THREE.Vector3(0, -0.62, -1.15);
function setMode(m, x, z) {
  if (fl.on && m !== 'stand') flyEnd(); if (mlOn() && m !== 'moonland') mlEnd(); /* (any other view lands you first; a jump to another spot lands you through flyJump) */
  const was = mode; if (m !== mode) rebase();
  mode = m; world.rotation.y = northYaw + (m === 'table' ? tv.yaw : 0); world.visible = m === 'table' || m === 'stand'; scanG.visible = m === 'scan' || m === 'model'; for (const g of Object.values(globes)) g.show(m === 'globe' && g === globe); pinsScale(); /* (field notes' pins, sized for the table or for standing) */
  if (m === 'table') { const s = (TABLE_W / size) * tv.zoom; world.scale.set(s, s * tableEx(), s); wp.set(tv.cx * s, 0, tv.cz * s).applyAxisAngle(UP, world.rotation.y); world.position.copy(TABLE_AT).sub(wp); tableTop.visible = true; scene.fog = fog; fog.near = 1e7; fog.far = 2e7; /* (0.6.5: the fog is never taken away, only pushed out of reach: taking it away and back made every move between the table and full size rebuild the terrain's graphics-chip program, a 455 ms stall on the phone) */ scene.background.set(0x221c17); }
  else if (m === 'model' || m === 'globe') { tableTop.visible = true; scene.fog = fog; fog.near = 1e7; fog.far = 2e7; scene.background.set(0x221c17); }
  else if (m === 'moonland') { tableTop.visible = false; scene.fog = fog; fog.near = 1e7; fog.far = 2e7; scene.background.set(0x000000); }
  else if (m === 'scan') { tableTop.visible = false; scene.fog = fog; fog.near = 1e7; fog.far = 2e7; scene.background.set(0x05080c); }
  else { spot = { x, z }; looks.sunTurn(northYaw); looks.ringsAt(x, z); const g = hAt(x, z); world.scale.set(1, 1, 1); wp.set(x, fl.on ? (flyEye ? flyEye.y : fl.y) : camYOver != null ? camYOver : standY(Number.isNaN(g) ? 0 : g) + EYE_H + eyeOff, z).applyAxisAngle(UP, northYaw).negate(); world.position.copy(wp); tableTop.visible = false; scene.fog = fog; fog.near = 4000; fog.far = 40000; scene.background.set(0x9cc0e0); }
  if (quakeEx !== (m === 'table' ? tableEx() : 1)) quakeLayout(); clipTable(m === 'table');
  if (was !== m) lodStep(true);
  if (m === 'stand' && un && un.on && un.inside(spot.x, spot.z)) { un.close(); lodStep(true); } /* (walked into the hole: it closes) */
  if (skirt) skirt.visible = m === 'stand' && skirtOn;
  world.updateMatrixWorld(true); setCam(); if (m === 'scan' || m === 'moonland') looks.dome.visible = false; else looks.setMode(m === 'stand' ? 'stand' : 'table', cam.far, scene.background); /* (0.7.1: the look's sky, air and background; a scan keeps its dark room) */
}
// Your height: on the ground, unless you are following the GPS and it says you are well above the ground (a tower, a
// bridge, a plane), by more than its own error. The phone's barometer would say it better, but Safari does not let a
// web page read it (checked 7 Dec 2026); an app wrapped round this page could.
// (after the review, 7 Dec 2026) The lift is switched on only 2 m past the GPS's error and off only below it, so a
// height near its error does not flicker you up and down; and the lift itself is eased at 1 m a second.
let gpsAbove = null, liftOn = false, lift = 0, liftTarget = 0; /* (gpsAbove: how far above the ground the GPS puts you, in metres, for the report) */
function standY(g) { if (!(following && siteKey === 'here') && !groundAny) lidarTarget = 0; if (!(following && geo && geo.alt != null && siteKey === 'here')) { liftTarget = 0; return g + lift + lidarDy; }
  gpsAbove = geo.alt - (g + base); const err = Math.max(3, geo.altAcc || 99);
  if (!liftOn && gpsAbove > err + 2) liftOn = true; else if (liftOn && gpsAbove < err) liftOn = false;
  liftTarget = liftOn ? gpsAbove : 0; return g + lift + lidarDy; }
function standHere() { if (!here || !geo) return; flyEnd(); const p = hereXZ(geo.lat, geo.lon); following = true; snapOff.x = snapOff.z = 0; gpsF = null; gpsFilter(); gpsAt = gpsF ? { x: gpsF.x, z: gpsF.z } : p; setMode('stand', gpsAt.x, gpsAt.z); standY(hAt(gpsAt.x, gpsAt.z)); lift = liftTarget; setMode('stand', gpsAt.x, gpsAt.z); makePanels(); }
// (LiDAR step 3, the iPhone app) The LiDAR's ground lined up with the map. About once a second, standing at Where I
// am, the page sends the LiDAR's points round you (out to about 5 m, as offsets from your eye); wasm/ground_snap.wasm
// (rust/ground-snap, the terrain demo's snap in Rust, run in the scan's thread) slides and turns them a little until they sit best on the map's
// ground. The height it finds is eased in at half a metre a second (your eyes at your true height over the map, not an
// assumed 1.6 m); sideways, only on clear evidence (steep or uneven ground), a third of the way each time, as an
// offset to where the GPS puts you, never more than one and a half times the GPS's error.
let snapPort = null, snapBusy = false, lidarDy = 0, lidarTarget = 0, groundAny = false; /* (groundAny: for the checks, any place's map stands in for Where I am) */
const snapOff = { x: 0, z: 0 }, snapSt = { runs: 0, height: 0, side: 0, held: 0, few: 0, ms: [], lastDy: 0, lastSide: 0, lastYaw: 0, loaded: true };
// here: the points turned to the map's frame and the map's heights round you (61 by 61, half a metre apart), sent to
// the scan's thread, which runs the fit (a few milliseconds of sums that must not hold up a picture) and sends it back
function groundSnap(pts) {
  if (!snapPort || snapBusy || mode !== 'stand' || !((following && here && siteKey === 'here') || groundAny)) return; const n = Math.min(4000, pts.length / 3);
  if (n < 30) { snapSt.few++; return; }
  const c = Math.cos(-northYaw), sn = Math.sin(-northYaw), P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const x = pts[i * 3], z = pts[i * 3 + 2]; P[i * 3] = c * x + sn * z; P[i * 3 + 1] = pts[i * 3 + 1]; P[i * 3 + 2] = -sn * x + c * z; } /* (the view's frame to the map's) */
  const G = 61, cell = 0.5, gx0 = spot.x - 15, gz0 = spot.z - 15, H = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) H[j * G + i] = hAt(gx0 + i * cell, gz0 + j * cell);
  const eyeY = hAt(spot.x, spot.z) + lift + lidarDy + EYE_H + cam.position.y; snapBusy = true;
  snapPort.postMessage({ groundFit: { pts: P, grid: H, n, G, cell, gx0, gz0, ex: spot.x, ey: eyeY, ez: spot.z, sig: Math.max(2, (geo && geo.acc) || 5) } }, [P.buffer, H.buffer]);
}
// the fit's answer: r 0 (nothing to go on, or a change underfoot), 1 (the height), 2 (the height and sideways)
function groundDone(d) {
  snapBusy = false; if (d.error) { snapSt.loaded = false; return; } const o = d.o; snapSt.runs++; snapSt.ms.push(d.ms); if (snapSt.ms.length > 60) snapSt.ms.shift();
  if (mode !== 'stand') return; if (d.r === 0) { snapSt.held++; return; }
  snapSt.height++; snapSt.lastDy = o[3]; lidarTarget = Math.max(-5, Math.min(5, lidarTarget + 0.5 * o[3]));
  if (d.r === 2) { snapSt.side++; snapSt.lastSide = Math.hypot(o[0], o[1]); snapSt.lastYaw = o[2]; const lim = 1.5 * Math.max(3, (geo && geo.acc) || 5);
    snapOff.x += o[0] / 3; snapOff.z += o[1] / 3; const l = Math.hypot(snapOff.x, snapOff.z); if (l > lim) { snapOff.x *= lim / l; snapOff.z *= lim / l; } }
}
// (after the review) The GPS, steadied: each fix is weighed by its own error against the running estimate (a small
// Kalman filter, its doubt growing faster when the GPS says you are walking), and your spot moves only when that
// estimate has left a circle round where you stand, of about half the GPS's error (at least 3 m). Standing still,
// a GPS that wanders by 8 m leaves you where you are.
let gpsF = null, gpsAt = null, gpsLastT = 0;
function gpsFilter() { if (!here || !geo) return; const p = hereXZ(geo.lat, geo.lon), a = Math.max(3, geo.acc || 10), t = geo.t || performance.now();
  if (!gpsF) { gpsF = { x: p.x, z: p.z, v: a * a }; gpsLastT = t; return; }
  const dt = Math.max(0, Math.min(30, (t - gpsLastT) / 1000)); gpsLastT = t; const sp = geo.speed > 0.4 ? geo.speed : 0.3;
  gpsF.v += sp * sp * dt * dt + 0.5 * dt; const k = gpsF.v / (gpsF.v + a * a); gpsF.x += (p.x - gpsF.x) * k; gpsF.z += (p.z - gpsF.z) * k; gpsF.v *= 1 - k;
  const r = Math.max(3, 0.5 * a); if (!gpsAt || Math.hypot(gpsF.x - gpsAt.x, gpsF.z - gpsAt.z) > r || geo.speed > 0.7) gpsAt = { x: gpsF.x, z: gpsF.z }; }
// each picture: north eased toward the compass's, and, while following, your spot eased toward the GPS's
function settle(dt) {
  let d = fl.on || droneOn() ? 0 : northTarget - northYaw; /* (flying, the stick turns the world, not the compass) */ d = Math.atan2(Math.sin(d), Math.cos(d));
  let moved = false;
  // (after the review) a big turn (over 20 degrees) while you stand in the world is made inside a blink, not as a spin round you; on the table it turns quickly; small ones at 3 degrees a second
  if (Math.abs(d) > 20 * D && mode === 'stand') { if (!fadeAct) { note('turning to north'); blink(() => { northYaw = northTarget; setMode('stand', spot.x, spot.z); }); } }
  else { const step = Math.min(Math.abs(d), (Math.abs(d) > 20 * D ? 90 : 3) * D * dt); if (step > 1e-5) { northYaw += Math.sign(d) * step; moved = true; } }
  if (following && here && gpsAt && mode === 'stand' && siteKey === 'here') { const dx = gpsAt.x + snapOff.x - spot.x, dz = gpsAt.z + snapOff.z - spot.z, dist = Math.hypot(dx, dz); /* (snapOff: the LiDAR's sideways correction, below) */
    if (dist > 0.05) { const k = Math.min(1, dt * (arOn && dist < 50 ? 0.08 : 1.5)); /* (with ARKit, which follows your steps itself, the GPS only corrects its slow drift) */ spot.x += dx * k; spot.z += dz * k; moved = true; } }
  if (Math.abs(lidarTarget - lidarDy) > 0.005) { lidarDy += Math.sign(lidarTarget - lidarDy) * Math.min(Math.abs(lidarTarget - lidarDy), 0.5 * dt); moved = moved || mode === 'stand'; }
  if (Math.abs(liftTarget - lift) > 0.01) { lift += Math.sign(liftTarget - lift) * Math.min(Math.abs(liftTarget - lift), 1 * dt); moved = moved || mode === 'stand'; }
  if (moved) { if (mode === 'stand') setMode('stand', spot.x, spot.z); else if (mode === 'table') setMode('table'); }
}
let fog = null;
function setCam() { const close = mode !== 'stand', moonL = mode === 'moonland', near = moonL ? 0.3 : close ? 0.05 : 0.3, far = moonL ? 5e6 : close ? 60 : 3 * size; if (cam.near !== near || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); lens.key = ''; } }

let quakesOn = true, aimedQuake = null, quakePicks = 0; /* (set here and read in src/view/quakes.js) */

// ---------- what you look at ----------
// The ring in the middle of the view; where its line meets the ground, a marker. The line is followed through the
// terrain's grid in steps, then narrowed down, so no triangle by triangle search is needed (fast enough for each picture).
let ringFill = null, ring = null, marker = null, aimed = null, aimedPanel = null, focusMoves = 0;
// (0.8.12) every pick is seen: a ring that swells out from the aiming ring and fades in a quarter second, glacier blue
// when something happened, faint chalk when nothing was under the ring. It is drawn with the aiming ring (it moves
// with the head), so it never needs a new picture of its own.
let pulseMesh = null, pulseT = -1e9, pulseK = '', pulses = 0, missHinted = 0;
const PULSE = { panel: [ACCENT, 0.95, 1.9], move: [ACCENT, 0.95, 2.4], back: [ACCENT, 0.8, 1.7], miss: [CHALK, 0.45, 1.5] };
function pulse(k) { if (!PULSE[k]) return; pulseT = performance.now(); pulseK = k; pulses++; if (pulseMesh) pulseMesh.material.color.set(PULSE[k][0]); }
// (0.11.0) a new detail patch shows where it is: a low sandstone curtain along its edges rises and fades in 2.2 s (the
// patch's own edge blends into the ground, so without it there is nothing to say "this is now sharper")
const flashes = []; let flashMat = null; /* (0.11.5: one material for every flash, made at Start: a new one for each patch, let go after, had its programs built again in the middle of a picture each time, 4 of them with both eyes; part of a 528 ms freeze on the phone as detail went in) */
const flashMatGet = () => flashMat || (flashMat = new THREE.MeshBasicMaterial({ color: HEX.accentHi, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false }));
function edgeFlash(p) { const N = 48, pos = [], idx = [], c = [[p.x0, p.z0], [p.x0 + p.size, p.z0], [p.x0 + p.size, p.z0 + p.size], [p.x0, p.z0 + p.size], [p.x0, p.z0]], tall = p.size * 0.015;
  for (let e = 0; e < 4; e++) for (let i = 0; i <= N; i++) { const t = i / N, x = c[e][0] + (c[e + 1][0] - c[e][0]) * t, z = c[e][1] + (c[e + 1][1] - c[e][1]) * t, h = hAt(x, z), y = Number.isNaN(h) ? 0 : h;
    const v = pos.length / 3; pos.push(x, y, z, x, y + tall, z); if (i) idx.push(v - 2, v - 1, v, v - 1, v + 1, v); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const l = new THREE.Mesh(g, flashMatGet()); l.renderOrder = 13; l.frustumCulled = false; world.add(l); flashes.push({ l, t0: performance.now() }); }
function flashStep(now) { for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i], e = (now - f.t0) / 2200;
  if (e >= 1 || !f.l.parent) { world.remove(f.l); f.l.geometry.dispose(); flashes.splice(i, 1); continue; }
  if (f === flashes[flashes.length - 1]) f.l.material.opacity = 0.5 * (e < 0.12 ? kease.out(e / 0.12) : 1 - kease.smooth((e - 0.12) / 0.88)); } } /* (the material is shared: the newest flash sets it) */
function pulseStep(t) { flashStep(t); if (!pulseMesh) return; const e = (t - pulseT) / 260; if (e < 0 || e >= 1) { pulseMesh.visible = false; return; }
  const q = 1 - (1 - e) * (1 - e), P = PULSE[pulseK]; pulseMesh.visible = true; pulseMesh.scale.setScalar((1 + (P[2] - 1) * q) * (xrv.on ? ringScale(ring) : 1)); pulseMesh.material.opacity = P[1] * (1 - e); }
const lookD = new THREE.Vector3(0, 0, -1); let handAims = false; /* (0.11.33: the way you look; on a headset the line you pick with (rayO, rayD) can come from a hand instead) */
const rayO = new THREE.Vector3(), rayD = new THREE.Vector3(), inv = new THREE.Matrix4(), lo3 = new THREE.Vector3(), ld3 = new THREE.Vector3();
function groundHit() {
  if (!heights) return null; inv.copy(world.matrixWorld).invert();
  lo3.copy(rayO).applyMatrix4(inv); ld3.copy(rayO).add(rayD).applyMatrix4(inv).sub(lo3); const len = ld3.length(); ld3.divideScalar(len);
  const step = size / (M - 1) / 2, maxT = mode === 'table' ? size * 2 : size * 1.5; let t = 0, prev = 0;
  // start where the line enters the grid's square
  for (; t < maxT; t += step) { const x = lo3.x + ld3.x * t, z = lo3.z + ld3.z * t, y = lo3.y + ld3.y * t, h = hAt(x, z);
    if (!Number.isNaN(h) && y <= h) { let a = prev, b = t; for (let q = 0; q < 12; q++) { const mdl = (a + b) / 2, hm = hAt(lo3.x + ld3.x * mdl, lo3.z + ld3.z * mdl); if (lo3.y + ld3.y * mdl <= hm) b = mdl; else a = mdl; }
      return { x: lo3.x + ld3.x * b, z: lo3.z + ld3.z * b, y: hAt(lo3.x + ld3.x * b, lo3.z + ld3.z * b), t: b }; }
    if (ld3.y > 0 && y > 9000) break; prev = t; }
  return null;
}

let handPtsIn = null, camAcross = 68, picAspect = 0.5625, rot = 0, handRel = null, menuOn = false, menuYaw = 0, menuA = 0, listenUntil = 0, hintUntil = 0, wxUntil = 0, wxNext = null, wxQuiet = null, padWant = null, padShown = 0, srcUntil = 0, toolsNow = { open: false, sel: 0, items: [] }, toolsShown = 0, guideWant = false; /* (set here and read in src/view/: hand, panels, hud, sources-card, tools-ring, guide-card) */

// ---------- moving: a short blink to black, the move, and back (a glide at this scale would make you sick) ----------
// (0.8.16) Eased both ways (smoothstep): out in 0.16 s, back in 0.28 s. A move that has to wait for something (a new
// place's terrain, Where I am) holds the dark until it is ready, so the old place never shows again and the new one never
// pops in half made; after 0.3 s in the dark a card says what is coming. If it takes over 12 s, the view comes back anyway.
let afterMove = 0, moveMs = 0, fade = null, fadeT = 0, fadeAct = null, moves = 0, picks = 0, missed = 0, fadeWhat = '', holdT = 0, holds = 0, holdMs = 0, loadMesh = null; const missWhy = { sky: 0, edge: 0, face: 0 }; /* (0.8.11: why a pick found nothing, for the report) */
const FADE_OUT = 160, FADE_IN = 280, HOLD = () => {}, ease = (t) => t * t * (3 - 2 * t);
function blink(act, what) { if (fadeAct) return; fadeAct = act; fadeWhat = what || ''; fadeT = performance.now(); }
function loadCard(on) {
  if (!on) { if (loadMesh) loadMesh.visible = false; return; }
  if (!loadMesh || loadMesh.userData.what !== fadeWhat) { if (loadMesh) { scene.remove(loadMesh); loadMesh.material.map.dispose(); loadMesh.material.dispose(); loadMesh.geometry.dispose(); }
    loadMesh = textPanel([fadeWhat || 'Getting ready', 'Getting the terrain ready'], 0.56, 0.14, { icon: 'mountain', big: 44, small: 30 }); loadMesh.userData.what = fadeWhat; loadMesh.renderOrder = 52; scene.add(loadMesh); }
  fwd.set(0, 0, -1).applyQuaternion(head); const hy = Math.atan2(-fwd.x, -fwd.z), hp = Math.max(-30, Math.min(30, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / D)) * D, o = cam.position; /* (where you look, in the dark) */
  loadMesh.position.set(o.x - Math.sin(hy) * Math.cos(hp) * 1.4, o.y + Math.sin(hp) * 1.4, o.z - Math.cos(hy) * Math.cos(hp) * 1.4); loadMesh.rotation.set(hp, hy, 0, 'YXZ'); loadMesh.visible = true;
  loadMesh.material.opacity = 0.55 + 0.45 * ease(0.5 + 0.5 * Math.sin(performance.now() / 260)); } /* (it breathes while it waits) */
function fadeStep(now) { if (!fadeAct && fade.material.opacity === 0) return; const t = performance.now(), e = t - fadeT;
  if (fadeAct === HOLD) { fade.material.opacity = 1; fade.visible = true; loadCard(t - holdT > 300); if (t - holdT > 12000) { fadeAct = null; fadeT = t; loadCard(false); } return; }
  if (fadeAct && e >= FADE_OUT) { const a = fadeAct; fadeAct = null; fadeT = t; note('moving'); const tm = performance.now(); let r = null; try { r = a(); } catch (er) { self.postMessage({ error: er.message }); } moveMs = performance.now() - tm; if (moveMs > 30) note('moving (the move itself took ' + Math.round(moveMs) + ' ms)'); fade.material.opacity = 1;
    if (r && typeof r.then === 'function') { fadeAct = HOLD; holdT = t; holds++; const done = () => { if (fadeAct !== HOLD) return; holdMs = performance.now() - holdT; fadeAct = null; fadeT = performance.now(); loadCard(false); }; r.then(done, done); } /* (held in the dark until it is ready) */
    return; }
  fade.material.opacity = fadeAct ? ease(Math.min(1, e / FADE_OUT)) : ease(Math.max(0, 1 - e / FADE_IN)); fade.visible = fade.material.opacity > 0; }

// (0.7.5) the rock under a spot: Macrostrat's map, asked for the latitude and longitude of the spot (10 s, then it gives up)
async function rockAt(x, z, quiet) {
  if (!frame || !layerOn.geology || (quiet && rockLensStats().on)) return; /* (0.11.1: with What rock on, its card already names it) */ const ll = frameLatLon(x, z), ac = new AbortController(), tm = setTimeout(() => ac.abort(), 10000);
  // (the spot is sent rounded to about 100 m: a rock unit is far larger, and the exact place stays on the phone)
  try { const r = await fetch('https://macrostrat.org/api/v2/geologic_units/map?lat=' + ll.lat.toFixed(3) + '&lng=' + ll.lon.toFixed(3), { signal: ac.signal }); if (!r.ok) throw new Error('the rock map answered ' + r.status);
    const j = await r.json(), u = j && j.success && j.success.data && j.success.data[0]; clearTimeout(tm); if (!u) { if (!quiet) hint('No rock named', 'The map has no unit at that spot.'); return; }
    const num = (v) => (v == null || isNaN(+v) ? '' : Math.abs(+v) < 10 ? String(Math.round(+v * 10) / 10) : String(Math.round(+v))), top = u.t_int_name, bot = u.b_int_name;
    const when = bot && top && bot !== top ? bot + ' to ' + top : bot || top || u.best_int_name || '', yrs = u.b_age != null && u.t_age != null ? num(u.b_age) + ' to ' + num(u.t_age) + ' million years' : '';
    const lith = String(u.lith || ''), major = /Major:\{([^}]*)\}/.exec(lith), kind = (major ? major[1] : lith.replace(/[{}]|Major:|Minor:/g, '')).split(',')[0].trim().slice(0, 30);
    hint(u.name || u.strat_name || 'Unnamed rock unit', when ? when + (kind ? '; mostly ' + kind : '') : kind ? 'Mostly ' + kind : 'No age given',
      { kicker: 'Rock under the ring', stats: [u.b_age != null ? [num(u.b_age) + (u.t_age != null && num(u.t_age) !== num(u.b_age) ? '\u2013' + num(u.t_age) : ''), 'Ma', 'Million years old'] : null, kind ? [kind.split(' ')[0].replace(/^./, (c) => c.toUpperCase()), '', 'Mostly'] : null].filter(Boolean), source: srcLine('geology'), ms: 8000 }); rockPicks++; }
  catch (e) { clearTimeout(tm); if (!quiet) { rockErr = e && e.name === 'AbortError' ? 'the rock map did not answer in 10 s' : (e && e.message) || 'the rock map failed'; hint('No rock named', rockErr); } } }
const pickedBy = { tap: 0, key: 0, pinch: 0, rest: 0, voice: 0, pad: 0 }; /* (tap: a touch on the screen, which is what the viewer's button does; key: Space on a keyboard) */
function pick(by) {
  if (!ready || fadeAct) return;
  if (habPick()) return; /* (Balloon drop: A lets go of the balloon) */
  if (fl.on && !sxOn()) { flyBlocked++; return; } /* (0.11.20, the PC controller test: A while flying picked the ground and ended the flight. Flying, only flight's own controls act: C6) */ picks++; if (by) pickedBy[by] = (pickedBy[by] || 0) + 1; note('a pick'); restArm = false; restDir.copy(rayD);
  const feel = (k) => { pulse(k); self.postMessage({ feel: k, by }); }; /* (0.8.4: felt in the controller, where it can rumble; 0.8.12: every pick, by any means, is also seen as a pulse of the ring, and in the iPhone app felt in the phone when no controller can rumble) */
  if (sxOn()) { sxSight(); return; } /* (0.11.10: with the Sextant on, A takes a sight) */
  if (aimedPanel) { feel('panel'); const ap = aimedPanel; ap.userData.draw('picked'); ap.userData.lit = 'picked'; ap.userData.litT = performance.now(); ap.userData.pickedUntil = performance.now() + 160; ap.userData.act(); return; } /* (a blue flash as it is picked) */
  if (aimedQuake && mode !== 'scan' && mode !== 'model') { feel('panel'); showQuake(aimedQuake); return; } /* (a pick on an earthquake says what it was; it does not move you) */
  if (mode === 'moonland') return; /* (nothing to pick while you fly the lander) */
  if (mode === 'scan') { feel('move'); scanEnd(); return; }
  if (mode === 'model') { if (!measureDip()) { missed++; missWhy.face++; feel('miss'); } else feel('panel'); return; }
  if (mode === 'globe') { if (!aimedGlobe) { missed++; missWhy.sky++; feel('miss'); if (!missHinted++) hint('Nothing under the ring', 'Aim the ring at the globe, or look down for the places.'); return; } feel('move'); moves++; globeOpen(aimedGlobe); return; }
  if (!aimed) { missed++; missWhy[ld3.y > 0 ? 'sky' : 'edge']++; feel('miss'); if (!missHinted++) hint('Nothing under the ring', mode === 'table' ? 'Aim the ring at the model, or look down for the places.' : 'Aim the ring at the ground, or look down for the places.'); return; } /* (once a run: say why nothing happened) */ const x = aimed.x, z = aimed.z;
  feel(pinchBuilds ? 'panel' : 'move');
  if (pinchBuilds) { if (!building) { hint('Building detail', 'Fetching the elevation round that spot...'); buildPatch(x, z); } return; }
  moves++;
  if (mode === 'table') { warmDetail(x, z, true); } /* (0.10.10: fetched while the view blinks) */
  if (mode === 'table') blink(() => { following = false; setMode('stand', x, z); makePanels(); hint(site.name.split(',')[0], 'Pinch on the ground to walk there. Look at your feet for the table.'); rockAt(x, z, true); });
  else blink(() => { flyEnd(); if (following) { following = false; makePanels(); } rebase(); setMode('stand', x, z); rockAt(x, z, true); });
}

let scanMat = null, scanErr = '', pendingModel = null; /* (set here and read in src/view/scan.js) */


// ---------- (0.10.11) jet flight (src/flight.js): only the camera moves ----------
// Brian, 8 Dec: feel like a fighter jet or a spaceship when moving; "it doesn't need a cockpit or sound effects just the
// movement of the camera" (C10). The nose starts the way you look; the stick turns the whole place round you (northYaw),
// so everything that reads northYaw (the compass band, the sun, picks) stays right. Landing blinks you to the ground.
const FLY_BLOCK = { site: 1, detail: 1, here: 1, turnLeft: 1, turnRight: 1, go: 1 }; let flyBlocked = 0; /* (0.11.20: what the controller's other buttons send, ignored while flying; B, LB, the D-pad up, View and Menu still act) */
const fl = flight(), leanQ = new THREE.Quaternion(), leanAx = new THREE.Vector3(); let flyIn = [0, 0], bodyYaw = 0, flyStarts = 0, flyLands = 0, flyMs = 0, flyEye = null, flyPerfSet = false; /* (flyEye: where the eye is, behind the plane or in its seat: src/view/jet-plane.js) */
function flyStart() {
  if (mode !== 'stand' && mode !== 'table') { hint('Jet flight', 'Open a place first: flight is over the ground.'); return; }
  const go = () => { const x = mode === 'stand' ? spot.x : aimed ? aimed.x : tv.cx, z = mode === 'stand' ? spot.z : aimed ? aimed.z : tv.cz; if (following) { following = false; makePanels(); }
    fwd.set(0, 0, -1).applyQuaternion(head); bodyYaw = Math.atan2(-fwd.x, -fwd.z); if (mode !== 'stand') setMode('stand', x, z);
    let gTop = hAt(spot.x, spot.z); { const hd = bodyYaw - northYaw; for (let d = 250; d <= 3000; d += 250) { const h = hAt(spot.x - Math.sin(hd) * d, spot.z - Math.cos(hd) * d); if (h > gTop) gTop = h; } } /* (0.11.8: taken off over the highest ground in the first 3 km ahead, so no PULL UP at once) */
    fl.start(spot.x, spot.z, gTop, bodyYaw - northYaw); flyStarts++; flyMs = performance.now(); planeShow(true); flyEye = planeStep(fl, flyIn, 0); setMode('stand', flyEye.x, flyEye.z); if (un && un.on) { un.close(); lodStep(true); }
    hint('Jet flight', 'Right trigger: throttle up (past 85%: afterburner). Left trigger: down. Left stick: roll; pull back to climb and turn harder. D-pad up: behind the plane or in its seat. B: land.'); };
  pulse('panel'); if (mode === 'table') blink(go, 'Jet flight'); else go(); }
function flyEnd() { if (!fl.on) return; fl.stop(); flyLands++; flyIn = [0, 0]; warnStep('', 1, 0); flyEye = null; planeShow(false); }
function flyLand() { pulse('back'); const x = fl.x, z = fl.z; blink(() => { flyEnd(); setMode('stand', x, z); }); }
function flyStep(dt) { const w = walkIn || { x: 0, y: 0 };
  const turned = fl.step(dt, { sx: w.x, sy: w.y, thr: flyIn[1] || 0, brk: flyIn[0] || 0 }, hAt, size / 2, base);
  if (warnStep(fl.on ? fl.warn.text : '', dt, performance.now())) self.postMessage({ rumble: /PULL UP|STALL/.test(fl.warn.text) ? 'miss' : 'panel' }); /* (0.11.8: a new warning, felt once in the controller; never a sound, C10) */
  if (!flyPerfSet && planePerf()) { const pp = planePerf(); for (const k of Object.keys(fl.P)) if (pp[k] != null && Number.isFinite(+pp[k]) && +pp[k] > 0) fl.P[k] = +pp[k]; flyPerfSet = true; } /* (the F-104's published figures, once its spec is loaded: assets/models/f104.json) */
  northYaw = bodyYaw - fl.hdg; flyEye = planeStep(fl, flyIn, dt); if (turned || fl.v > 0 || w.y) setMode('stand', flyEye.x, flyEye.z); }
function flyStats() { return { on: fl.on, blocked: flyBlocked, v: Math.round(fl.v), above: fl.on ? Math.round(fl.y - hAt(fl.x, fl.z)) : null, top: Math.round(fl.top), km: Math.round(fl.flown / 100) / 10, lifted: Math.round(fl.lifted), edgeTurns: fl.edgeTurns, snaps: fl.snaps, stalls: fl.stalls, bled: Math.round(fl.bled), g: Math.round(fl.n * 10) / 10, thr: Math.round(fl.thr * 100), warn: warnShown(), warned: Object.fromEntries(Object.entries(fl.warned).filter(([k]) => k !== 'last')), starts: flyStarts, lands: flyLands, lean: Math.round(fl.lean() / D), plane: planeStats() }; }

// ---------- (easier controls, 7 Dec 2026) ----------
// Ways to pick and move besides the pinch and the viewer's button, each switched on or off on the start page, so the
// owner can try them side by side:
// - rest: hold the ring still on a panel for 1 s, or (if chosen) on the ground for 1.5 s; the ring fills as it runs
// - tilt: on the table, tip your head to one side to turn the model that way
// - voice, joystick and two fingers: worked out on the page, sent here as commands, walks, zooms and turns
const ctl = { rest: true, restGround: false, tilt: false, hand: true }; let restArm = true, restT = 0, restKey = null, restDir = new THREE.Vector3(), restAim = new THREE.Vector3(), walkIn = null;
const rightV = new THREE.Vector3();
function controls(now) {
  const dt = lastCtl ? Math.min(0.1, (now - lastCtl) / 1000) : 0; lastCtl = now;
  // rest to pick: the same target, with the head held within 2 degrees, for long enough
  const key = aimedPanel ? aimedPanel : aimedQuake ? aimedQuake : aimed && ctl.restGround ? 'ground' : null, need = aimedPanel || aimedQuake ? 1000 : 1500;
  // (after any pick it waits until the head has moved 4 degrees, so one long look picks only once)
  if (!restArm && rayD.angleTo(restDir) > 4 * D) restArm = true;
  if (!ctl.rest || !key || fadeAct || (building && key === 'ground')) { restKey = null; restT = 0; } /* (while detail builds, panels still pick) */
  else if (restArm && (key !== restKey || rayD.angleTo(restAim) > 2 * D)) { restKey = key; restT = now; restAim.copy(rayD); }
  const f = restKey && restArm ? Math.min(1, (now - restT) / need) : 0; ringFill.scale.setScalar(Math.max(0.001, f));
  if (f >= 1) { restKey = null; pick('rest'); }
  // tilt: the head's roll, past 10 degrees, turns the table at up to 60 degrees a second
  if (ctl.tilt && mode === 'table' && !menuOn) { rightV.set(1, 0, 0).applyQuaternion(cam.quaternion); const roll = Math.asin(Math.max(-1, Math.min(1, rightV.y))) / D;
    if (Math.abs(roll) > 10) { tv.yaw += Math.sign(roll) * Math.min(60, (Math.abs(roll) - 10) * 3) * D * dt; setMode('table'); } }
  // the joystick: at full size you walk the way you face, up to 40 m a second; on the table it slides the model
  if (mode === 'moonland') { mlStep(dt, walkIn, flyIn); return; }
  if (fl.on && mode === 'stand' && !fadeAct) flyStep(dt); ringStep(dt, performance.now()); /* (0.11.12: Ring run; it ends the round when you land) */
  if (fl.on && mode === 'stand' && !fadeAct) return;
  if (habOn()) { habInput(fadeAct ? null : walkIn); habStep(dt, performance.now()); return; } /* (Balloon drop: the left stick is the glider's) */
  if (droneOn() && !fadeAct) { droneStep(dt); return; } /* (0.11.13: the sticks fly the drone) */
  if (mode === 'globe' && globe && walkIn && !fadeAct) globe.stick(walkIn, dt);
  if (walkIn && (walkIn.x || walkIn.y) && !fadeAct) { const yaw = Math.atan2(-lookD.x, -lookD.z), fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    if (mode === 'stand') { const v = 40 * dt, wx = (fx * walkIn.y + rx * walkIn.x) * v, wz = (fz * walkIn.y + rz * walkIn.x) * v; wp.set(wx, 0, wz).applyAxisAngle(UP, -northYaw);
      const nx = spot.x + wp.x, nz = spot.z + wp.z; if (!Number.isNaN(hAt(nx, nz))) { if (following) { following = false; makePanels(); } setMode('stand', nx, nz); } }
    else if (mode === 'table') { const v = (0.4 * dt) / ((TABLE_W / size) * tv.zoom); wp.set(-(fx * walkIn.y + rx * walkIn.x) * v, 0, -(fz * walkIn.y + rz * walkIn.x) * v).applyAxisAngle(UP, -world.rotation.y);
      const lim = slideLim(); tv.cx = Math.max(-lim, Math.min(lim, tv.cx - wp.x)); tv.cz = Math.max(-lim, Math.min(lim, tv.cz - wp.z)); setMode('table'); } }
}
let lastCtl = 0;
// zoom the table in or out, keeping the spot under the ring (or the middle) where it is
function zoomTable(f) { if (mode !== 'table') return; const z2 = Math.max(0.5, Math.min(8, tv.zoom * f)); if (z2 === tv.zoom) return;
  if (aimed && f > 1) { tv.cx += (aimed.x - tv.cx) * (1 - tv.zoom / z2); tv.cz += (aimed.z - tv.cz) * (1 - tv.zoom / z2); }
  if (z2 <= 1) { tv.cx *= z2 < tv.zoom ? 0.5 : 1; tv.cz *= z2 < tv.zoom ? 0.5 : 1; }
  tv.zoom = z2; const lim = slideLim(); tv.cx = Math.max(-lim, Math.min(lim, tv.cx)); tv.cz = Math.max(-lim, Math.min(lim, tv.cz)); setMode('table'); }
// the four cuts round the table's square (turned with the model); away from the table they stand far off, never taken
// away, so the ground's graphics-chip program is not rebuilt at each move
const cutU = new THREE.Vector3(), cutC = new THREE.Vector3();
function clipTable(on) { if (!tableClip) return; const r = world.rotation.y, half = TABLE_W / 2; cutC.copy(TABLE_AT);
  tableClip.clippingPlanes.forEach((p, i) => { if (!on) { p.normal.set(0, 1, 0); p.constant = 1e6; return; }
    const sg = i & 1 ? -1 : 1; if (i < 2) cutU.set(Math.cos(r), 0, -Math.sin(r)); else cutU.set(Math.sin(r), 0, Math.cos(r));
    p.normal.copy(cutU).multiplyScalar(-sg); p.constant = sg * cutU.dot(cutC) + half; }); }
// how far the table's model may slide from its middle: zoomed in, only so far that the table stays covered
function slideLim() { return size / 2 * Math.max(0.15, 1 - 1 / tv.zoom); }
// a spoken command, as the page heard it
function command(c, arg, by) { note(by === 'voice' ? 'a spoken command' : 'a command'); if (by === 'voice') voiceCmds++; /* (0.7.2: only the voice's own are counted as spoken; the controller sends the same commands) */
  if (c === 'sextant') { sxTool(arg); return; } if (c === 'sight') { sxSight(); return; } if (c === 'skyclock') { sxClock(arg); return; } /* (0.11.10: Tools, Sextant; A takes a sight while it is on) */
  if (habCmd(c, arg)) return; /* (Balloon drop: Tools ring; X skips the climb, B stops) */
  if (fl.on && FLY_BLOCK[c]) { flyBlocked++; return; } /* (0.11.20, the PC controller test: D-pad down while flying went to the next place and ended the flight; X, Y and the D-pad's turns likewise. Flying, only flight's own controls act: C6) */
  if (c === 'go') return pick(by === 'voice' ? 'voice' : by || 'tap');
  if (c === 'rings') return ringStart(); /* (0.11.12: Tools ring, Ring run) */
  if (droneCmd(c, arg)) return; /* (0.11.13: Fly drone, its views, and B to stop) */
  if (planeCmd(c)) return; /* (F-104: D-pad up while flying, behind the plane or in its seat) */
  if (c === 'moonland') { if (mode === 'moonland') { pulse('back'); blink(() => { setMode('table'); makePanels(); }); } else { pulse('panel'); blink(() => { if (following) { following = false; makePanels(); } setMode('moonland'); mlStart({ cam, scene, hint }); }, 'Moon landing'); } return; } /* (Tools ring, Moon landing; again: back to the table) */
  if (c === 'table' && mode === 'moonland') { pulse('back'); blink(() => { setMode('table'); makePanels(); }); return; }
  if (c === 'jet') { if (fl.on) flyLand(); else flyStart(); return; } /* (0.10.11: Tools ring, Jet flight; again to land) */
  if (c === 'table' && sxClose()) return; /* (B closes the Sextant) */
  if (c === 'table' && fl.on) { flyLand(); return; } /* (B lands you where you are) */
  if (c === 'note') return dropNote(arg, by);
  if (c === 'zoomIn') return zoomTable(1.6); if (c === 'zoomOut') return zoomTable(1 / 1.6);
  if (c === 'earth' || c === 'moon') { const want = c === 'moon' ? 'moon' : 'earth'; if (mode === 'globe' && globe === globes[want]) { pulse('back'); blink(() => { setMode('table'); makePanels(); }); } else openGlobe(want); return; } /* (the Moon globe: Moon in the Tools ring; the other globe's entry switches to it) */ /* (0.10.0: Earth in the Tools ring, or "Earth" said; again to go back) */
  if (mode === 'globe' && (c === 'turnLeft' || c === 'turnRight')) { globe.spinBy((c === 'turnLeft' ? 1 : -1) * 30 * D); return; }
  if (mode === 'globe' && (c === 'zoomIn' || c === 'zoomOut')) { globe.zoomBy(c === 'zoomIn' ? 2 : 1 / 2); return; }
  if (mode === 'globe' && (c === 'detail' || c === 'layer')) { globeLayer(); return; } /* (on the globe X shows its next map) */
  if (c === 'turnLeft' || c === 'turnRight') { if (mode === 'table') gTot.tableMoved++; tv.yaw += (c === 'turnLeft' ? 1 : -1) * 30 * D; if (mode === 'table') setMode('table'); return; }
  if (c === 'table' && srcUntil > performance.now()) { srcUntil = 0; pulse('back'); return; } /* (B closes the Sources card first) */
  if (c === 'table' && cmpClose()) { pulse('back'); return; } /* (and the Compare card) */
  if (c === 'table' && deepClose()) { pulse('back'); hint('Back to today', 'Deep time closed.'); return; } /* (and deep time) */
  if (c === 'deeptime') { if (arg === 'off') { if (deepClose()) pulse('back'); } else deepTool(); return; } /* (0.11.2: Tools, Deep time; again: further back) */
  if (c === 'pass' && xrv.on) { hint('No see-through here yet', 'See-through uses a phone\'s camera. It is not made for a headset yet.'); return; }
  if (c === 'pass') { passSet(arg, by); return; } /* (0.11.11: Tools, See-through: room, walk, off) */
  if (c === 'compare') { compareTool(); return; } /* (0.10.6: Tools, Compare) */
  if (c === 'table') { pulse('back'); if (mode !== 'table') blink(() => { setMode('table'); makePanels(); }); return; }
  if (c === 'reset') { Object.assign(tv, { yaw: 0, zoom: 1, cx: 0, cz: 0 }); if (mode === 'table') setMode('table'); return; }
  if (c === 'detail') { if (aimed) { pulse('panel'); hint('Building detail', 'Fetching the elevation round that spot...'); buildPatch(aimed.x, aimed.z); } return; }
  if (c === 'rock') { rockLens(arg || 'toggle'); return; } /* (0.11.1: Tools, What rock, or "what rock" said: the card under the ring names the rock wherever it rests; again or "rocks off": off) */
  // (Brian, 7 Dec) one press starts a LiDAR scan and the next finishes it (the controller's left bumper)
  // (0.9.9) "Geo, underground" (its controller button is still to be chosen): see under the ground where the ring is (again: close it)
  if (c === 'under') { underToggle(); return; }
  if (c === 'sources') { srcToggle(); return; }
  if (c === 'scan') { if (mode === 'scan') scanEnd(); else if (arkit && arkit.lidar) blink(scanStart); else hint('No LiDAR scan here', 'Scanning needs the iPhone app, with Use ARKit on, on a phone with LiDAR.'); return; }
  if (c === 'look') { const n = looks.names[(looks.names.indexOf(looks.now) + 1) % looks.names.length]; looks.apply(n); if (scene) looks.setMode(looks.mode, cam.far, scene.background); self.postMessage({ saveLook: n }); hint('Look', looks.label(n)); if (menuOn) makePanels(); return; } /* (0.9.8: a tool in the Tools ring) */
  if (c === 'here') { if (geo) blink(() => loadSite('here').catch((e) => hint('Where you are', e.message)), 'Where you are'); return; }
  if (c === 'site' && SITES[arg] && arg !== siteKey) blink(() => loadSite(arg).catch((e) => self.postMessage({ error: e.message })), SITES[arg].name.split(',')[0]);
}
let voiceCmds = 0;

let handNow = false, handFresh = false; /* (set here and read in src/view/hand-moves.js) */


// ---------- building the scene ----------
function build() {
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x221c17); fog = new THREE.Fog(0x9cc0e0, 4000, 40000); scene.add(looks.dome); /* (the terrain's own fog is in its shader, src/looks.js; this one is for the rest) */
  cam = new THREE.PerspectiveCamera(80, W / 2 / H, 0.05, 60); scene.add(cam); warnMake(THREE, cam); planeLights(world); /* (0.11.14: the plane's lights, there from the start: src/view/jet-plane.js) */
  stereo = new THREE.StereoCamera(); stereo.eyeSep = 0.064;
  tableClip = new THREE.ClippingGroup(); tableClip.clippingPlanes = [0, 1, 2, 3].map(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)); scene.add(tableClip); tableClip.add(world); /* (0.10.3: on the table the model is cut at the table's edges, so zoomed in it stays on the table instead of reaching round you) */
  // the room the table stands in: the table, and a floor round you 1.6 m down
  tableTop = new THREE.Group(); scene.add(tableTop);
  // (native polish) the model stands on a stone pedestal, lighter in the middle where the model sits and darker to its
  // rounded rim, with a soft shadow on the floor under it, so the terrain looks set down rather than cut out and floating
  const shade = (px, stops) => { const c = new OffscreenCanvas(px, px), g = c.getContext('2d'), r = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    for (const [at, col] of stops) r.addColorStop(at, col); g.fillStyle = r; g.fillRect(0, 0, px, px); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const stoneTop = shade(256, [[0, '#6a625a'], [0.62, '#5a534c'], [0.9, '#433d38'], [1, '#2f2b27']]);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.88, 0.14, 64), [new THREE.MeshBasicMaterial({ color: 0x3e3935 }), new THREE.MeshBasicMaterial({ map: stoneTop }), new THREE.MeshBasicMaterial({ color: 0x1e1b19 })]);
  top.position.set(0, -0.71, -1.15); tableTop.add(top); /* (side, top, bottom: the top face sits where the old table top did) */
  const lip = new THREE.Mesh(new THREE.RingGeometry(0.925, 0.95, 64), new THREE.MeshBasicMaterial({ color: 0x766d65 })); lip.rotation.x = -Math.PI / 2; lip.position.set(0, -0.6395, -1.15); tableTop.add(lip); /* (light catching the rounded edge) */
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, EYE_H - 0.78, 48), new THREE.MeshBasicMaterial({ color: 0x2a2623 })); stem.position.set(0, (-EYE_H - 0.78) / 2, -1.15); tableTop.add(stem);
  const contact = new THREE.Mesh(new THREE.CircleGeometry(1.5, 64), new THREE.MeshBasicMaterial({ map: shade(128, [[0, 'rgba(0,0,0,0.62)'], [0.45, 'rgba(0,0,0,0.42)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2; contact.position.set(0, -EYE_H + 0.003, -1.15); tableTop.add(contact);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshBasicMaterial({ color: 0x2a241f })); floor.rotation.x = -Math.PI / 2; floor.position.y = -EYE_H; tableTop.add(floor);
  ring = new THREE.Mesh(new THREE.RingGeometry(0.011, 0.016, 48), new THREE.MeshBasicMaterial({ color: CHALK, depthTest: false, transparent: true, fog: false })); ring.renderOrder = 31; ring.position.z = -1.25; cam.add(ring); pulseMesh = new THREE.Mesh(new THREE.RingGeometry(0.0125, 0.0155, 48), new THREE.MeshBasicMaterial({ color: 0xc9854a, depthTest: false, depthWrite: false, transparent: true, opacity: 0, fog: false })); pulseMesh.renderOrder = 33; pulseMesh.position.z = -1.25; pulseMesh.visible = false; cam.add(pulseMesh); ringFill = new THREE.Mesh(new THREE.CircleGeometry(0.0095, 32), new THREE.MeshBasicMaterial({ color: 0xc9854a, depthTest: false, transparent: true, opacity: 0.85, fog: false })); ringFill.renderOrder = 32; ringFill.scale.setScalar(0.001); ring.add(ringFill); /* (fills as a rest counts) */
  { const edge = new THREE.Mesh(new THREE.RingGeometry(0.0102, 0.0168, 48), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, transparent: true, opacity: 0.45, fog: false })); edge.renderOrder = 30; edge.position.z = -0.0001; ring.add(edge); /* (a soft dark edge, so the ring reads on snow and on sky) */
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0018, 16), ring.material); dot.renderOrder = 31; ring.add(dot); }
  marker = new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 40), new THREE.MeshBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false })); marker.rotation.x = -Math.PI / 2; marker.renderOrder = 25; marker.visible = false; scene.add(marker);
  menu.visible = false; scene.add(menu);
  scanMat = new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }); scanG.visible = false; scene.add(scanG);
  fade = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); fade.renderOrder = 50; fade.position.z = -0.33; /* (inside both near planes: 0.05 m on the table, 0.3 m at full size) */ fade.visible = false; cam.add(fade);
  makeHand(); lensBuild(); makeQuakes(); standing = makeStanding(THREE, { scene, world, hAt }); un = makeUnder(THREE, { scene, world, hAt });
  globe = globes.earth = makeGlobe(THREE, { scene, label: textPanel, base: new URL('../assets/earth/', import.meta.url).href }); globe.setSites(SITES);
  globes.moon = makeGlobe(THREE, { scene, label: textPanel, base: new URL('../assets/moon/', import.meta.url).href, body: 'moon' }); /* (the Moon globe: the same globe, the Moon's own pack; no GEO-VR places on it) */
  // (0.9.1) buildings and city 3D (src/city3d.js): off unless switched on in Settings
  city = makeCity3d(THREE, { world, scene: () => scene, hAt, hint, frame: () => frame ? { ...frameLatLon(0, 0), size, base } : null,
    xz: (lat, lon) => { if (!frame) return null; const q = mercator(lat, lon, frame.z); return { x: ((q.x - frame.x0) / 3 - 0.5) * frame.size, z: ((q.y - frame.y0) / 3 - 0.5) * frame.size }; } });
  if (cityWant) { city.set(cityWant); cityWant = null; }
}
let city = null, cityWant = null;

// (0.11.32) a headset's head: its turn is used as it comes (the headset has already guessed it ahead), and its place goes
// the way ARKit's does. A jump of over 30 cm (the headset set straight ahead again) moves where you started, not you.
function xrPose() { if (!xrHead(head, arPos)) return; if (!arOn) { arOn = true; arBase.copy(arPos); } else if (xrv.jump || arPos.distanceTo(arPrev) > 0.3) { arBase.add(arOff.subVectors(arPos, arPrev)); arJumps++; } arPrev.copy(arPos); headT = abs(); headNew = true; }
// where the head is, from ARKit (see arBase above)
function arFollow() {
  if (!arOn) return; arOff.subVectors(arPos, arBase);
  if (mode === 'stand') { if (Math.abs(arOff.x) + Math.abs(arOff.z) > 1e-4) { const c = Math.cos(-northYaw), sn = Math.sin(-northYaw), dx = c * arOff.x + sn * arOff.z, dz = -sn * arOff.x + c * arOff.z; spot.x += dx; spot.z += dz; arBase.x = arPos.x; arBase.z = arPos.z; if (fl.on) { fl.x += dx; fl.z += dz; } /* (F-104: moved by the same step, since the eye can be behind the plane) */ /* (0.11.7: flying, the head's own steps move the jet; before, they landed it at once in the iPhone app) */ setMode('stand', spot.x, spot.z); }
    cam.position.set(0, arPos.y - arBase.y, 0); }
  else cam.position.copy(arOff);
}

// ---------- each picture ----------
// (after the review) the three worst gaps of the run, each with its time since Start, what the view had just started,
// and whether the page's own thread stopped too (its tick, every 200 ms, came late): if both stopped, it was the
// phone (the notice shade, heat, a call), not the view.
const fLog = []; let fGap = 0, fTop = ''; /* (each picture: [time, gap before it, the view's own time, what it last started], for scripts/load-bench.cjs; read and emptied with {frameLog:1}) */
let gaps = [], runT0 = 0; const ticks = []; /* (ticks: [page time, gap before it] for the last 20 s) */
function pageStalled(t1, gap) { const t0 = t1 - gap; return ticks.some(([t, g]) => g > Math.max(400, gap * 0.6) && t > t0 && t - g < t1); }
// (0.8.7) what each picture asks of the graphics chip: draws and triangles (three.js counts them), and with ?gputime=1
// the chip's own time for it (WebGPU's timestamp queries, read back every 20 pictures; where the browser does not offer
// them, nothing is measured and the report says so)
let handTold = 0, gpuTime = false, gpuBusy = false, gpuSince = 0, gpuMsSum = 0, gpuFrames = 0, callsSum = 0, trisSum = 0, chipFrames = 0;
function chipCount() { callsSum += renderer.info.render.drawCalls; trisSum += renderer.info.render.triangles; chipFrames++;
  if (!gpuTime || gpuBusy || ++gpuSince < 20) return; const n = gpuSince; gpuSince = 0; gpuBusy = true;
  renderer.resolveTimestampsAsync('render').then((ms) => { if (ms > 0) { gpuMsSum += ms; gpuFrames += n; } }).catch(() => {}).finally(() => { gpuBusy = false; }); }
function chipStats() { const f = Math.max(1, chipFrames), o = { n: chipFrames /* (0.11.5: pictures counted, so a report of 0 draws says whether none were counted or each drew nothing) */, draws: Math.round(callsSum / f), tris: Math.round(trisSum / f), gpuMs: gpuFrames ? gpuMsSum / gpuFrames : null, timed: gpuTime && !!(renderer.backend && renderer.backend.trackTimestamp) };
  callsSum = trisSum = chipFrames = 0; gpuMsSum = 0; gpuFrames = 0; return o; }
let prevNow = 0, picGap = 0, frameDt = 0, worstWhy = '', last = 0, pictures = 0, late = 0, worst = 0, drawMs = [], sinceReport = 0, pinch = false, wasPinch = false, handSeen = 0;
// (0.11.12) how fast the app answers (src/lag.js): a press, or the newest head reading, to the picture just drawn
const lagP = lagCount(), lagH = lagCount(); const pressQ = []; let headT = 0, headNew = false; /* (every press since the last picture: on a slow machine several come before one picture, and each is its own wait) */
function lagStep() { const t = abs(); while (pressQ.length) lagP.add(t - pressQ.shift());
  if (headNew && headT && performance.now() - runT0 > 2000) lagH.add(t - headT); headNew = false; }
function draw(now) {
  if (!going) return; if (!xrv.on) raf(draw); /* (a headset calls each picture itself) */
  if (!last) self.postMessage({ first: performance.timeOrigin + performance.now() }); /* (0.8.21: the first picture of a run, for the report's time from Start) */
  if (last) { const gap = now - last; pictures++; if (gap > 25) late++; if (gap > worst) { worst = gap; worstWhy = gap > 100 ? (now - lastEvent.t < gap + 400 ? lastEvent.what : 'nothing the view had started') : ''; }
    if (gap > 100 && performance.now() - runT0 > 2000) { gaps.push({ ms: Math.round(gap), at: Math.round((performance.now() - runT0) / 1000), why: worstWhy || (now - lastEvent.t < gap + 400 ? lastEvent.what : 'nothing the view had started'), end: Date.now(), page: null, own: Math.round(blk.sum), top: blk.top > 10 ? blk.what + ', ' + Math.round(blk.top) + ' ms' : '' }); gaps.sort((a, b) => b.ms - a.ms); gaps.length = Math.min(gaps.length, 3); } } fGap = last ? now - last : 0; fTop = blk.top > 2 ? blk.what + ' ' + Math.round(blk.top) + ' ms' : ''; last = now; blk.sum = blk.top = 0; blk.what = '';
  const t0 = performance.now(); frameDt = prevNow ? Math.min(0.1, (now - prevNow) / 1000) : 0; picGap = prevNow ? now - prevNow : 0; settle(last ? frameDt : 0); prevNow = now;
  if (xrv.on) xrPose(); cam.quaternion.copy(xrv.on ? head : headNow()); if (fl.on) cam.quaternion.premultiply(leanQ.setFromAxisAngle(leanAx.set(-Math.sin(bodyYaw), 0, -Math.cos(bodyYaw)), fl.lean())); arFollow(); if (mode === 'scan') scanG.position.copy(arBase).negate(); cam.updateMatrixWorld();
  // what the ring is on
  rayO.setFromMatrixPosition(cam.matrixWorld); rayD.set(0, 0, -1).applyQuaternion(cam.quaternion); lookD.copy(rayD);
  const pitch = Math.asin(Math.max(-1, Math.min(1, rayD.y))) / D;
  /* (0.9.9) with the ground open, looking down is for the hole: the places wait until you look almost straight down */
  if (!menuOn && pitch < (un && un.on ? -80 : -50) && mode !== 'scan') { menuOn = true; warmHere(); note('showing the places at your feet'); fwdH.set(0, 0, -1).applyQuaternion(head); menuYaw = Math.atan2(-fwdH.x, -fwdH.z) / D; /* (from the last reading, not the guess ahead: a fast nod down must not swing the menu round) */ placeMenu(); } else if (menuOn && pitch > -35) menuOn = false;
  if (xrv.on) { xrs.fly = mode === 'moonland' ? 'moon' : fl.on ? 'jet' : habOn() ? 'hab' : droneOn() ? 'drone' : ''; handAims = handsPoint(!!xrs.fly || sxOn()); if (handAims) handsGrab(slideLim, TABLE_W, TABLE_AT); handsShade(frameDt); }
  menuA = menuOn && ready ? Math.min(1, menuA + frameDt / 0.16) : Math.max(0, menuA - frameDt / 0.2); menu.visible = menuA > 0; /* (0.8.9: the panels at your feet fade in, rising 3 cm, and fade out) */
  if (menu.visible) { const e = menuA * menuA * (3 - 2 * menuA); for (const p of panels) p.material.opacity = e; menu.position.y = (e - 1) * 0.03; }
  const wasAimed = aimedPanel; aimedPanel = panelHit(); if (aimedPanel && aimedPanel !== wasAimed) { focusMoves++; self.postMessage({ sfx: 'move', focus: true }); } /* (0.11.0: the console tick, heard and felt, each time the focus moves to a tile) */
  for (const p of panels) { const u = p.userData, lit = p === aimedPanel; if (u.lit !== lit && !(performance.now() < (u.pickedUntil || 0))) { u.lit = lit; u.draw(lit); u.litT = performance.now(); }
    const e = Math.min(1, (performance.now() - (u.litT || 0)) / 140), sc = u.lit === true ? 1 + 0.05 * kease.back(e) : u.lit === 'picked' ? 0.97 + 0.03 * kease.out(e) : 1.05 - 0.05 * kease.out(e); p.scale.setScalar(u.litT ? sc : 1); } /* (the focus lifts the tile with a small overshoot in 0.14 s, a pick presses it in) */
  aimed = aimedPanel || mode === 'scan' || mode === 'model' || mode === 'globe' || mode === 'moonland' ? null : groundHit(); aimedQuake = aimedPanel || mode === 'scan' || mode === 'model' || mode === 'globe' || mode === 'moonland' ? null : quakeHit();
  aimedGlobe = mode === 'globe' && !aimedPanel && globe ? globe.hit(rayO, rayD) : null; if (globe) globe.update(frameDt, cam, aimedGlobe); if (mode === 'globe' && tableTop) tableTop.visible = globe.view.zoom < 1.25; /* (zoomed, the globe would sink through the pedestal: it goes, and the globe hangs in the room) */
  if (aimedQuake) { qMark.position.set(aimedQuake.x, aimedQuake.fy, aimedQuake.z); qMark.scale.set(aimedQuake.r * 0.9, (aimedQuake.r * 0.9) / quakeEx, aimedQuake.r * 0.9); qMark.visible = true; } else qMark.visible = false;
  if (aimed) { lp.set(aimed.x, aimed.y, aimed.z).applyMatrix4(world.matrixWorld); marker.position.copy(lp); const dist = lp.distanceTo(rayO); marker.scale.setScalar(Math.max(0.004, dist * 0.018)); marker.visible = true; } else marker.visible = false;
  if (xrv.on) { let at = null; /* (0.11.33: the ring goes where the hand's line lands, then a pick that was asked for is made) */
    if (handAims) at = aimedPanel ? onPanel(aimedPanel) : aimedQuake ? wp.set(aimedQuake.x, aimedQuake.fy, aimedQuake.z).applyMatrix4(world.matrixWorld) : aimed ? lp : aimedGlobe ? aimedGlobe.at : null;
    handsRing(handAims, at, ring, pulseMesh); if (xrs.fly && xrs.scheme !== 'pad') ring.visible = false; const t = handsTaken(); if (t) pick(t.by); }
  // the hand: a pinch, or the viewer's button, picks
  // (0.7.7) with hand moves on, the pick comes as the fingers open, and a pinch that moves turns or zooms the table
  if (ctl.hand) handMoves(now); else if (pinch && !wasPinch) pick('pinch'); wasPinch = pinch;
  controls(now);
  ring.material.color.set(moves2.dragging ? 0xb4e4f7 : pinch ? 0x4fd08a : performance.now() - handSeen < 400 ? LIVE : CHALK); /* (chalk; blue while a hand is seen; green on a pinch; pale ice blue while a pinch drags the table; 7 Dec: no yellow, CORRECTIONS.md C1) */
  if (hintLater && mode === 'stand' && hintLater[0] === 'Map data') { hintLater = null; creditSeen = {}; } /* (0.9.0: standing, the credit is in the compass band) */
  if (hintLater && performance.now() > hintUntil && !menuOn) { const h = hintLater; hintLater = null; hint(h[0], h[1]); } /* (the credit, once, after the place's own words) */
  if (wxNext && ready && !fadeAct && !guide.active && !guideWant) { showWeather(wxNext); wxNext = null; }
  padCardStep(performance.now(), frameDt); guideStep(performance.now()); srcStep(performance.now(), frameDt); cmpStep(performance.now(), frameDt); rockLensStep(performance.now(), frameDt); deepStep(performance.now(), frameDt); sxStep(performance.now(), frameDt); hudStep(now, frameDt); hudOverlaps(); placeHand(performance.now()); pulseStep(performance.now()); fadeStep(now);
  if (city) city.show(mode === 'stand'); /* (0.9.1: at full size only: on the table the whole place is a metre across, and its heights are drawn 1.5 times) */
  if (city && city.visible && mode === 'stand') city.update(xrv.on && xrv.eyes.length ? xrv.eyes : lens.on ? lens.eyes.map((e) => e.cam) : mono ? [cam] : [stereo.cameraL, stereo.cameraR], xrv.on ? xrv.w : lens.on && lens.ew ? lens.ew : mono ? W : W / 2, xrv.on ? xrv.h : lens.on && lens.eh ? lens.eh : H); /* (the eyes as last drawn) */
  if (mode === 'stand') { lodStep(false); autoDetail(performance.now()); } standing.update(cam, now, mode === 'stand' && !menuOn && ready, northYaw, spot); if (un.on) un.update(cam); glideStep(); warmStep(performance.now()); looks.follow(cam); passStep(); scopeStep(); renderer.info.reset(); if (xrv.on) xrRender(); else if (lens.on) lensRender(); else plainRender(); chipCount();
  lagStep();
  drawMs.push(performance.now() - t0); busy('the picture itself', performance.now() - t0); if (fLog.length < 4000) fLog.push([Math.round(now), Math.round(fGap * 10) / 10, Math.round((performance.now() - t0) * 10) / 10, lastEvent.what, fTop]); if (performance.now() - fadeT < 600) afterMove = Math.max(afterMove, performance.now() - t0);
  if (now - sinceReport >= 1000) { sinceReport = now; eyesPace(pictures, late, now); if (going) heatS[heat]++;
    self.postMessage({ stats: { lag: { press: lagP.sum(), head: lagH.sum() }, rings: ringStats(), pictures, late, worst, xr: xrv.on ? { w: xrv.w, h: xrv.h, lost: xrv.lost, ...handsStats(), yaw: Math.round(Math.atan2(-lookD.x, -lookD.z) / D) } : null, drawMs: drawMs.length ? drawMs.reduce((a, b) => a + b, 0) / drawMs.length : 0, backend, lens: lens.on ? { size: lens.size, fov: lens.fov, ew: lens.ew, eh: lens.eh } : null, picks, moves, focusMoves, missed, notesDropped, missWhy: { ...missWhy }, worstWhy, pickedBy, voiceCmds, listening: performance.now() < listenUntil, flight: flyStats(), drone: droneStats(), hab: habStats(), moonLanding: mlStats(), tableView: { zoom: tv.zoom, yaw: Math.round(tv.yaw / D), cx: Math.round(tv.cx), cz: Math.round(tv.cz), lim: Math.round(slideLim()), cut: !!(tableClip && tableClip.clippingPlanes[0].constant < 1e5), tall: Math.round(tableEx() * 100) / 100 }, spot: { x: Math.round(spot.x), z: Math.round(spot.z) }, gaps, quakes: { on: quakesOn, n: quakes.length, picked: quakePicks, aim: !!aimedQuake }, afterMove: Math.round(afterMove), moveMs: Math.round(moveMs), chip: chipStats(), standing: standing ? standing.counts() : null, under: un ? un.counts() : null, lod: { on: lodOn, skirt: !!(skirt && skirt.visible), tris: lodTris, full: (terrain ? (M - 1) * (M - 1) * 2 : 0) + patches.length * (PM - 1) * (PM - 1) * 2 }, guideNow: guide.active ? guide.line() : null, heat: { now: heat, s: heatS.slice() }, eyes: { scale: eyes.scale, eased: eyes.eased, low: eyes.low, steps: eyes.steps, fixed: eyes.fixed, from: eyes.from == null ? 1 : eyes.from }, predict: { on: predictOn, loaded: !!core, jumps: headJumps, share: predictFrames ? predictUsed / predictFrames : 0, lead: LEAD_MS, rate: core && predictOn ? Math.round(core.head_rate()) : 0 }, aim: aimedPanel ? 'panel' : aimed ? 'ground' : aimedGlobe ? 'globe' : '', globeAim: aimedGlobe ? [aimedGlobe.lat, aimedGlobe.lon, aimedGlobe.site || ''] : null, loading: { pipes: renderer._pipelines && renderer._pipelines.caches ? renderer._pipelines.caches.size : 0, glides: glideCount, refills, warmed: warmAsked, gliding: glides.length, true: patchesTrue() }, detail: { auto: autoOn, autoBuilt, built: patchesBuilt, ms: patchMs, lidarMs, err: patchErr, on: pinchBuilds, src: { ...patchSrc }, last: patchLast, why: patchWhy }, compass: northKnown ? { acc: northAcc, yaw: Math.round(((northYaw / D) % 360 + 360) % 360), from: northFrom } : null, ar: arOn ? { x: cam.position.x, y: cam.position.y, z: cam.position.z, jumps: arJumps, track: arTrack } : null, scan: { points: scanPts, tris: scanTris, pieces: scanMeshes.size, err: scanErr, dips, mapped: scanMapped(), fromMap: scanFromMap, colours: scanCol, rocks: bumpN.rock, plants: bumpN.plant }, ground: snapSt.runs || snapSt.few ? { ...snapSt, ms: snapSt.ms.length ? snapSt.ms.slice().sort((a, b) => a - b)[snapSt.ms.length >> 1] : 0, dy: lidarDy, off: Math.hypot(snapOff.x, snapOff.z) } : null, gps: geo ? { acc: geo.acc, alt: geo.alt, altAcc: geo.altAcc, above: gpsAbove, following, where: here && siteKey === 'here' } : null, mode: { table: 'on the table', stand: 'standing at full size', scan: 'scanning with the LiDAR', model: 'a scanned model on the table', moonland: 'flying the Moon lander', globe: globe && globe.stats().body === 'moon' ? 'looking at the Moon globe' : 'looking at the Earth globe' }[mode], globe: globes.earth ? globes.earth.stats() : null, moonGlobe: globes.moon ? globes.moon.stats() : null, globeNow: globe ? globe.stats().body : '', site: site ? site.name : '', siteKey, geology: { on: !!layerOn.geology, tiles: { ...layStats.geology }, picks: rockPicks, lastErr: rockErr, rockMode: false }, rockLens: rockLensStats(), imagery: { on: !!layerOn.imagery, tiles: { ...layStats.imagery } }, atlas: { gravity: { on: !!layerOn.gravity, got: layStats.gravity.got, span: layStats.gravity.span || null }, geoid: { on: !!layerOn.geoid, got: layStats.geoid.got, span: layStats.geoid.span || null } }, pulses, moving: { holds, holdMs: Math.round(holdMs), held: fadeAct === HOLD }, feet: panels.map((p) => p.userData.title), padCard: { on: !!(padMesh && padMesh.visible && padMesh.userData.a > 0.5), shown: padShown }, sources: { on: performance.now() < srcUntil, shown: srcShown }, deep: deepCounts(), sextant: sxCounts(), hud: { on: hud.on, overlaps: hud.overlaps, worst: hud.worst, weatherAtFeet: !!wxQuiet, menu: Math.round(menuA * 100) / 100 }, handMoves: { on: ctl.hand, ...moves2.counts, turned: Math.round(handTurn.turned), zoomed: handTurn.zoomed }, look: looks.now, pass: passStats(), scope: scopeStats(), city3d: city ? city.stats() : null, buildMs, hand: performance.now() - handSeen < 1000 } });
    pictures = 0; late = 0; worst = 0; worstWhy = ''; drawMs = []; }
  for (const g of gaps) if (g.page == null && Date.now() - g.end > 1500) g.page = pageStalled(g.end, g.ms); /* (decided once the page's ticks round it are in) */
}

self.onmessage = (e) => { const t = performance.now(), r = onMsg(e); busy('a message (' + Object.keys(e.data || {}).slice(0, 2).join(', ') + ')', performance.now() - t); return r; };
async function onMsg(e) { const m = e.data;
  try {
    if (m.frameLog) { self.postMessage({ frameLog: fLog.splice(0) }); return; }
    if (m.ahead != null && !m.canvas) aheadOn = !!m.ahead; /* (for the checks) */
    if (m.forgetTiles) { tileW.postMessage({ forget: 1 }); warmed.clear(); return; } /* (0.10.10, for the checks: the tiles kept this run let go) */
    if (m.layers && !ready) layerOn = { ...m.layers }; /* (before the first place is made, so it is draped from the start) */
    if (m.canvas) { mono = !!m.mono; if (m.xr) { setScheme('touch'); guideWords('touch'); } tilesOnly = m.detail === 'tiles'; lodOn = m.lod !== '0'; skirtOn = m.skirt !== '0'; autoOn = m.autoDetail !== false; aheadOn = m.ahead !== false; /* (0.10.10: ?ahead=0, nothing fetched ahead, for checks that count every tile) */ /* (0.9.0: ?lod=0 draws every point everywhere, to compare) */ if (mono) lens.on = false; W = m.w; H = m.h; dpr = m.dpr || 1; SITES = m.sites || {}; Object.assign(lens, m.lens || {});
      renderer = new THREE.WebGPURenderer({ canvas: m.canvas, antialias: false, forceWebGL: !!m.webgl, trackTimestamp: !!m.gputime }); gpuTime = !!m.gputime; eyes.fixed = m.eyes === 'full' || +m.eyes > 0; if (+m.eyes > 0) eyes.scale = Math.max(0.5, Math.min(1, +m.eyes)); /* (?eyes=0.7: held at that size, to measure) */ /* (0.8.7: ?gputime=1 times each picture on the graphics chip, where the browser allows) */
      renderer.onDeviceLost = (info) => self.postMessage({ error: 'The graphics chip was lost: ' + ((info && info.message) || '') });
      await renderer.init(); backend = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
      renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); build();
      if (m.site === 'earth') globeWant = true; await loadSite(m.site === 'earth' || !SITES[m.site] && m.site !== 'here' ? Object.keys(SITES)[0] : m.site); await warm(); ready = true; self.postMessage({ viewReady: true }); if (pendingModel) { const pm = pendingModel; pendingModel = null; onScan(pm); } if (pendingSite && pendingSite !== siteKey) { const k = pendingSite; pendingSite = null; await loadSite(k); } if (layerSig() !== drapedSig) restyle(); if (wantGo) { going = true; last = 0; raf(draw); if (globeWant) openGlobe(); } }
    if (m.site === 'earth') { if (ready && going) openGlobe(); else globeWant = true; } /* (0.10.0: Earth chosen on the start page: the globe opens at Start) */
    else if (m.site && !m.canvas) { globeWant = false; if (!ready) pendingSite = m.site; else if (m.site !== siteKey) await loadSite(m.site); }
    if (m.globeLook && globe && cam) { cam.updateMatrixWorld(); self.postMessage({ globeLook: globe.lookAt(m.globeLook[0], m.globeLook[1], rayO.setFromMatrixPosition(cam.matrixWorld)) }); } /* (for the checks: which way to look to put the ring on a spot) */
    if (m.globeFace && globe) globe.faceTo(m.globeFace[0], m.globeFace[1], true); /* (for the checks) */
    if (m.xrSession) { await xrBegin(m.xrSession, draw, () => { handAims = false; handsAway(ring, pulseMesh); }); arOn = false; self.postMessage({ xrOn: true }); } /* (0.11.32: the headset's session, before go) */
    if (m.go) { if (m.size) { W = m.size.w; H = m.size.h; if (renderer && cam) { /* (0.8.19: cam too: a Start that comes while WebGPU is still starting, before the scene is built, threw here and the view never began) */ renderer.setSize(W, H, false); cam.aspect = W / 2 / H; cam.updateProjectionMatrix(); lens.key = ''; } }
      if (ready) { if (!going) { going = true; last = 0; if (!xrv.on) raf(draw); } } else wantGo = true; gaps = []; runT0 = performance.now(); lagP.reset(); lagH.reset();
      /* (0.9.5) each run's report counts its own eased seconds; a smaller size kept from the run before (a phone still hot) is said */
      eyes.eased = 0; eyes.steps = 0; eyes.low = eyes.from = eyes.scale; heatS.fill(0);
      /* (0.9.6) and every count the report gives is this run's own: the view lives on between a Stop and the next Start, and
         Brian's 0.9.2 report added a run's picks, presses and guide steps to the run before (40 picks, "8 of 5 steps") */
      picks = moves = missed = voiceCmds = pulses = padShown = holds = holdMs = rockPicks = quakePicks = headJumps = predictUsed = predictFrames = missHinted = 0; /* (the detail patches' counts stay: the patches themselves stay with the place) */
      for (const o of [missWhy, pickedBy]) for (const k of Object.keys(o)) o[k] = 0; if (globeWant && ready) openGlobe(); }
    if (m.size && !m.go && renderer && cam) { W = m.size.w; H = m.size.h; renderer.setSize(W, H, false); cam.aspect = W / 2 / H; cam.updateProjectionMatrix(); lens.key = ''; }
    if (m.hidden) note('the page was out of sight (another app, a notice or the lock screen)');
    if (m.away) note(m.away);
    if (m.tick) { ticks.push([m.tick, m.tickGap || 0]); while (ticks.length && m.tick - ticks[0][0] > 20000) ticks.shift(); }
    if (m.layers) { const was = layerSig(); layerOn = { ...m.layers }; if (ready && layerSig() !== was) restyle(); }
    if (m.pinchBuilds != null) pinchBuilds = !!m.pinchBuilds; /* (for the checks only: a pick builds detail instead of moving you; nothing in the view sets it) */
    if (m.geo) { const first = !geo; geo = m.geo; gpsFilter(); if (first && ready) makePanels(); }
    if (m.north != null) { northTarget = m.north; northAcc = m.northAcc; northFrom = m.northFrom || 'compass'; if (!northKnown) { northKnown = true; } }
    if (m.pos) { arPos.fromArray(m.pos); if (!arOn) { arOn = true; arBase.copy(arPos); } else if (arPos.distanceTo(arPrev) > 0.3) { arBase.add(arOff.subVectors(arPos, arPrev)); arJumps++; } arPrev.copy(arPos); arTrack = m.track || ''; }
    if (m.arkit) { arkit = m.arkit; if (ready) makePanels(); }
    if (m.hand3 !== undefined) { if (m.hand3) { handRel = m.hand3; handSeen = performance.now(); pinch = !!m.pinch; handNow = true; handFresh = true; } else { pinch = false; handNow = false; } }
    if (m.scanPort) { snapPort = m.scanPort; m.scanPort.onmessage = (ev) => onScan(ev.data); }
    if (m.scanSaved) hint('Scan saved', m.scanSaved + ': on the start page, and in the Files app (GEO-VR, Scans)');
    if (m.scanSaveErr) hint('The scan was not saved', m.scanSaveErr);
    if (m.scanErr) { scanErr = m.scanErr; if (mode === 'scan') { setMode('table'); makePanels(); hint('The scan stopped', scanErr); } }
    if (m.scanStart) scanStart(); /* (for the checks) */
    if (m.groundAny) groundAny = true;
    if (m.scanColours) { scanColours(m.scanColours); if (mode === 'model') makePanels(); } /* (for the checks) */
    if (m.compareTest) compareIn(m.compareTest); /* (for the checks: a made-up comparison of the scan on the table) */
    if (m.dipTest && mode === 'model') { scanG.updateMatrixWorld(true); box3.setFromObject(scanG); box3.getCenter(bc); cam.getWorldPosition(rayO); rayD.copy(bc).sub(rayO).normalize(); measureDip(); } /* (for the checks: the ring on the model's middle) */
    if (m.cam) { if (m.cam.w && m.cam.h) picAspect = Math.min(m.cam.w, m.cam.h) / Math.max(m.cam.w, m.cam.h); if (m.cam.across) camAcross = m.cam.across; }
    if (m.size && m.size.rot != null) rot = m.size.rot;
    if (m.lens) { Object.assign(lens, m.lens); if (mono) lens.on = false; lens.key = ''; }
    if (m.headReset && core) core.head_reset(); /* (straight ahead set afresh: the earlier readings forgotten) */
    if (m.predict != null) predictOn = !!m.predict;
    if (m.heat) heatSet(m.heat); /* (0.9.6) */
    if (m.head) { head.fromArray(m.head);
      /* (0.9.5) a jump in the head's direction faster than a head turns (800 degrees a second: ARKit setting itself again, say)
         is not guessed ahead across: Brian's 0.9.2 report showed 1483, and a guess across a jump overshoots by 25 to 33 degrees
         for a few pictures. The guess starts again from the new direction. */
      if (core && m.t) { if (headPrevT && m.t > headPrevT && headPrev.angleTo(head) / D / ((m.t - headPrevT) / 1000) > 800) { core.head_reset(); headJumps++; }
        headPrev.copy(head); headPrevT = m.t; core.head_push(m.t, m.head[0], m.head[1], m.head[2], m.head[3]); } }
    if (m.tap) { if (xrv.on) handsTap(m.by || 'tap', m.hand); else pick(m.by || 'tap'); }
    if (m.ctl) { const w = ctl.with; Object.assign(ctl, m.ctl); if (ready && ctl.with !== w) makePanels(); }
    if (m.scheme) { setScheme(m.scheme); guideWords(m.scheme); padCardNew(); if (ready) makePanels(); } /* (0.11.33: other controls picked up on a headset) */
    if (m.padCard) padWant = m.padCard; /* (0.8.4) */
    if (m.tourCard) { const c = m.tourCard; hint(c.title, c.line, { kicker: c.kicker, ms: c.ms, tone: c.tone }); } /* (GEO-VR 2.0: the test tour's and heat test's cards, src/tour.js) */
    if (m.eyesHold != null) { eyes.fixed = m.eyesHold > 0; eyes.scale = m.eyesHold > 0 ? m.eyesHold : 1; lens.key = ''; } /* (the heat test's 85% eyes; 0 lets the eyes ease by themselves again) */
    if (m.tools) { const was = toolsNow.open; toolsNow = m.tools; if (toolsNow.open && !was) { toolsShown++; planeWarm(); sxWarm(); } /* (0.11.14: Jet flight is first in the ring: the plane made ready now; 0.11.19: on the Fly page, LB, A, A) */ if (!toolsNow.open || ready) toolsDraw(); }
    if (m.guide === 'start') guideWant = true; else if (m.guide === 'stop') { guide.stop(performance.now()); guideWant = false; }
    if (m.layers) { quakesOn = m.layers.quakes !== false; if (quakeGroup) quakeGroup.visible = quakesOn; if (!quakesOn) aimedQuake = null; }
    if (m.quakes) quakesSet(m.quakes);
    if (m.peaks && m.peaks.key === siteKey && frame && standing && m.peaks.list && m.peaks.list.length) standing.setPeaks(m.peaks.list, (lat, lon) => { const t = mercator(lat, lon, frame.z); return { x: ((t.x - frame.x0) / 3 - 0.5) * frame.size, z: ((t.y - frame.y0) / 3 - 0.5) * frame.size }; }); /* (0.9.0: named peaks, src/peaks.js on the page) */
    if (m.standAt && ready) { blink(() => { flyEnd(); setMode('stand', m.standAt[0], m.standAt[1]); makePanels(); }); } /* (for the checks: stand at a spot of the place) */
    if (m.city3d) { if (city) city.set(m.city3d); else cityWant = { ...(cityWant || {}), ...m.city3d }; }
    if (m.quakeLook != null) { const q = quakes[m.quakeLook]; if (q) { world.updateMatrixWorld(true); qv.set(q.x, m.quakeAt === 'focus' ? q.fy : q.gy, q.z).applyMatrix4(world.matrixWorld).sub(rayO.setFromMatrixPosition(cam.matrixWorld)); const l = qv.length();
      self.postMessage({ quakeLook: [Math.atan2(-qv.x, -qv.z) / D, Math.asin(qv.y / l) / D] }); } } /* (for the checks: which way to look to see one) */
    if (m.look) { looks.apply(m.look); if (scene) looks.setMode(looks.mode, cam.far, scene.background); }
    if (m.listen) listenCue(m.listen.on, m.listen.ms);
    if (m.passAcross !== undefined) passAcross(m.passAcross); if (m.passFrame) passFrame(m.passFrame); if (m.passRefused) passRefused(m.passRefused); /* (0.11.11: the camera's pictures, and a camera that could not be had) */
    if (m.scopeOn !== undefined) scopeOn(m.scopeOn); if (m.scopeFrame) scopeFrame(m.scopeFrame); if (m.scopeHint) scopeHint(m.scopeHint); if (m.scopeFlash) scopeFlash(); /* (0.11.25: the Pi microscope) */
    if (m.cmd) command(m.cmd, m.arg, m.by);
    if (m.noteRec) { hint('Recording a voice memo', 'Let go to drop the note here.'); hintUntil = performance.now() + 30000; }
    if (m.notesHere) { noteLL = m.notesHere; if (ready) pinsMake(); }
    if (m.moonSpeed) mlSpeed(m.moonSpeed); /* (for the checks: simulated time faster) */
    if (m.head && m.t) { headT = m.t; headNew = true; } if (m.pressT && pressQ.length < 30) pressQ.push(m.pressT); /* (0.11.12: when the reading or the press was taken, on the page) */
    if (m.walk) walkIn = m.walk; if (m.thr) flyIn = m.thr; if (m.droneWind) droneWind(m.droneWind); if (m.stick2) droneInput(m.stick2); /* (the triggers, held: [left, right]) */
    if (m.weather) wxNext = m.weather;
    if (m.hudDemo === 'off') { hintUntil = wxUntil = listenUntil = 0; if (wxQuiet) { wxQuiet = null; if (ready) makePanels(); } } else if (m.hudDemo) { hint(m.hudDemo === 'data' ? 'M3.4 earthquake' : 'A hint', m.hudDemo === 'data' ? 'An example card: 2 hours ago, Dec 8, 12:40 AM.' : 'Words that say what to do next, for a few seconds.', m.hudDemo === 'data' ? { kicker: 'Earthquake (example)', stats: [['3.4', '', 'Magnitude'], ['7', 'km', 'Deep'], ['2', 'hours', 'Ago']], legend: QLEGEND, source: srcLine('quakes') } : { kicker: 'Hint' }); hintUntil = performance.now() + 30000; wxNext = { title: 'Winter Storm Warning', line: 'Severe, until 6 PM', alert: true }; listenCue(true, 30000); padWant = 'show'; } /* (held 30 s, not 6 and 8: a slow test machine drew the first picture after the hint had gone) */ /* (0.8.9, for the checks and pictures: every card at once) */
    if (m.zoomBy && mode === 'globe') globe.zoomBy(m.zoomBy * m.zoomBy); /* (0.10.5: twice as fast on the globe: it goes from 1 to 800 times) */ else if (m.zoomBy) { zoomTable(m.zoomBy); if (mode === 'table') gTot.tableMoved++; }
    if (m.turnBy && mode === 'globe') globe.spinBy((m.turnBy * 1.5) / globe.view.zoom); else if (m.turnBy) { if (mode === 'table') gTot.tableMoved++; tv.yaw += m.turnBy; if (mode === 'table') setMode('table'); }
    if (m.stop) going = false;
    if (m.eyesFeed) for (const [pics, lateN] of m.eyesFeed) { lastEvent.t = -1e9; eyesPace(pics, lateN, performance.now() + (eyes.feedT = (eyes.feedT || 0) + 4000)); } /* (for the checks: seconds of made-up picture counts) */
    if (m.handPort) m.handPort.onmessage = (ev) => { const h = ev.data; if (h.hand) { handSeen = performance.now(); if (handSeen - handTold > 250) { handTold = handSeen; self.postMessage({ handSeen: true }); } /* (0.8.7: the page paces the hand finder by it) */ pinch = !!h.pinch; handPtsIn = h.hand; handNow = true; handFresh = true; } else { pinch = false; handNow = false; } };
  } catch (er) { self.postMessage({ error: (er && er.message) || String(er) }); }
};
let wantGo = false, pendingSite = null, mono = false, northFrom = '';
// ---------- (0.10.0) the Earth globe (src/globe.js) ----------
// Opened from the places at your feet ("Earth"), the controller's right bumper, the voice ("Earth"), or Earth on the
// start page. It turns to show the place you were in. A pick on it opens the terrain there: the bundled place when the
// spot is inside one, otherwise the nine elevation tiles round the spot, on the table, with every map layer as usual.
let globe = null; const globes = {}; const globeCredited = {}; let globeWant = false, aimedGlobe = null;
function openGlobe(body = 'earth') { const g = globes[body]; if (!g || fadeAct) return; globeWant = false; const moon = body === 'moon', nm = moon ? 'Moon' : 'Earth';
  blink(() => g.load().then(() => { globe = g; const fr = !moon && frame && site ? frameLatLon(0, 0) : null; globe.faceTo(moon ? 0 : fr ? fr.lat : 30, moon ? 0 : fr ? fr.lon : -100, true); /* (the Moon: the middle of the side that faces us) */ globe.opened(); setMode('globe'); makePanels();
    hint(nm, ctl.with === 'pad' ? 'The sticks spin it, the triggers zoom, X changes the map.' + (moon ? ' Aim the ring at a landing site to read its name.' : ' Press A on a spot to open its terrain.') : 'Pinch and move to spin it; Globe map at your feet changes the map.' + (moon ? ' Aim the ring at a landing site to read its name.' : ' Pinch on a spot to open its terrain.'));
    if (!globeCredited[body]) { globeCredited[body] = true; hintLater = ['Map data', globe.credit()]; } }).catch((e) => { hint('The globe did not load', e.message); }), nm); }
function globeLayer() { globe.nextLayer().then((r) => { if (!r) return; makePanels(); hint('Globe map: ' + r.label, r.err ? 'It did not load: ' + r.err : r.note || ''); }); }
function globeOpen(h) { if (globe.stats().body === 'moon') { feel('move'); hint(h.name || 'The Moon', (h.note ? h.note + ' ' : '') + 'The Moon has no terrain to stand on yet: its colour and relief are on the globe.'); return; } /* (a pick on the Moon says what is there; it opens no terrain) */
  globe.picked(h); const name = h.site ? SITES[h.site].name.split(',')[0] : h.name || 'This spot';
  if (h.site) { blink(() => loadSite(h.site).catch((e) => { self.postMessage({ error: e.message }); hint(name, e.message); }), name); return; }
  spotJob(h.lat, h.lon); blink(() => loadSite('spot').then(() => hint(h.name ? 'Near ' + h.name : 'The spot you picked', 'The terrain round it, about ' + Math.round((spotAt ? spotAt.size : 0) / 1000) + ' km across. Look at a spot and pinch to stand there.')).catch((e) => { setMode('globe'); makePanels(); hint('That spot did not load', e.message); }), name); }
// Before Start, everything that can show is drawn once, out of sight of the person (the start page covers the screen):
// the places at your feet, the words ahead, the marker and the blink. Their graphics-chip programs are made now, not
// the first time each shows (on the phone, 7 Dec 2026, one picture came 399 ms late).
async function warm() {
  const was = [menu.visible, marker.visible, fade.visible, fade.material.opacity, hintMesh ? hintMesh.visible : false];
  const dummy = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, -2, 0.1, -1, -2, 0, -0.9, -2]), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3)), scanMat); scanG.add(dummy); const scanWas = scanG.visible; scanG.visible = true;
  const bandWas = standing.band.visible; standing.band.visible = true; menu.visible = true; marker.visible = true; handJoints.visible = handBones.visible = true; fade.visible = true; fade.material.opacity = 0.01; if (hintMesh) hintMesh.visible = true; makeListen(); if (listenMesh) { listenMesh.position.set(cam.position.x, cam.position.y - 0.3, cam.position.z - 1.3); listenMesh.visible = true; } /* (0.8.1: the listening sign too) */
  const qn = [qRings.count, qLines.geometry.drawRange.count]; qRings.count = qDots.count = 1; qLines.geometry.setDrawRange(0, 2); qMark.visible = true; /* (the earthquake marks too, drawn once now, not the first time some come in) */
  if (!qRings.instanceColor) { qRings.setColorAt(0, qc.set(0x6cc4e6)); qDots.setColorAt(0, qc); }
  const pg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, -2, 0.1, -1, -2, 0, -0.9, -2]), 3)).setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2)).setAttribute('fromY', new THREE.BufferAttribute(new Float32Array(3), 1)).setIndex([0, 1, 2]); /* (with an index, as a patch has: without one its program differed) */
  const pt = texLike(new Uint8Array(16), 2), pms = [0, 1, 2, 3].map(() => { const pm = new THREE.Mesh(pg, matGet(pt)); pm.material.userData.from.value = terrainTex; pm.frustumCulled = false; world.add(pm); return pm; }); /* (0.11.5: a picture of its own and the place's to fade from, as when a patch is placed: with one picture for both, the program made here was not the one a patch needs) */
  const fg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, -2, 0.1, -1, -2, 0, -0.9, -2]), 3)).setIndex([0, 1, 2]), fm = new THREE.Mesh(fg, flashMatGet()); fm.frustumCulled = false; fm.renderOrder = 13; world.add(fm); /* (the edge flash of a new patch) */ /* (0.10.10: the detail patches' materials, made now, not as a patch is placed) */
  warnWarm(true); planeWarm((o) => compileAsDrawn(o, world)); sxWarm((o) => compileAsDrawn(o, world)); /* (0.11.23: the Sextant's sky too, made when the Tools ring opens) */ /* (0.11.14: jet flight's warning card drawn once now; the plane's programs are made when the Tools ring opens: src/view/jet-plane.js) */
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, cam); } catch (e) {}
  if (lens.on) lensRender(); else plainRender();
  { const lw = looks.now; looks.apply(lw === 'plain' ? 'clear' : 'plain'); if (lens.on) lensRender(); else plainRender(); looks.apply(lw); } /* (0.7.1: both ways of smoothing edges drawn once, so a change of look does not pause) */
  for (const pm of pms) { pm.material.userData.warm = true; world.remove(pm); matFree(pm.material); } pg.dispose(); pt.dispose(); world.remove(fm); fg.dispose(); /* (0.11.5: after both looks, so a patch's programs are ready for either) */
  if (lens.on) lensRender(); else plainRender();
  qRings.count = qDots.count = qn[0]; qLines.geometry.setDrawRange(0, qn[1]); qMark.visible = false;
  for (const p of panels) { p.userData.draw(true); } if (lens.on) lensRender(); for (const p of panels) { p.userData.draw(false); p.userData.lit = false; }
  warnWarm(false); [menu.visible, marker.visible, fade.visible, fade.material.opacity] = was; standing.band.visible = bandWas; scanG.remove(dummy); dummy.geometry.dispose(); scanG.visible = scanWas; handJoints.visible = handBones.visible = false; if (hintMesh) hintMesh.visible = was[4]; if (listenMesh) listenMesh.visible = false;
}
