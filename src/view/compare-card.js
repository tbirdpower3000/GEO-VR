// (0.10.6) scan and compare: what changed since the USGS lidar map (src/compare.js does the sums, in the scan's thread)
// Brian, 8 Dec 2026: "Scan and compare: your LiDAR scan of the ground sits on top of the USGS lidar map, and whatever
// changed (a rockfall, erosion, a new cut) is coloured in". When a scan begun standing on the terrain ends, the scan's
// thread lines it up on the USGS lidar heights round you and sends each piece's change colours and a summary. On the
// table they are shown at once with a card (the legend, the totals and how sure it is); Tools, Compare shows or hides
// them again, and the Colours panel at your feet steps through camera, what changed and against the map. B closes the card.
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { COLOURS as CMP_COL } from '../compare.js';
import { hint } from './hud.js';
import { makePanels, fwd } from './panels.js';
import { scanMeshes, scanCol, scanColours } from './scan.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
let cmpSum = null, cmpMesh = null, cmpUntil = 0, cmpShown = 0;
const cmpTell = () => self.postMessage({ cmpStats: { summary: cmpSum, shown: cmpShown } }); /* (for the report: counts only) */
const scanCompared = () => [...scanMeshes.values()].some((m) => m.userData.cols && m.userData.cols.change);
// a new scan forgets the last comparison; a saved scan brings its own (or none)
function cmpReset(sum) { cmpSum = sum || null; cmpUntil = 0; if (cmpSum) cmpTell(); }
// B closes the card first (true when it was open)
function cmpClose() { if (cmpUntil > performance.now()) { cmpUntil = 0; return true; } return false; }
const cmpHide = () => { cmpUntil = 0; };
const why = () => cmpSum && cmpSum.why ? cmpSum.why[0].toUpperCase() + cmpSum.why.slice(1) + '.' : '';
function compareIn(c) {
  cmpSum = c.summary || null; cmpTell();
  for (const p of c.pieces || []) { const m = scanMeshes.get(p.id); if (m && m.userData.cols && p.col.length === m.userData.n * 3) m.userData.cols.change = p.col; }
  if (V.mode !== 'model') return;
  if (scanCompared()) { scanColours('change'); makePanels(); compareCard(); } else if (why()) hint('Not compared with the USGS lidar', why());
}
function compareTool() {
  if (V.mode !== 'model') { self.postMessage({ feel: 'miss' }); hint('Scan and compare', 'Stand at your spot at full size (Y: Where I am), scan the ground (Tools, LiDAR scan), then Compare on the scan. US only: it needs the USGS lidar map.'); return; }
  if (!scanCompared()) { self.postMessage({ feel: 'miss' }); hint('Not compared with the USGS lidar', why() || 'This scan did not begin standing on the map, so there is nothing to compare it with.'); return; }
  if (scanCol === 'change' && cmpUntil > performance.now()) { scanColours('cam'); makePanels(); V.pulse('back'); hint('The camera\'s colours', 'Tools, Compare again: what changed.'); return; }
  V.pulse('panel'); scanColours('change'); makePanels(); compareCard();
}
// the card: the colours' meaning, the totals and how sure it is, 1.3 m ahead like the Sources card
function compareCard() {
  const s = cmpSum, scene = V.scene; if (!s || !s.ok || !scene) return;
  if (cmpMesh) { scene.remove(cmpMesh); cmpMesh.material.map.dispose(); cmpMesh.material.dispose(); cmpMesh.geometry.dispose(); }
  const W = 1024, H = 900, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), F = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, sans-serif', cm = (m) => Math.round(m * 100) + ' cm', u = s.cells;
  const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, 'rgba(64,54,44,0.96)'); fill.addColorStop(1, 'rgba(28,24,20,0.96)');
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 40); g.fillStyle = fill; g.fill(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(201,133,74,0.7)'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 38); g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = F(600, 44); g.fillText('What changed since the USGS lidar', 48, 64, W - 220);
  g.fillStyle = '#b8afa4'; g.font = F(500, 26); g.textAlign = 'right'; g.fillText('B: close', W - 48, 66); g.textAlign = 'left';
  g.fillStyle = '#d9d1c7'; g.font = F(500, 28); g.fillText(s.flight && s.flight.year ? 'The lidar was flown in ' + s.flight.year + (s.flight.ql ? ' (' + s.flight.ql + ')' : '') + '; changes since then.' : 'When the lidar was flown is not known here.', 48, 118, W - 96);
  const rows = [[[CMP_COL.gainLo, CMP_COL.gainHi], 'Higher: new material (rockfall, fill, a pile)', u.up.area + ' m2, about ' + u.up.vol + ' m3' + (u.up.most ? ', up to ' + cm(u.up.most) : '')],
    [[CMP_COL.lossLo, CMP_COL.lossHi], 'Lower: worn, slid or dug away', u.down.area + ' m2, about ' + u.down.vol + ' m3' + (u.down.most ? ', down to ' + cm(u.down.most) : '')],
    [[CMP_COL.same], 'No change we can measure', 'within ' + cm(s.lod) + ' up or down'],
    [[CMP_COL.plant], 'Plants: left out', 'the lidar map is the bare ground under them'],
    [[CMP_COL.off], 'Off the lidar map', s.offMapPct + '% of the scan']];
  rows.forEach(([sw, a, b], i) => { const y = 200 + i * 92;
    const gr = g.createLinearGradient(48, 0, 128, 0); gr.addColorStop(0, sw[0]); gr.addColorStop(1, sw[sw.length - 1]); g.fillStyle = gr; g.beginPath(); g.roundRect(48, y - 30, 80, 60, 12); g.fill();
    g.fillStyle = '#ffffff'; g.font = F(600, 30); g.fillText(a, 156, y - 14, W - 204); g.fillStyle = '#d9d1c7'; g.font = F(500, 26); g.fillText(b, 156, y + 20, W - 204); });
  const y0 = 200 + rows.length * 92 + 10;
  g.fillStyle = '#c9854a'; g.font = F(600, 28); g.fillText('How sure: changes under ' + cm(s.lod) + ' are not shown', 48, y0, W - 96);
  g.fillStyle = '#d9d1c7'; g.font = F(500, 24);
  g.fillText('Phone LiDAR about ' + cm(s.phoneM) + ' within 5 m. USGS lidar about ' + cm(s.mapM) + ' on open ground,', 48, y0 + 40, W - 96);
  g.fillText('worse under trees and on steep rock.', 48, y0 + 72, W - 96);
  g.fillText('Lined up to ' + cm(s.spread) + (s.fit.flat ? ' (flat ground: only raised or lowered).' : s.fit.decided ? ' after sliding ' + s.fit.slid + ' m and turning ' + Math.abs(s.fit.turned) + ' degrees.' : ' (not moved sideways: the ground did not decide it).'), 48, y0 + 108, W - 96);
  g.fillStyle = '#b8afa4'; g.fillText('A comparison of two measurements, not a survey. Where from: Tools, Sources.', 48, H - 46, W - 96);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  cmpMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, (0.9 * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0 })); cmpMesh.renderOrder = 23; cmpMesh.userData.a = 0;
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z) + 32 * V.D, o = V.cam ? V.cam.position : new THREE.Vector3(); /* (a little to the left of where you look, so the scan stays in view) */
  cmpMesh.position.set(o.x - Math.sin(yaw) * 1.3, o.y - 0.05, o.z - Math.cos(yaw) * 1.3); cmpMesh.lookAt(o); scene.add(cmpMesh);
  cmpUntil = performance.now() + 40000; cmpShown++; cmpTell(); V.hintUntil = 0; V.note('showing what changed');
}
function cmpStep(now, dt) { if (!cmpMesh) return; const u = cmpMesh.userData, want = now < cmpUntil && V.mode === 'model' && !V.menuOn && !V.fadeAct;
  u.a = want ? Math.min(1, u.a + dt / 0.22) : Math.max(0, u.a - dt / 0.3); cmpMesh.material.opacity = u.a * u.a * (3 - 2 * u.a); cmpMesh.visible = u.a > 0; }

export { compareIn, compareTool, compareCard, cmpStep, cmpReset, cmpClose, cmpHide, scanCompared };
