// (0.11.4, app 6) The native view: a trial of the headset view drawn by the iPhone app's own Swift code (Metal) instead
// of this page, so the two can be compared on the same phone (Brian, 8 Dec 2026: "can we make it in swift and run it").
// In the app with native part 6 or later, the start page gets a "Try the native view" button under Start. It opens the
// place picked on the start page (or the first of the list, for Where I am and the globe) as the same table the page
// shows, in a viewer of the app's own (app/ios/App/App/NativeView.swift). When it is closed (B on the table, Menu, or a
// double tap) its figures show here, with a button that copies them: pictures a second, late pictures, the worst gap,
// chip and processor time per picture, heat and battery. Never a position: only the place's name from the list.
// On the web site, and in an older app, this file does nothing.
import { inApp, appNative } from './barometer.js';
const NEED = 6, VERSION_AT = () => (document.getElementById('ver2') || {}).textContent || '';
const cap = typeof window !== 'undefined' ? window.Capacitor : null;
const $ = (id) => document.getElementById(id);

export function nativeText(r, place) {
  const pct = (n, of) => (of ? (100 * n / of).toFixed(1) : '0') + '%';
  const mins = Math.floor(r.seconds / 60), secs = Math.round(r.seconds % 60);
  const heat = Object.entries(r.heat || {}).map(([k, v]) => k + ' ' + v + ' s').join(', ') || 'not read';
  const bat = r.battery0 >= 0 && r.battery1 >= 0 ? Math.round(r.battery0 * 100) + '% to ' + Math.round(r.battery1 * 100) + '%' : 'not read';
  /* (0.11.8, Brian 8 Dec: "check end state battery": iOS hands apps the battery in 5% steps and can lag the icon, so the
     page asks again once the view has closed, and says whether the phone was on charge) */
  const after = r.after && r.after.battery >= 0 ? '; iOS said ' + Math.round(r.after.battery * 100) + '% just after closing' + (r.after.charging && r.after.charging !== 'unknown' ? ' (' + r.after.charging + ')' : '') + ' (iOS gives apps 5% steps, and it can lag the battery icon)' : '';
  return [
    'GEO-VR native view (iPhone app ' + appNative + ')' + (VERSION_AT() ? ', page ' + VERSION_AT() : '') + ': ' + (mins ? mins + ' min ' : '') + secs + ' s, started at ' + place,
    'Pictures a second: ' + r.fps.toFixed(1) + ' (aimed at ' + r.target + (r.target > 60 && r.fps < 70 ? ' with X, but iOS held it at 60 (apps before 8 lack the 120 setting), so the late count below counts nearly every picture; press X for 60' : '') + '; lowest second ' + Math.round(r.lowestSecond || 0) + '); ' + (r.shown != null /* (0.11.6, app 7: timed by when each picture reached the screen) */
      ? 'late on screen (over 1.5 pictures\' time): ' + r.shownLate + ' of ' + r.shown + ' (' + pct(r.shownLate, r.shown) + '); never shown ' + r.dropped + '; worst gap ' + Math.round(r.shownWorstMs) + ' ms (timed at the start of drawing: ' + r.drawLate + ' late, worst ' + Math.round(r.drawWorstMs) + ' ms)'
      : 'late (over 1.5 pictures\' time, timed at the start of drawing, which wobbles): ' + r.late + ' of ' + r.frames + ' (' + pct(r.late, r.frames) + '); worst gap ' + Math.round(r.worstMs) + ' ms'),
    'Time per picture: graphics chip ' + r.gpuMs.toFixed(2) + ' ms, processor ' + r.cpuMs.toFixed(2) + ' ms; screen ' + r.pixels + ' pixels (' + (r.sharp < 1 ? 'two-thirds' : 'full') + ' sharpness); terrain ' + r.triangles.toLocaleString('en-US') + ' triangles',
    'Heat: ' + heat + (r.heatChanges ? ' (changed ' + r.heatChanges + (r.heatChanges === 1 ? ' time)' : ' times)') : '') + '; battery ' + bat + after + (r.lowPower ? '; Low Power Mode was on' : ''),
    (r.modeSecs ? 'Head modes (D-pad up): ARKit + gyro, guessed ahead ' + r.modeSecs[0] + ' s (' + Math.round(r.leadMs || 0) + ' ms ahead on average), ARKit alone ' + r.modeSecs[1] + ' s, motion sensors alone ' + r.modeSecs[2] + ' s' : null),
    (r.arSecs != null ? 'Head: ARKit ' + r.arSecs + ' s (' + (r.arSecs ? (r.arFrames / r.arSecs).toFixed(1) : '0') + ' poses a second, normal ' + pct(r.arNormal, r.arNormal + r.arOther) + ', moved ' + r.arMoved.toFixed(1) + ' m in all), motion sensors alone ' + r.motionSecs + ' s; switched ' + r.headSwitches + (r.headSwitches === 1 ? ' time' : ' times') : 'Head: the motion sensors alone (app 6 has no ARKit here)'), /* (0.11.6, app 7) */
    app9Line(r),
    (r.app >= 8 ? 'Jet flight (LB): ' + (r.flightReady ? (r.flights ? r.flights + (r.flights === 1 ? ' flight, ' : ' flights, ') + r.flySecs + ' s (' + r.thirdSecs + ' s behind the plane), top ' + Math.round(r.topSpeed) + ' m/s, ' + (Math.round(r.flownKm * 10) / 10) + ' km, ' + r.stalls + (r.stalls === 1 ? ' stall' : ' stalls') + (Object.keys(r.warnings || {}).length ? ', warnings ' + Object.entries(r.warnings).map(([k, v]) => k + ' ' + v).join(', ') : '') : 'not flown') : 'not ready (the page sent no flight sums)') + '; plane: ' + (r.model ? r.model + ', ' + r.modelTris + ' triangles' : 'none') + '; see-through (D-pad down): ' + (r.seeSecs ? r.seeSecs + ' s' : 'not used') : null),
    'Moves: stood at full size ' + r.stands + ' times, changed place ' + r.placeSteps + ' times, faced forward again ' + r.recentres + ' times; controller ' + (r.controller || 'none seen') + (r.motion ? '' : '; NO MOTION SENSORS'),
    'Loading: ' + ((r.loads || []).join(', ') || 'nothing loaded') + ((r.errors || []).length ? '; failed: ' + r.errors.join('; ') : ''),
  ].filter((l) => l != null).join('\n');
}

