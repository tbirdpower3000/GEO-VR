// (0.10.12) What rock: aim the ring at a spot and a card under it says what rock is there: its name, how old it is and
// what kind of rock it is, from Macrostrat's geological map (the spot sent rounded to about 100 m, as for the rock name
// on arrival). Brian, 8 Dec 2026, after a look at Rockd and the other field apps: "1 and 2" (1: look at a spot to see
// what rock it is). Tools ring (LB), What rock: on; again: off. Voice: "what rock" (on), "rocks off".
// - The ring has to rest about 0.4 s on a new spot (about 100 m from the last one asked) before the map is asked; one
//   question at a time, answers kept for the run, so sweeping the view does not flood Macrostrat.
// - The card sits under the ring and follows the head smoothly (it never covers the ring). It keeps the last answer
//   while the next one is on its way, so it never blinks empty.
// - Rule C8: the card names its source (Macrostrat, CC BY 4.0, and the map the unit is from, with its scale), how far
//   off the map's edges can be, and where to correct it (Tools, Sources; Settings, Data sources on the phone).
// - Works with the Geology map layer on or off: the card is its own reading.
// (A part of the view's thread, src/draw-worker.js, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { fwd } from './panels.js';
import { padMesh } from './hud.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */

const API = 'https://macrostrat.org/api/v2/';
const st = { on: false, shown: 0, asked: 0, fromMemory: 0, named: 0, none: 0, failed: 0, err: '', last: null };
const cache = new Map(), srcCache = new Map(); /* (in memory only, for this run: never saved, never in the report) */
let mesh = null, holdKey = '', holdT = 0, shownKey = '', busy = false, ans = null, asking = false;
const cur = { yaw: 0, pitch: 0, set: false };

