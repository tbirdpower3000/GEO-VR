// (0.7.0) the LiDAR scan, in the iPhone app on a phone with LiDAR
// Scan with LiDAR (at your feet) shows what ARKit's LiDAR mesh has of the room or the rocks round you, at full size where
// it is, dark where nothing is yet, coloured from the camera where the camera saw it, and growing as you look round.
// A pinch ends it, and the scan is put on the table as a model to lean in to. The page reads the pieces from ARKit.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint, srcLine } from './hud.js';
import { fmt } from '../hud-kit.js';
import { makePanels } from './panels.js';
import { fitPlane, strikeDip, dipWords } from '../dip.js';
import { GRID as CMP_GRID } from '../compare.js';
import { compareIn, cmpReset, cmpHide, scanCompared } from './compare-card.js'; /* (0.10.6: scan and compare) */
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const scanG = new THREE.Group(), scanMeshes = new Map(); let scanEnding = false, scanPts = 0, scanTris = 0;
function scanClear() { for (const m of scanMeshes.values()) { scanG.remove(m); m.geometry.dispose(); } scanMeshes.clear(); scanPts = scanTris = 0; bumpClear(); }
function scanPiece(p) {
  const old = scanMeshes.get(p.id); if (old) { scanG.remove(old); scanPts -= old.userData.n; scanTris -= old.userData.t; old.geometry.dispose(); }
  const n = p.pos.length / 3; if (!n || !p.idx.length) { scanMeshes.delete(p.id); return; }
  // (turned to the view's frame and coloured already, in src/scan-worker.js)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  const cols = { cam: p.col, map: p.col2 || null, change: p.col3 || null };
  g.setAttribute('color', new THREE.BufferAttribute(colsOf(cols), 3)); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, V.scanMat); mesh.frustumCulled = false; mesh.userData = { n, t: p.idx.length / 3, cols }; scanPts += n; scanTris += mesh.userData.t; scanG.add(mesh); scanMeshes.set(p.id, mesh);
}
// pieces from the scan's own thread: a scan in progress, or (model) a saved scan to show on the table
let scanNorth = 0;
function onScan(m) {
  if (m.groundPts) { V.groundSnap(m.groundPts); return; }
  if (m.groundDone) { V.groundDone(m.groundDone); return; }
  if (m.north !== undefined) scanNorth = m.north;
  if (m.features) { bumpMarks(m.features); if (!m.model) return; }
  if (m.compare && !m.model) { compareIn(m.compare); return; } /* (a saved scan's own comparison comes with it, below) */
  if (m.model) { if (!V.ready) { V.pendingModel = m; return; } scanCol = 'cam'; scanClear(); cmpReset(m.compare); for (const p of m.scanPieces) scanPiece(p); if (m.features) bumpMarks(m.features); scanToTable(); hint(m.model, 'A saved scan. Lean in to look; at your feet, back to the terrain' + (scanCompared() ? '. Tools, Compare: what changed since the USGS lidar.' : scanMapped() ? ', or its colours against the map.' : '.')); return; }
  if (V.mode !== 'scan') return;
  for (const id of m.removed || []) { const o = scanMeshes.get(id); if (o) { scanG.remove(o); scanPts -= o.userData.n; scanTris -= o.userData.t; o.geometry.dispose(); scanMeshes.delete(id); } }
  for (const p of m.scanPieces) scanPiece(p); if (m.done) scanToTable();
}
function scanStart() {
  if (!V.arkit || !V.arkit.lidar || V.mode === 'scan') return; mapRefSend(); scanCol = 'cam'; V.fadeAct = null; /* (a move still waiting in a blink must not take you out of the scan) */ scanClear(); V.scanErr = ''; scanEnding = false; scanG.scale.setScalar(1); scanG.position.set(0, 0, 0);
  V.setMode('scan'); V.menuOn = false; cmpReset(null); self.postMessage({ scan: 'start' }); V.note('starting a scan');
  hint('Scanning with the LiDAR', 'Look over it from a few sides, from about a metre. ' + (V.ctl.with === 'pad' ? 'Press A or the left bumper to finish.' : 'Pinch to finish.'));
}
function scanEnd() { if (V.mode !== 'scan' || scanEnding) return; scanEnding = true; self.postMessage({ scan: 'stop' }); hint('Finishing the scan', 'Reading the last pieces...'); }
const box3 = new THREE.Box3(), bc = new THREE.Vector3(), bs = new THREE.Vector3();
function scanToTable() {
  scanEnding = false; dipClear(); scanG.position.set(0, 0, 0); scanG.scale.setScalar(1); scanG.updateMatrixWorld(true); box3.setFromObject(scanG);
  if (!scanMeshes.size || box3.isEmpty()) { V.setMode('table'); makePanels(); hint('Nothing scanned', V.scanErr || 'The LiDAR gave no mesh. Try closer, with more light.'); return; }
  box3.getCenter(bc); box3.getSize(bs); const k = 0.9 / Math.max(bs.x, bs.z, bs.y * 0.8, 0.05);
  scanG.scale.setScalar(k); scanG.position.set(-k * bc.x, -0.64 - k * box3.min.y, -1.15 - k * bc.z);
  V.setMode('model'); makePanels(); V.note('the scan on the table');
  hint('Your scan, on the table', Math.round(bs.x * 10) / 10 + ' x ' + Math.round(bs.z * 10) / 10 + ' m, ' + Math.round(bs.y * 10) / 10 + ' m high; ' + scanPts + ' points. Pinch on a face for its strike and dip.' + (scanMapped() ? ' At your feet: its colours against the map.' : ''), { kicker: 'LiDAR scan', stats: [[(Math.round(bs.x * 10) / 10) + '\u00d7' + (Math.round(bs.z * 10) / 10), 'm', 'Across'], [String(Math.round(bs.y * 10) / 10), 'm', 'High'], [scanPts.toLocaleString('en-US'), '', 'Points']], source: srcLine('scans') });
}