// (0.11.10, app 8) what the page hands the native view besides the places: jet flight's own sums (src/flight.js, as
// text, which the app runs as it is, so both views fly alike), the plane's numbers (its aircraft spec, when there is
// one) and the plane's triangles (read from its .glb by src/glb-mesh.js, when the page has it). Anything missing is
// left out, and the native view goes on without it.
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export async function nativeExtras(base = '') {
  const out = {};
  try { const t = await (await fetch(base + 'src/flight.js')).text(); if (/function flight\(/.test(t)) out.flightJs = t; } catch (e) {}
  let spec = null;
  try { const r = await fetch(base + 'assets/models/f104.json'); if (r.ok) spec = await r.json(); } catch (e) {}
  if (spec) {
    try { const std = await import('./aircraft-std.js'); if (std.flightPerf) out.perf = std.flightPerf(spec); } catch (e) {}
    try {
      const { glbMesh } = await import('./glb-mesh.js'), buf = await (await fetch(base + 'assets/models/' + (spec.model || 'f104.glb'))).arrayBuffer(), m = glbMesh(buf);
      out.modelName = spec.name || 'plane';
      out.modelPos = b64(new Uint8Array(m.pos.buffer, m.pos.byteOffset, m.pos.byteLength));
      if (m.nrm) out.modelNrm = b64(new Uint8Array(m.nrm.buffer, m.nrm.byteOffset, m.nrm.byteLength));
      out.modelCol = b64(m.col);
      const idx = m.idx instanceof Uint32Array ? m.idx : Uint32Array.from(m.idx);
      out.modelIdx = b64(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength));
    } catch (e) {}
  }
  return out;
}