// ---------- reading Macrostrat's answer (no view needed: the checks call these in node) ----------
const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
const fmtMa = (v) => (v < 10 ? String(Math.round(v * 10) / 10) : Math.round(v).toLocaleString('en-US'));
// the kind of rock from its words. Metamorphic first ("metasandstone" is not a sandstone), loose ground last.
const FAMILY = [
  ['metamorphic rock', /\bmeta|schist|gneiss|quartzite|marble|slate|phyllite|amphibolite|migmatite|hornfels|serpentin|mylonite|greenstone|granulite|eclogite|skarn/],
  ['igneous rock (cooled from volcanic lava or ash)', /basalt|andesite|rhyolite|dacite|tuff|volcanic|lava|ignimbrite|pumice|obsidian|trachyte|latite|pyroclastic|scoria|tephra/],
  ['igneous rock (cooled slowly underground)', /granit|granodiorite|diorite|gabbro|syenite|monzonite|tonalite|peridotite|pegmatite|diabase|dolerite|plutonic|intrusive|porphyr|aplite|norite|anorthosite/],
  ['sedimentary rock', /sandstone|shale|limestone|dolo(mite|stone)|mudstone|siltstone|conglomerate|claystone|chert|evaporite|gypsum|halite|coal|carbonate|mudrock|breccia|arkose|greywacke|graywacke|marl|chalk|sedimentary|argillite|turbidite/],
  ['loose sediment (not yet rock)', /alluvi|gravel|\bsand\b|\bclay\b|\bsilt\b|\btill\b|glacial|loess|colluvi|landslide|terrace|dune|unconsolidated|surficial|deposit|fan\b|moraine|outwash|lake|playa/],
];
function family(words) { const w = String(words || '').toLowerCase(); for (const [name, re] of FAMILY) if (re.test(w)) return name; return ''; }
// "Major:{sandstone,shale},Minor:{limestone}" or a plain list: the main kinds and the lesser ones
function liths(lith) {
  const s = String(lith || ''), maj = /Major:\{([^}]*)\}/i.exec(s), min = /Minor:\{([^}]*)\}/i.exec(s), list = (t) => t.split(',').map((x) => x.trim()).filter(Boolean);
  if (maj || min) return { major: maj ? list(maj[1]) : [], minor: min ? list(min[1]) : [] };
  return { major: list(s.replace(/[{}]/g, '')).slice(0, 3), minor: [] };
}
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 12)).replace(/[,;:.\s]+$/, '') + '...'; };
// a map's scale as a number (24000), or 0 when it is not given as one
function scaleOf(s) { if (s == null) return 0; if (typeof s === 'number') return s; const m = /1\s*:\s*([\d,]+)/.exec(String(s)) || /^([\d,]+)$/.exec(String(s).trim()); return m ? +m[1].replace(/,/g, '') : 0; }
// how far off an edge can be: a line on a printed map is about half a millimetre wide, so at 1:24,000 about 12 m on the
// ground, at 1:500,000 about 250 m; a rule of thumb, not a measured figure
function edgeOff(scale) {
  if (!scale) return "Edges can be 10s to 100s of m off, by the map's scale";
  const m = scale * 0.0005, r = m < 50 ? Math.round(m / 5) * 5 || 5 : m < 500 ? Math.round(m / 10) * 10 : Math.round(m / 100) * 100;
  return 'Edges can be about ' + r.toLocaleString('en-US') + ' m off or more (map 1:' + scale.toLocaleString('en-US') + ')';
}
// the unit to show when the map answers with several (one per map scale): the finest map's
function bestUnit(data) {
  if (!Array.isArray(data) || !data.length) return null; const rank = { large: 0, medium: 1, small: 2, tiny: 3 };
  return data.slice().sort((a, b) => (rank[a.scale] ?? (scaleOf(a.scale) ? 0 : 4)) - (rank[b.scale] ?? (scaleOf(b.scale) ? 0 : 4)))[0];
}
// Macrostrat's unit (and the map it is from, if known) as the card's lines
export function rockInfo(u, src) {
  if (!u) return null;
  const name = clip(u.name || u.strat_name || 'Unnamed rock unit', 46), top = u.t_int_name, bot = u.b_int_name;
  const when = bot && top && bot !== top ? bot + ' to ' + top : bot || top || u.best_int_name || '';
  const b = num(u.b_age), t = num(u.t_age);
  const ago = (ma) => (ma >= 1 ? fmtMa(ma) + ' million' : fmtMa(ma * 1000) + ' thousand'); /* (how old, in millions of years, or thousands when young) */
  const yrs = b == null ? '' : t == null || Math.abs(b - t) < 0.002 * b ? 'about ' + ago(b) + ' years old' : t < 0.001 ? 'up to ' + ago(b) + ' years old' : (b >= 1) === (t >= 1) ? fmtMa(b >= 1 ? b : b * 1000) + ' to ' + ago(t) + ' years old' : ago(b) + ' to ' + ago(t) + ' years old';
  const l = liths(u.lith), main = l.major.slice(0, 2).join(' and '), some = l.minor.slice(0, 2).join(', ');
  const fam = family(u.lith) || family([u.name, u.strat_name].join(' ')); /* (the map's rock words first; the unit's name only when they say nothing) */
  const type = main ? cap(main) + (some ? ', with some ' + some : '') : fam ? '' : 'Kind of rock not given';
  const scale = scaleOf(src && src.scale) || scaleOf(u.map_scale);
  const from = src && src.name ? clip(src.name, 70) + (src.ref_year ? ' (' + src.ref_year + ')' : '') : '';
  return { name, age: [when, yrs].filter(Boolean).join(', ') || 'Age not given', type, family: fam, colour: /^#[0-9a-f]{3,8}$/i.test(u.color || '') ? u.color : '',
    about: clip(u.descrip || u.comments || '', 150), from, edge: edgeOff(scale) };
}

// ---------- asking the map ----------
async function getJSON(url, ms) { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('the rock map answered ' + r.status); return await r.json(); }
  catch (e) { throw e && e.name === 'AbortError' ? new Error('the rock map did not answer in ' + ms / 1000 + ' s') : e; } finally { clearTimeout(tm); } }
