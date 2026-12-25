// (0.9.8) the Tools ring: LB opens it (src/padmap.js TOOLS, the page keeps its state)
// Brian, 8 Dec: "maybe add a menu for the different functions so we can avoid conflicts". A ring of tools 1.2 m in front,
// a little below where you look; the one aimed at is sandstone, its line under the middle. Redrawn when the aim moves.
// (0.11.19, Brian 8 Dec: too crowded; "category pages") two levels, the same wheel: first the groups (each with a small
// count of its tools), then a group's tools. The middle names the page and where you are in it.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { fwd } from './panels.js';
import { C as KC, cardMesh } from '../hud-kit.js'; /* (0.11.0: the one look for every card and readout) */
import { pickGlyph } from '../padmap.js'; import { xr } from '../xr.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
let toolsMesh = null;
function toolsDraw() { const kept = xr.session && toolsMesh ? [toolsMesh.position.clone(), toolsMesh.quaternion.clone()] : null; /* (0.11.33: on a headset the wheel stays where it opened, so it does not move under what you point with) */
  if (toolsMesh) { V.scene.remove(toolsMesh); toolsMesh.material.map.dispose(); toolsMesh.material.dispose(); toolsMesh.geometry.dispose(); toolsMesh = null; }
  if (!V.toolsNow.open || !V.scene) return;
  // (0.11.0) a console radial menu, drawn with the kit: a glass disc, each tool a glass button round it, the one aimed at
  // in the focus (sandstone, brackets, a little bigger), an arc toward it, and the prompts in the middle
  const S = 720, it = V.toolsNow.items, n = Math.max(1, it.length), R = S / 2;
  toolsMesh = cardMesh(THREE, 0.66, S, S, (k) => { const g = k.g;
    g.save(); g.shadowColor = 'rgba(8,6,4,0.55)'; g.shadowBlur = 24; g.beginPath(); g.arc(R, R, R - 30, 0, Math.PI * 2); const f = g.createRadialGradient(R, R * 0.7, 0, R, R, R); f.addColorStop(0, 'rgba(58,49,40,0.93)'); f.addColorStop(1, 'rgba(22,19,15,0.93)'); g.fillStyle = f; g.fill(); g.restore();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.arc(R, R, R - 31, 0, Math.PI * 2); g.stroke();
    const an0 = -Math.PI / 2 + (V.toolsNow.sel * 2 * Math.PI) / n; g.save(); g.strokeStyle = KC.accent; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.arc(R, R, R - 44, an0 - Math.PI / n * 0.8, an0 + Math.PI / n * 0.8); g.stroke(); g.restore(); /* (the arc toward the one aimed at) */
    it.forEach(([name, , cnt], q) => { const an = -Math.PI / 2 + (q * 2 * Math.PI) / n, on = q === V.toolsNow.sel, orb = n > 6 ? 232 : 220, r0 = Math.min(90, Math.floor(orb * Math.sin(Math.PI / n)) - 8), rr = on ? r0 + (n > 6 ? 8 : 14) : r0, x = R + Math.cos(an) * orb, y = R + Math.sin(an) * orb; /* (seven or eight tools still fit round the ring without touching) */
      k.panel(x - rr, y - rr * 0.62, rr * 2, rr * 1.24, { state: on ? 'focus' : 'rest', tone: on ? 'base' : 'clear', r: rr * 0.5 });
      const w = name.split(' '), two = w.length > 1 && k.width('label', name) > rr * 1.7;
      if (two) { k.text('label', w.slice(0, -1).join(' '), x, y - 17, on ? KC.white : KC.t1, { align: 'center', max: rr * 1.8 }); k.text('label', w[w.length - 1], x, y + 17, on ? KC.white : KC.t1, { align: 'center', max: rr * 1.8 }); }
      else k.text('label', name, x, y, on ? KC.white : KC.t1, { align: 'center', max: rr * 1.8 });
      if (cnt) { const bx = x + rr * 0.82, by = y - rr * 0.5, br = 19; g.save(); g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fillStyle = on ? KC.accent : 'rgba(22,19,15,0.92)'; g.fill(); g.lineWidth = 2; g.strokeStyle = on ? KC.accentHi : 'rgba(255,255,255,0.35)'; g.stroke(); g.restore();
        k.text('caption', String(cnt), bx, by, on ? KC.ink0 || '#14110e' : KC.t1, { align: 'center' }); } }); /* (a group: how many tools it holds) */
    const cur = it[V.toolsNow.sel] || ['', ''];
    k.text('kicker', V.toolsNow.title || 'Tools', R, R - 78, KC.accentHi, { align: 'center', max: 220 }); k.text('caption', V.toolsNow.count || '', R, R - 48, KC.t2, { align: 'center', max: 210 });
    k.text('caption', cur[1] || '', R, R - 16, KC.t1, { align: 'center', max: 220 });
    k.prompts([[pickGlyph(), V.toolsNow.use || 'Use']], R, R + 26, 'center', 40); k.prompts([['B', V.toolsNow.back || 'Close']], R, R + 72, 'center', 40); }, 1090);
  toolsMesh.renderOrder = 24;
  if (kept) { toolsMesh.position.copy(kept[0]); toolsMesh.quaternion.copy(kept[1]); V.scene.add(toolsMesh); return; }
  fwd.set(0, 0, -1).applyQuaternion(V.head); const yaw = Math.atan2(-fwd.x, -fwd.z), pitch = Math.max(-35, Math.min(10, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 8)) * V.D, o = V.cam ? V.cam.position : new THREE.Vector3();
  toolsMesh.position.set(o.x - Math.sin(yaw) * Math.cos(pitch) * 1.2, o.y + Math.sin(pitch) * 1.2, o.z - Math.cos(yaw) * Math.cos(pitch) * 1.2); toolsMesh.lookAt(o); V.scene.add(toolsMesh); }

export { toolsDraw, toolsMesh };