// (0.11.21, app 9, Brian 8 Dec: "add as many features in the backend for the next app version so we can add a bunch of
// stuff in later") The ways in, so a later feature (the Sextant's stars, the Moon, a drone, a cockpit, reaction timing)
// comes as a change to the page, with no new app:
//   nativeCan()            what this app can do: { api, features: [...] } (api 0 before app 9)
//   addNativeScene(fn)     fn() gives scene ops (or a promise of them) for each time the native view opens
//   addNativeHook(text)    a small script the app runs every picture: it calls nativeHook({ step(dt, s, emit), message(d) })
//   nativeScene(ops)       changes while the view is open
//   onNativeMessage(fn)    what a hook sends back with { op: 'post', data }
//   nativeArray(typed)     a typed array as the base64 text the ops take (pos, nrm, uv: Float32Array; idx: Uint32Array;
//                          col: Uint8Array of RGBA)
//   nativeCamera(opts, fn) ARKit's camera picture to the page while ARKit runs (for the web See-through)
// The ops and the hook's s are listed in app/README.md under "Native view: the ways in (app 9)".
const scenes = [], hooks = [], msgFns = [];
let can = null, geoMod = null;
export async function nativeCan() {
  if (can) return can;
  if (!cap || !inApp || appNative < NEED) return (can = { api: 0, features: [] });
  try { const r = await cap.nativePromise('NativeView', 'available', {}); can = { api: r.api || 0, features: r.features || [], metal: !!r.metal }; }
  catch (e) { can = { api: 0, features: [] }; }
  return can;
}
export function addNativeScene(fn) { if (typeof fn === 'function') scenes.push(fn); }
export function addNativeHook(text) { if (typeof text === 'string' && text.trim()) hooks.push(text); }
export function onNativeMessage(fn) { if (typeof fn === 'function') msgFns.push(fn); }
export async function nativeScene(ops) {
  if (!cap || (await nativeCan()).api < 9) return { open: false };
  return cap.nativePromise('NativeView', 'scene', { ops });
}
export const nativeArray = (a) => b64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
export async function nativeCamera(opts, fn) {
  if (!cap || !inApp || appNative < 9) return null;
  const h = fn ? await cap.addListener('ARTracking', 'camera', fn) : null;
  await cap.nativePromise('ARTracking', 'camera', { on: true, ...(opts || {}) });
  return { stop: async () => { try { await cap.nativePromise('ARTracking', 'camera', { on: false }); } catch (e) {} try { if (h && h.remove) h.remove(); } catch (e) {} } };
}
// (one hook of the page's own, so every app 9 run shows the hooks run on the phone: it counts their seconds, and nothing
// else; its count is in the result as "hook seconds")
addNativeHook('let t = 0; nativeHook({ step(dt, s, emit) { t += dt; if (t >= 1) { t -= 1; emit({ op: "count", key: "hook seconds" }); } } });');
async function app9Extras() {
  if ((await nativeCan()).api < 9) return {};
  const scene = [];
  if (!geoMod) { try { geoMod = await import('./native-geo.js'); addNativeHook(geoMod.GEO_HOOK); } catch (e) {} } /* (0.11.22: quakes, peak names and the distance rings; loaded only in app 9, so the web page loads nothing more) */
  for (const fn of scenes) { try { const ops = await fn(); if (Array.isArray(ops)) scene.push(...ops); } catch (e) {} }
  /* (Brian 8 Dec: "can we fix the lenses in Swift") the start page's own lens switch and size, as the page uses them */
  const on = $('lensOn'), size = $('lensSize');
  return { scene, hooks: hooks.slice(), lens: on ? !!on.checked : true, lensSize: size && +size.value > 0 ? +size.value : 100 };
}
function geoLine(r) { /* (0.11.22) what was sent of the quakes and peak names, with where they come from (C8); never where */
  const g = r.geo, st = g && g.start, hc = r.hookCounts || {};
  if (!g || !g.places) return '\nQuakes and peak names: none sent (the view closed first, or nothing came)';
  return '\nQuakes and peak names: ' + g.places + (g.places === 1 ? ' place' : ' places') + ' sent; at the start place ' + (st ? (st.quakesOn ? st.quakes + (st.quakes === 1 ? ' quake' : ' quakes') + (st.quakeErr ? ' (USGS did not answer: ' + st.quakeErr + ')' : '') : 'quakes switched off (Map layers)') + ', ' + st.peaks + ' peak names (' + st.peakFrom + ')' : 'nothing') +
    '; drawn in ' + (hc['places with quakes drawn'] || 0) + ' places, names and rings shown on ' + (hc['stands with names and rings'] || 0) + ' stands\n' + (geoMod ? geoMod.GEO_SOURCES : '');
}
function app9Line(r) {
  if (!(r.api >= 9)) return null;
  const lens = r.lens ? 'Lens: fitted to the 2015 Cardboard (as the page), each eye ' + r.lensEye + ' pixels' + (r.lensFov && r.lensFov.length ? ', seeing ' + Math.round(r.lensFov[0]) + ' degrees across and ' + Math.round(r.lensFov[1]) + ' up and down' : '') : 'Lens: not fitted (switched off on the start page)';
  const counts = Object.entries(r.hookCounts || {}).map(([k, v]) => k + ' ' + v).join(', ');
  return 'App 9 ways in: ' + r.hooks + (r.hooks === 1 ? ' hook' : ' hooks') + (counts ? ' (' + counts + ')' : '') + (r.hookErrors || r.hookLastError ? '; hook errors ' + (r.hookErrors || 0) + (r.hookLastError ? ' (last: ' + r.hookLastError + ')' : '') : '') +
    '; ' + r.ops + ' scene changes (' + r.pageOps + ' sent while open), ' + r.objects + ' things in the scene' + (r.ground ? ', ground: ' + r.ground : '') +
    '; rumbles ' + r.rumbles + ', taps ' + r.taps + ', spoken ' + r.says + ', messages ' + r.messages + '; barometer height change ' + (Math.round((r.altM || 0) * 10) / 10) + ' m\n' + lens +
    geoLine(r) + '\nPhotos on the ground: ' + (r.groundPics || 0) + ' of ' + ((r.photosSent || 0) + (r.photosFailed || 0)) + ' places' + (r.photosFailed ? ' (' + r.photosFailed + ' could not be fetched)' : '') + ' (USGS National Map aerial photos, public domain, about 10 m a pixel)';
}