async function ask(key, ll) {
  busy = true; asking = true; st.asked++; draw();
  try { const j = await getJSON(API + 'geologic_units/map?lat=' + ll.lat.toFixed(3) + '&lng=' + ll.lon.toFixed(3), 10000);
    const u = bestUnit(j && j.success && j.success.data); let src = null;
    if (u && u.source_id != null) { src = srcCache.get(u.source_id); /* (which map it is from: one question a map, and the card does not wait for it long) */
      if (src === undefined) { try { const s = await getJSON(API + 'defs/sources?source_id=' + encodeURIComponent(u.source_id), 5000); src = (s && s.success && s.success.data && s.success.data[0]) || null; } catch (e) { src = null; } srcCache.set(u.source_id, src); } }
    const a = u ? { info: rockInfo(u, src) } : { none: true }; cache.set(key, a); asking = false; show(key, a, true); }
  catch (e) { asking = false; st.failed++; st.err = (e && e.message) || 'the rock map failed'; show(key, { err: st.err }); }
  finally { busy = false; asking = false; } }
function show(key, a, fresh) { shownKey = key; ans = a; if (a.info) { if (fresh) st.named++; st.last = { name: a.info.name, age: a.info.age, type: a.info.type, family: a.info.family, from: a.info.from, edge: a.info.edge }; } else if (a.none && fresh) st.none++; draw(); }

// on (true), off (false), or the other way ('toggle'). arg 'off' from "rocks off".
export function rockLens(arg) {
  const on = arg === 'off' ? false : arg === 'on' || arg === true ? true : !st.on;
  if (on === st.on) { if (on) { holdKey = ''; shownKey = ''; } return; } /* ("what rock" again: ask again where the ring is now) */
  st.on = on; V.pulse(on ? 'panel' : 'back');
  if (on) { st.shown++; holdKey = shownKey = ''; ans = null; cur.set = false; V.hintUntil = 0; V.note('showing what rock'); draw(); }
  else V.note('rock card off');
}
// each picture: what the ring is on, the question when it rests, and the card's place and fade
export function rockLensStep(now, dt) {
  const ok = st.on && (V.mode === 'table' || V.mode === 'stand') && V.frame && !V.menuOn && !V.fadeAct;
  const covered = !!(padMesh && padMesh.visible && padMesh.userData.a > 0.05); /* (the controller card sits where this one does: it gives way while that is up) */
  if (ok && V.aimed) { const ll = V.frameLatLon(V.aimed.x, V.aimed.z), key = ll.lat.toFixed(3) + ',' + ll.lon.toFixed(3);
    if (key !== holdKey) { holdKey = key; holdT = now; }
    else if (key !== shownKey && !busy && now - holdT > 400) { const c = cache.get(key); if (c) { st.fromMemory++; show(key, c); } else ask(key, ll); } }
  if (!mesh) return; if (mesh.parent !== V.scene && V.scene) V.scene.add(mesh); /* (a new place builds a new scene) */ const u = mesh.userData, want = ok && !covered;
  u.a = want ? Math.min(1, u.a + dt / 0.18) : Math.max(0, u.a - dt / 0.3); mesh.material.opacity = u.a * u.a * (3 - 2 * u.a); mesh.visible = u.a > 0; if (!mesh.visible) { cur.set = false; return; }
  // under the ring, 1.3 m off, following the head smoothly (12 degrees below where you look)
  fwd.set(0, 0, -1).applyQuaternion(V.head); const ty = Math.atan2(-fwd.x, -fwd.z), tp = Math.max(-70, Math.min(20, Math.asin(Math.max(-1, Math.min(1, fwd.y))) / V.D - 12)) * V.D;
  if (!cur.set) { cur.yaw = ty; cur.pitch = tp; cur.set = true; }
  const k = 1 - Math.exp(-dt * 8); let dy = ty - cur.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); cur.yaw += dy * k; cur.pitch += (tp - cur.pitch) * k;
  const o = V.cam ? V.cam.position : new THREE.Vector3(), R = 1.3;
  mesh.position.set(o.x - Math.sin(cur.yaw) * Math.cos(cur.pitch) * R, o.y + Math.sin(cur.pitch) * R, o.z - Math.cos(cur.yaw) * Math.cos(cur.pitch) * R); mesh.lookAt(o);
}
export const rockLensStats = () => ({ on: st.on, shown: st.shown, asked: st.asked, fromMemory: st.fromMemory, named: st.named, none: st.none, failed: st.failed, err: st.err, last: st.last, card: !!(mesh && mesh.visible && mesh.userData.a > 0.5) });