// ---------- (LiDAR step 5) the scan against the map (src/vsmap.js, in the scan's thread) ----------
// A scan begun standing on the terrain is measured against the map round you: the scan's thread is sent the map's
// heights (61 by 61, half a metre apart) and where you stood. On the table the scan can then be coloured by how far
// it stands above or below the map (warm above, cool below, grey on it), and the bumps that rise clearly above it
// are marked: a glacier-blue ball for a rock (a guess), a green one for a plant (a guess, from the camera's green).
let scanCol = 'cam', bumpG = null, bumpN = { rock: 0, plant: 0 }, scanFromMap = false;
function mapRefSend() {
  scanFromMap = V.mode === 'stand' && !!V.heights; if (!V.snapPort) return;
  if (!scanFromMap) { V.snapPort.postMessage({ mapRef: null }); return; }
  const G = 61, cell = 0.5, gx0 = V.spot.x - 15, gz0 = V.spot.z - 15, grid = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) grid[j * G + i] = V.hAt(gx0 + i * cell, gz0 + j * cell);
  V.snapPort.postMessage({ mapRef: { grid, G, cell, gx0, gz0, north: V.northYaw, ox: V.arPos.x, oy: V.arPos.y, oz: V.arPos.z, sx: V.spot.x, sz: V.spot.z, eyeY: V.hAt(V.spot.x, V.spot.z) + V.lift + V.lidarDy + V.EYE_H + V.cam.position.y, lidar: lidarAsk() } }, [grid.buffer]);
}
// (0.10.6, scan and compare) the USGS lidar heights of a 40 m square round you, a height every 0.5 m, asked for by the
// scan's thread as the scan begins (src/compare.js lines the scan up on them when it ends). The square is given in the
// place's own metres and, for the service, in Web Mercator metres; the spot's latitude and longitude go only to the USGS
// lidar index (when it was flown), never into the report or a file.
function lidarAsk() {
  const frame = V.frame, spot = V.spot; if (!frame || V.tilesOnly || (self.navigator && navigator.onLine === false)) return null;
  const span = CMP_GRID.G * CMP_GRID.cell, bx0 = spot.x - span / 2, bz0 = spot.z - span / 2, R = 6378137, n = 2 ** frame.z;
  const mxOf = (x) => ((frame.x0 + (x / frame.size + 0.5) * 3) / n) * 2 * Math.PI * R - Math.PI * R, myOf = (z) => Math.PI * R - ((frame.y0 + (z / frame.size + 0.5) * 3) / n) * 2 * Math.PI * R;
  const bbox = [mxOf(bx0), myOf(bz0 + span), mxOf(bx0 + span), myOf(bz0)].map((v) => v.toFixed(2)).join(','), ll = V.frameLatLon(spot.x, spot.z);
  return { url: V.LIDAR + '?bbox=' + bbox + '&bboxSR=3857&imageSR=3857&size=' + CMP_GRID.G + ',' + CMP_GRID.G + '&format=tiff&pixelType=F32&compression=LZ77&interpolation=RSP_BilinearInterpolation&noDataInterpretation=esriNoDataMatchAny&renderingRule=%7B%22rasterFunction%22%3A%22None%22%7D&f=image',
    span, bx0, bz0, base: V.base, lat: ll.lat, lon: ll.lon };
}
const scanMapped = () => [...scanMeshes.values()].some((m) => m.userData.cols && m.userData.cols.map);
const colsOf = (c) => (scanCol === 'change' && c.change ? c.change : scanCol === 'map' && c.map ? c.map : c.cam);
function scanColours(which) { scanCol = which; for (const m of scanMeshes.values()) { const c = m.userData.cols; if (!c) continue; m.geometry.setAttribute('color', new THREE.BufferAttribute(colsOf(c), 3)); } if (bumpG) bumpG.visible = which === 'map'; if (which !== 'change') cmpHide(); }
function bumpClear() { if (bumpG) { scanG.remove(bumpG); for (const c of bumpG.children) c.geometry.dispose(); bumpG = null; } bumpN = { rock: 0, plant: 0 }; }
const bumpMat = {};
function bumpMarks(list) {
  bumpClear(); bumpG = new THREE.Group(); bumpG.visible = scanCol === 'map';
  for (const f of list || []) { const plant = /plant/.test(f.kind); bumpN[plant ? 'plant' : 'rock']++;
    const mat = bumpMat[plant ? 'p' : 'r'] || (bumpMat[plant ? 'p' : 'r'] = new THREE.MeshBasicMaterial({ color: plant ? 0x4fd08a : 0xc9854a, fog: false }));
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), mat); b.position.set(f.at[0], f.at[1] + 0.08, f.at[2]); bumpG.add(b); }
  scanG.add(bumpG);
}
function mapColourHint() { hint(scanCol === 'map' ? 'Against the map' : 'The camera\'s colours', scanCol === 'map' ? bumpN.rock + ' rock? (sandstone balls) and ' + bumpN.plant + ' plant? (green) marked: guesses from shape and colour.' : 'As the camera saw it.',
  scanCol === 'map' ? { kicker: 'Scan against the map', legend: [{ color: 'rgb(217,72,15)', label: 'Above, 0.5 m+', shape: 'block' }, { color: 'rgb(150,150,150)', label: 'On it', shape: 'block' }, { color: 'rgb(28,126,214)', label: 'Below, 0.5 m+', shape: 'block' }], source: srcLine('scans'), ms: 9000 } : { kicker: 'LiDAR scan', source: srcLine('scans') }); }

