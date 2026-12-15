// (0.10.1) Sources: where the data in view comes from, how accurate it is, and where to correct it
// Brian, 8 Dec: "include a disclaimer that says where the data came from and how accurate it is, and add an edit link".
// Opened from the Tools ring (LB, then Sources); B or Sources again closes it, and it fades after 40 s. Links cannot be
// opened in the viewer, so it names each correction route and points to Settings, Data sources, on the phone, where
// the links are (src/sources.js holds the list for both).
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { sourcesInUse, fixOf } from '../sources.js';
import { C as KC, cardMesh } from '../hud-kit.js'; /* (0.11.0: the one look for every card and readout) */
import { wxShown } from './hud.js';
import { fwd } from './panels.js';
import { scanMeshes } from './scan.js';
import { scanCompared } from './compare-card.js';
import { rockLensStats } from './rock-lens.js';
import { deepCounts } from './deep-time.js';
import { sxCounts } from './sextant.js'; /* (0.11.10) */
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
import { scopeStats } from './microscope.js'; /* (0.11.25: the microscope's own source line while it is open) */
let srcMesh = null, srcShown = 0;
function srcToggle() {
  if (V.srcUntil > performance.now()) { V.srcUntil = 0; V.pulse('back'); return; }
  const cs = V.city ? V.city.stats() : null;
  const list = sourcesInUse({ ...V.layerOn, city: !!(cs && cs.on) }, { city: cs && cs.source, scope: scopeStats().on, standing: V.mode === 'stand', under: !!(V.un && V.un.on), deep: deepCounts().on, detail: V.patches.length > 0, weather: !!V.wxQuiet || wxShown > 0, notes: V.noteLL.length > 0, scans: scanMeshes.size > 0 || V.mode === 'model', compare: V.mode === 'model' && scanCompared(), rock: rockLensStats().on, sextant: sxCounts().on, globe: V.mode === 'globe' && V.globe && V.globe.layerNow() ? V.globe.layerNow().id : '', body: V.globe ? V.globe.stats().body : 'earth' });
  if (srcMesh) { V.scene.remove(srcMesh); srcMesh.material.map.dispose(); srcMesh.material.dispose(); srcMesh.geometry.dispose(); }
  // (0.11.0) the kit's card: each source a row with its name, what it shows here and how sure, and the way to fix it
  const rows = list.slice(0, 8), W = 1024, M = 20, rowH = 112, H = M * 2 + 150 + rows.length * rowH + 96;
  srcMesh = cardMesh(THREE, 1.0, W, H, (k) => { k.panel(M, M, W - 2 * M, H - 2 * M, {}); const x = M + k.sp(5), inner = W - 2 * M - k.sp(10), g = k.g;
    k.header(x, M + k.sp(3.5), inner, { kicker: 'Sources \u00b7 ' + rows.length + ' in view', title: 'Where this comes from' });
    rows.forEach((s, i) => { const y = M + 150 + i * rowH, f = fixOf(s, null); if (i) k.rule(x, y - k.sp(1.25), inner, 0.08);
      g.fillStyle = KC.accent; g.beginPath(); g.arc(x + k.sp(0.75), y + k.sp(2.5), k.sp(0.75), 0, Math.PI * 2); g.fill();
      k.text('label', s.name, x + k.sp(3), y + k.sp(2.5), KC.white, { max: inner - k.sp(3) });
      k.text('caption', s.short, x + k.sp(3), y + k.sp(6.5), KC.t2, { max: inner - k.sp(3) });
      k.text('caption', (f.url ? 'Fix: ' : '') + f.label.split(' (')[0].split(';')[0], x + k.sp(3), y + k.sp(10), KC.accentHi, { max: inner - k.sp(3) }); });
    k.rule(x, H - M - 82, inner); k.source('Licences and links: Settings, Data sources', x, H - M - 42, inner / 2); k.prompts([['B', 'Close']], x + inner, H - M - 42, 'right', k.sp(4)); }, 1024);
  srcMesh.material.opacity = 0; srcMesh.renderOrder = 23; srcMesh.userData.a = 0;
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z), pitch = Math.max(-30, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 6)) * V.D, o = V.cam ? V.cam.position : new THREE.Vector3();
  srcMesh.position.set(o.x - Math.sin(yaw) * Math.cos(pitch) * 1.3, o.y + Math.sin(pitch) * 1.3, o.z - Math.cos(yaw) * Math.cos(pitch) * 1.3); srcMesh.lookAt(o); V.scene.add(srcMesh);
  V.srcUntil = performance.now() + 40000; srcShown++; V.hintUntil = 0; V.note('showing the sources'); }
function srcStep(now, dt) { if (!srcMesh) return; const u = srcMesh.userData, want = now < V.srcUntil && !V.menuOn && !V.fadeAct;
  u.a = want ? Math.min(1, u.a + dt / 0.22) : Math.max(0, u.a - dt / 0.3); srcMesh.material.opacity = u.a * u.a * (3 - 2 * u.a); srcMesh.visible = u.a > 0; }

export { srcToggle, srcStep, srcShown };