// ---------- the card (the same glass and sandstone as the Sources and Compare cards) ----------
function wrap(g, text, maxW, lines) { const out = []; let line = '';
  for (const w of String(text).split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { out.push(line); line = w; if (out.length === lines) break; } else line = t; }
  if (out.length < lines && line) out.push(line); return out; }
function draw() {
  if (!V.scene || !st.on) return; const a = ans, info = a && a.info, W = 1024, F = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, sans-serif';
  const H = info ? (info.about ? 500 : 420) : 280, c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, 'rgba(64,54,44,0.95)'); fill.addColorStop(1, 'rgba(28,24,20,0.95)');
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 40); g.fillStyle = fill; g.fill(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(201,133,74,0.7)'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 38); g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = '#c9854a'; g.font = F(700, 26); g.fillText('WHAT ROCK' + (asking ? '  ·  asking the map...' : ''), 44, 48);
  g.fillStyle = '#b8afa4'; g.font = F(500, 26); g.textAlign = 'right'; g.fillText('LB, What rock: off', W - 44, 48); g.textAlign = 'left';
  if (info) {
    let x = 44; if (info.colour) { g.fillStyle = info.colour; g.beginPath(); g.roundRect(44, 82, 60, 60, 12); g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke(); x = 124; } /* (the unit's colour on the geology map) */
    g.fillStyle = '#ffffff'; g.font = F(600, 54); g.fillText(info.name, x, 114, W - x - 44);
    g.fillStyle = '#f0ebe4'; g.font = F(500, 36); g.fillText(info.age, 44, 184, W - 88);
    g.fillText([info.type, info.family ? (info.type ? info.family : cap(info.family)) : ''].filter(Boolean).join(' · '), 44, 234, W - 88);
    if (info.about) { let y = 290; g.fillStyle = '#d9d1c7'; g.font = F(500, 28); for (const l of wrap(g, info.about, W - 88, 2)) { g.fillText(l, 44, y, W - 88); y += 36; } }
    g.fillStyle = '#c9854a'; g.font = F(500, 26); g.fillText('Macrostrat geologic map (CC BY 4.0)' + (info.from ? ': ' + info.from : ''), 44, H - 82, W - 88);
    g.fillStyle = '#b8afa4'; g.fillText(info.edge + '. To correct it: Tools, Sources.', 44, H - 42, W - 88);
  } else {
    const [t, l] = !a ? ['Aim the ring at the ground', 'Hold it still a moment and the rock there is named.'] : a.none ? ['No rock mapped here', 'Macrostrat has no map unit at this spot (often water, or off its maps).'] : ['The rock map did not answer', a.err];
    g.fillStyle = '#ffffff'; g.font = F(600, 48); g.fillText(t, 44, 118, W - 88); g.fillStyle = '#d9d1c7'; g.font = F(500, 32); g.fillText(l, 44, 176, W - 88);
    g.fillStyle = '#b8afa4'; g.font = F(500, 26); g.fillText('Macrostrat geologic map (CC BY 4.0). The spot is sent rounded to about 100 m.', 44, H - 42, W - 88);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const w = 0.84;
  const prev = mesh; mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0 })); mesh.renderOrder = 22;
  mesh.userData.a = prev ? prev.userData.a : 0; if (prev) { mesh.position.copy(prev.position); mesh.quaternion.copy(prev.quaternion); mesh.material.opacity = prev.material.opacity; mesh.visible = prev.visible; } else mesh.visible = false; /* (new words in the same place: no fade out and back in) */
  V.scene.add(mesh); if (prev) { V.scene.remove(prev); prev.material.map.dispose(); prev.material.dispose(); prev.geometry.dispose(); }
}