// (0.11.21, app 9, Brian 8 Dec: "can we add in all the features from the web app to version 9. I want the tiles", and
// "Both, start page first") In app 9 the start page gets a "Draw with" pair of tiles: Web page or Swift view. With Swift
// view chosen, Start (and the place tiles, Where I am and See-through) opens the picked place in the Swift view instead
// of the page's own viewer; the page then sends each place's aerial photo to lay over its ground (src/native-photos.js).
const DRAW_KEY = 'geoDraw';
const drawSwift = () => { try { return localStorage.getItem(DRAW_KEY) === 'swift'; } catch (e) { return false; } };
let busy = false, ui = null;

async function hereFix() { /* (Where I am: the page's own fix if it has one, else one asked for now; never kept) */
  const f = window.geoVR && window.geoVR.fix ? window.geoVR.fix() : null; if (f && isFinite(f.lat)) return f;
  return new Promise((ok) => { if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), () => ok(null), { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }); });
}

async function openNative({ key, seeThrough = false } = {}) {
  if (busy) return; busy = true;
  const { pre, out } = ui;
  let sites = {}; try { sites = await (await fetch('demo/sites/sites.json')).json(); } catch (e) {}
  const places = Object.keys(sites).map((k) => ({ key: k, name: sites[k].name, tiles: sites[k].tiles, sizeM: sites[k].sizeM }));
  if (key === 'here') { /* (Where I am: three height tiles across round the spot, as a place of its own, first in the list) */
    const f = await hereFix(); if (f) { const { tilesAround } = await import('./native-photos.js'); const a = tilesAround(f.lat, f.lon); places.unshift({ key: 'here', name: 'Where I am', tiles: a.tiles, sizeM: a.sizeM }); }
    else { out.hidden = false; pre.textContent = 'Where I am needs a position, and the phone gave none, so the Swift view opens the first place instead.'; } }
  if (!places.length) { out.hidden = false; pre.textContent = 'The list of places could not load, so the native view has nothing to show.'; busy = false; return; }
  const start = Math.max(0, places.findIndex((p) => p.key === key));
  document.body.dataset.native = '1'; /* (src/pad-nav.js leaves the controller alone while the native view has it) */
  const photos = { sent: 0, failed: 0, tiles: 0 }, geo = { places: 0, quakes: 0, peaks: 0, start: null };
  try {
    const more = appNative >= 8 ? { ...(await nativeExtras()), ...(await app9Extras()) } : {};
    const shut = cap.nativePromise('NativeView', 'open', { names: places.map((p) => p.name), tiles: places.map((p) => p.tiles), sizes: places.map((p) => p.sizeM), start, seeThrough, ...more });
    if ((await nativeCan()).api >= 9) (async () => { /* (0.11.22: quakes and peak names for each place, the start place first) */
      const order = [start, ...places.map((_, i) => i).filter((i) => i !== start)];
      for (const i of order) { if (!busy) break; const g = geoMod ? await geoMod.geoFor(places[i], i, i === start).catch(() => null) : null; if (!g) continue;
        if (i === start) geo.start = g; geo.places++; geo.quakes += g.quakes; geo.peaks += g.peaks;
        try { const r = await nativeScene(g.ops); if (r && r.open === false) break; } catch (e) { break; } }
    })();
    if ((await nativeCan()).api >= 9) (async () => { /* (the photos, the start place first, while the view is open) */
      const { placePhoto } = await import('./native-photos.js');
      const order = [start, ...places.map((_, i) => i).filter((i) => i !== start)];
      for (const i of order) { if (!busy) break; const ph = await placePhoto(places[i].tiles).catch(() => null);
        if (!ph) { photos.failed++; continue; } photos.tiles += ph.tiles;
        try { const r = await nativeScene([{ op: 'placePic', index: i, tex: ph.b64 }]); if (r && r.open === false) break; photos.sent++; } catch (e) { break; } }
    })();
    const r = await shut;
    try { r.after = await cap.nativePromise('DeviceState', 'read', {}); } catch (e) {} /* (a fresh battery reading once closed) */
    r.photosSent = photos.sent; r.photosFailed = photos.failed; r.geo = geo;
    pre.textContent = nativeText(r, places[start].name);
  } catch (e) { pre.textContent = 'The native view did not open: ' + ((e && e.message) || e); }
  finally { busy = false; delete document.body.dataset.native; out.hidden = false; }
}

