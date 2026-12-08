// (0.10.1) Sources: where the data in view comes from, how accurate it is, and where to correct it
// Brian, 8 Dec: "include a disclaimer that says where the data came from and how accurate it is, and add an edit link".
// Opened from the Tools ring (LB, then Sources); B or Sources again closes it, and it fades after 40 s. Links cannot be
// opened in the viewer, so it names each correction route and points to Settings, Data sources, on the phone, where
// the links are (src/sources.js holds the list for both).
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { sourcesInUse, fixOf } from '../sources.js';
import { wxShown } from './hud.js';
import { fwd } from './panels.js';
import { scanMeshes } from './scan.js';
import { scanCompared } from './compare-card.js';
import { rockLensStats } from './rock-lens.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
let srcMesh = null, srcShown = 0;
function srcToggle() {
  if (V.srcUntil > performance.now()) { V.srcUntil = 0; V.pulse('back'); return; }
  const cs = V.city ? V.city.stats() : null;
  const list = sourcesInUse({ ...V.layerOn, city: !!(cs && cs.on) }, { city: cs && cs.source, standing: V.mode === 'stand', under: !!(V.un && V.un.on), detail: V.patches.length > 0, weather: !!V.wxQuiet || wxShown > 0, notes: V.noteLL.length > 0, scans: scanMeshes.size > 0 || V.mode === 'model', compare: V.mode === 'model' && scanCompared(), rock: rockLensStats().on, globe: V.mode === 'globe' && V.globe && V.globe.layerNow() ? V.globe.layerNow().id : '' });
  if (srcMesh) { V.scene.remove(srcMesh); srcMesh.material.map.dispose(); srcMesh.material.dispose(); srcMesh.geometry.dispose(); }
  const rows = list.slice(0, 8), W = 1024, H = 150 + rows.length * 104 + 70, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), F = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, sans-serif';
  const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, 'rgba(64,54,44,0.96)'); fill.addColorStop(1, 'rgba(28,24,20,0.96)');
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 40); g.fillStyle = fill; g.fill(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(201,133,74,0.7)'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 38); g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = F(600, 46); g.fillText('Where this comes from', 48, 64);
  g.fillStyle = '#b8afa4'; g.font = F(500, 26); g.textAlign = 'right'; g.fillText('B: close', W - 48, 66); g.textAlign = 'left';
  rows.forEach((s, i) => { const y = 150 + i * 104, f = fixOf(s, null);
    g.fillStyle = '#ffffff'; g.font = F(600, 32); g.fillText(s.name, 48, y - 22, W - 96);
    g.fillStyle = '#d9d1c7'; g.font = F(500, 26); g.fillText(s.short, 48, y + 12, W - 96);
    g.fillStyle = '#c9854a'; g.font = F(500, 24); g.fillText((f.url ? 'Fix: ' : '') + f.label.split(' (')[0].split(';')[0], 48, y + 42, W - 96); });
  g.fillStyle = '#b8afa4'; g.font = F(500, 26); g.fillText('Sources, licences and correction links: Settings, Data sources.', 48, H - 50, W - 96);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  srcMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0, (1.0 * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0 })); srcMesh.renderOrder = 23; srcMesh.userData.a = 0;
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z), pitch = Math.max(-30, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 6)) * V.D, o = V.cam ? V.cam.position : new THREE.Vector3();
  srcMesh.position.set(o.x - Math.sin(yaw) * Math.cos(pitch) * 1.3, o.y + Math.sin(pitch) * 1.3, o.z - Math.cos(yaw) * Math.cos(pitch) * 1.3); srcMesh.lookAt(o); V.scene.add(srcMesh);
  V.srcUntil = performance.now() + 40000; srcShown++; V.hintUntil = 0; V.note('showing the sources'); }
function srcStep(now, dt) { if (!srcMesh) return; const u = srcMesh.userData, want = now < V.srcUntil && !V.menuOn && !V.fadeAct;
  u.a = want ? Math.min(1, u.a + dt / 0.22) : Math.max(0, u.a - dt / 0.3); srcMesh.material.opacity = u.a * u.a * (3 - 2 * u.a); srcMesh.visible = u.a > 0; }

export { srcToggle, srcStep, srcShown };