// ---------- (LiDAR step 2) strike and dip: pinch on a face of the model (src/dip.js does the sums) ----------
// The ring's ray is met with the scan; the scan's points within 15 cm of that spot (true size, whatever the model's
// size on the table) are fitted with a plane, and its lean is read against true north. A disc shows the fitted face;
// the page keeps the figures with the saved scan.
const rc = new THREE.Raycaster(), DIP_R = 0.15; let dipDisc = null, dips = 0;
function dipClear() { if (dipDisc) { scanG.remove(dipDisc); dipDisc.geometry.dispose(); dipDisc.material.dispose(); dipDisc = null; } }
function measureDip() {
  scanG.updateMatrixWorld(true); rc.set(V.rayO, V.rayD); const hit = rc.intersectObjects([...scanMeshes.values()], false)[0]; if (!hit) return false;
  const p = scanG.worldToLocal(hit.point.clone()), pts = [];
  for (const m of scanMeshes.values()) { const a = m.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { const dx = a[i] - p.x, dy = a[i + 1] - p.y, dz = a[i + 2] - p.z; if (dx * dx + dy * dy + dz * dz < DIP_R * DIP_R) pts.push(a[i], a[i + 1], a[i + 2]); } }
  const f = fitPlane(pts); dipClear();
  if (!f) { hint('Too few points there', 'Pinch on a part of the scan with more surface, or scan it closer.'); return true; }
  const sd = strikeDip(f.normal, scanNorth), rough = f.flat > 0.05, words = dipWords(sd); dips++;
  dipDisc = new THREE.Mesh(new THREE.CircleGeometry(DIP_R, 40), new THREE.MeshBasicMaterial({ color: rough ? 0xf08466 : 0xc9854a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  dipDisc.position.set(f.at[0], f.at[1], f.at[2]); dipDisc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...f.normal)); dipDisc.renderOrder = 5; scanG.add(dipDisc);
  hint(words, (rough ? 'A rough patch: read it as a guess. ' : '') + f.points + ' points within 15 cm, ' + Math.round(f.rms * 1000) + ' mm off flat' + '.', { kicker: rough ? 'Strike and dip \u00b7 rough' : 'Strike and dip', stats: [[sd.strike != null ? fmt.deg(sd.strike) : 'level', '', 'Strike'], [fmt.deg(sd.dip || 0), '', 'Dip'], [String(Math.round(f.rms * 1000)), 'mm', 'Off flat']], source: srcLine('scans'), ms: 9000 });
  if (!rough) V.lastDip = sd;
  self.postMessage({ dip: { ...sd, words, rough, points: f.points, offFlatMm: Math.round(f.rms * 1000), at: f.at.map((v) => Math.round(v * 100) / 100), time: new Date().toISOString() } });
  V.note('strike and dip'); return true;
}

export { mapColourHint, scanCol, scanColours, scanMapped, scanMeshes, scanStart, scanPts, scanTris, scanG, scanEnd, measureDip, dips, scanFromMap, bumpN, onScan, box3, bc };
