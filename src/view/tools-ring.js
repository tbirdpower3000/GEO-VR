// (0.9.8) the Tools ring: LB opens it (src/padmap.js TOOLS, the page keeps its state)
// Brian, 8 Dec: "maybe add a menu for the different functions so we can avoid conflicts". A ring of tools 1.2 m in front,
// a little below where you look; the one aimed at is sandstone, its line under the middle. Redrawn when the aim moves.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { fwd } from './panels.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
let toolsMesh = null;
function toolsDraw() {
  if (toolsMesh) { V.scene.remove(toolsMesh); toolsMesh.material.map.dispose(); toolsMesh.material.dispose(); toolsMesh.geometry.dispose(); toolsMesh = null; }
  if (!V.toolsNow.open || !V.scene) return;
  const S = 640, c = new OffscreenCanvas(S, S), g = c.getContext('2d'), F = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, sans-serif', R = S / 2, it = V.toolsNow.items, n = Math.max(1, it.length);
  g.beginPath(); g.arc(R, R, R - 6, 0, Math.PI * 2); g.fillStyle = 'rgba(28,24,20,0.92)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.28)'; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  it.forEach(([name], k) => { const an = -Math.PI / 2 + (k * 2 * Math.PI) / n, orb = n > 6 ? 214 : 196, x = R + Math.cos(an) * orb, y = R + Math.sin(an) * orb, on = k === V.toolsNow.sel;
    const cr = Math.min(92, Math.floor(orb * Math.sin(Math.PI / n)) - 4), tw = cr * 1.85; /* (0.10.5: seven or eight tools still fit round the ring without touching) */
    g.beginPath(); g.arc(x, y, cr, 0, Math.PI * 2); g.fillStyle = on ? '#c9854a' : 'rgba(64,54,44,0.95)'; g.fill(); g.fillStyle = on ? '#14110e' : '#f0ebe4'; g.font = F(700, n > 7 ? 26 : n > 6 ? 28 : 30);
    const w = name.split(' '); if (w.length > 1 && g.measureText(name).width > tw - 10) { g.fillText(w.slice(0, -1).join(' '), x, y - 17, tw); g.fillText(w[w.length - 1], x, y + 17, tw); } else g.fillText(name, x, y, tw); });
  const cur = it[V.toolsNow.sel] || ['', '']; g.fillStyle = '#ffffff'; g.font = F(600, 30); g.fillText('Tools', R, R - 22); g.fillStyle = '#d9d1c7'; g.font = F(500, 24); g.fillText(cur[1] || 'A: use', R, R + 16, 200); g.fillText('B: close', R, R + 48);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  toolsMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false })); toolsMesh.renderOrder = 24;
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z), pitch = Math.max(-35, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 8)) * V.D, o = V.cam ? V.cam.position : new THREE.Vector3();
  toolsMesh.position.set(o.x - Math.sin(yaw) * Math.cos(pitch) * 1.2, o.y + Math.sin(pitch) * 1.2, o.z - Math.cos(yaw) * Math.cos(pitch) * 1.2); toolsMesh.lookAt(o); V.scene.add(toolsMesh); }

export { toolsDraw };
