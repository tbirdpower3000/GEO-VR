// field notes: a note dropped where the ring is (src/notes.js keeps them, on the phone only)
// Share or Y (or "note ..." said with the voice on) drops a note at the spot under the ring: the view sends the
// page the spot's latitude, longitude and height, and the page keeps it with the time and anything said or recorded.
// On a scan on the table, the note is for the scan. Each note of this place shows as a sandstone pin, so you find it again.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { hint } from './hud.js';
import { HEX } from '../hud-kit.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const pinMat = new THREE.MeshBasicMaterial({ color: V.ACCENT, fog: false }), pinStem = new THREE.MeshBasicMaterial({ color: V.CHALK, fog: false });
const pinHead = new THREE.SphereGeometry(0.14, 16, 12).translate(0, 1, 0), pinLine = new THREE.CylinderGeometry(0.025, 0.025, 1, 6).translate(0, 0.5, 0);
const pinFoot = new THREE.RingGeometry(0.12, 0.2, 32).rotateX(-Math.PI / 2).translate(0, 0.01, 0), pinFootMat = new THREE.MeshBasicMaterial({ color: HEX.accentHi, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false }); /* (0.11.0: a ring where it stands, like the quakes') */
function llToXZ(lat, lon) { if (!V.frame) return null; const n = 2 ** V.frame.z, mx = ((lon + 180) / 360) * n, my = ((1 - Math.log(Math.tan(lat * V.D) + 1 / Math.cos(lat * V.D)) / Math.PI) / 2) * n;
  const x = ((mx - V.frame.x0) / 3 - 0.5) * V.frame.size, z = ((my - V.frame.y0) / 3 - 0.5) * V.frame.size; return Math.abs(x) <= V.size / 2 && Math.abs(z) <= V.size / 2 ? { x, z } : null; }
function pinsMake() { if (!V.scene) return; if (V.notePins) { V.world.remove(V.notePins); } V.notePins = new THREE.Group(); V.notePins.renderOrder = 6;
  for (const n of V.noteLL) { const p = llToXZ(n.lat, n.lon); if (!p) continue; const h = V.hAt(p.x, p.z); if (Number.isNaN(h)) continue;
    const g = new THREE.Group(); g.add(new THREE.Mesh(pinLine, pinStem), new THREE.Mesh(pinHead, pinMat), new THREE.Mesh(pinFoot, pinFootMat)); g.position.set(p.x, h, p.z); V.notePins.add(g); }
  V.world.add(V.notePins); pinsScale(); }
function pinsScale() { if (!V.notePins) return; const s = V.mode === 'table' ? V.size * 0.03 : 6; for (const g of V.notePins.children) g.scale.set(s, s, s); V.notePins.visible = V.mode === 'table' || V.mode === 'stand'; }
function dropNote(text, by) {
  if (V.mode === 'model') { V.notesDropped++; self.postMessage({ fieldNote: { onScan: true, text: text || '', by, place: (V.site && V.site.name) || '' } }); hint('Note kept', 'With this scan. It is on the start page, under Field notes.'); return; }
  if (!V.aimed || !V.frame) { hint('No spot for a note', 'Put the ring on the ground, then press Share or Y.'); self.postMessage({ feel: 'miss' }); return; }
  const ll = V.frameLatLon(V.aimed.x, V.aimed.z), elev = Math.round(V.aimed.y + (V.base || 0)); V.notesDropped++;
  self.postMessage({ fieldNote: { lat: ll.lat, lon: ll.lon, elev, text: text || '', by, place: V.siteKey === 'here' ? 'Where I am' : ((V.site && V.site.name) || '').split(',')[0], standing: V.mode === 'stand' }, feel: 'panel' });
  V.noteLL.push({ lat: ll.lat, lon: ll.lon }); pinsMake();
  hint('Note dropped', text ? '"' + text + '"' : 'Hold Share or Y to record a voice memo with it. All notes are on the start page.'); V.note('a field note'); }

export { pinsMake, pinsScale, dropNote };