function drawRow(go) { /* (the two tiles, app 9 and on; the start page's own tile look) */
  const row = document.createElement('div'); row.className = 'tiles cw'; row.id = 'drawWith'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Draw with');
  row.style.cssText = 'margin-top:10px';
  const tile = (v, name, sub, h) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'vt'; b.dataset.draw = v; b.style.setProperty('--h', h);
    b.innerHTML = '<span class="cwt"><span class="name"></span><span class="state"></span></span><span class="tick" aria-hidden="true"></span>';
    b.querySelector('.name').textContent = name; b.querySelector('.state').textContent = sub; return b; };
  const web = tile('web', 'Web page', 'Draw with', 225), sw = tile('swift', 'Swift view', 'Draw with', 28);
  const show = () => { const s = drawSwift(); web.setAttribute('aria-pressed', String(!s)); sw.setAttribute('aria-pressed', String(s)); };
  web.onclick = () => { try { localStorage.setItem(DRAW_KEY, 'web'); } catch (e) {} show(); };
  sw.onclick = () => { try { localStorage.setItem(DRAW_KEY, 'swift'); } catch (e) {} show(); };
  row.append(web, sw); show(); go.before(row);
  /* Start, with Swift view chosen: the Swift view opens instead of the page's viewer (before the page's own Start runs) */
  /* (on the document, in its capture phase: it runs before any listener on Start itself, whichever order a browser gives those) */
  document.addEventListener('click', (e) => { if (!drawSwift() || !e.target || !e.target.closest || e.target.closest('#go') !== go) return; e.preventDefault(); e.stopImmediatePropagation();
    const sel = $('site'); let pass = null; try { pass = localStorage.getItem('geoPass'); } catch (er) {}
    openNative({ key: sel ? sel.value : '', seeThrough: pass === 'walk' || pass === 'room' }); }, true);
}

function setup() {
  const go = $('go'); if (!go || $('nativeGo')) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'nativeGo'; b.className = 'secondary';
  b.style.cssText = 'width:100%;margin-top:10px'; b.textContent = 'Try the native view (Swift, trial)';
  const out = document.createElement('div'); out.id = 'nativeOut'; out.hidden = true; out.style.cssText = 'margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);font-size:13px;line-height:1.45';
  const pre = document.createElement('pre'); pre.style.cssText = 'white-space:pre-wrap;margin:0 0 8px;font:12px/1.45 ui-monospace,Menlo,monospace';
  const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'btn2'; copy.textContent = 'Copy native result';
  copy.onclick = () => { navigator.clipboard.writeText(pre.textContent).then(() => { copy.textContent = 'Copied'; setTimeout(() => (copy.textContent = 'Copy native result'), 1500); }, () => {}); };
  out.append(pre, copy); go.after(b, out);
  ui = { pre, out };
  b.onclick = async () => { b.disabled = true; const sel = $('site'); await openNative({ key: sel ? sel.value : '' }); b.disabled = false; };
  if (appNative >= 9) nativeCan().then((c) => { if (c.api >= 9) { drawRow(go); b.hidden = true; } }); /* (app 9: the tiles take the trial button's place) */
}

if (inApp && appNative >= 9 && cap && cap.addListener) {
  try { cap.addListener('NativeView', 'message', (d) => { for (const fn of msgFns) { try { fn(d); } catch (e) {} } }); } catch (e) {}
}
if (inApp && appNative >= NEED && cap) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', setup); else setup(); }
