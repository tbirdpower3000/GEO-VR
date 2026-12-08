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
  /* (0.11.7, Brian 8 Dec: "check end state battery": iOS hands apps the battery in 5% steps and can lag the icon, so the
     page asks again once the view has closed, and says whether the phone was on charge) */
  const after = r.after && r.after.battery >= 0 ? '; iOS said ' + Math.round(r.after.battery * 100) + '% just after closing' + (r.after.charging && r.after.charging !== 'unknown' ? ' (' + r.after.charging + ')' : '') + ' (iOS gives apps 5% steps, and it can lag the battery icon)' : '';
  return [
    'GEO-VR native view (iPhone app ' + appNative + ')' + (VERSION_AT() ? ', page ' + VERSION_AT() : '') + ': ' + (mins ? mins + ' min ' : '') + secs + ' s, started at ' + place,
    'Pictures a second: ' + r.fps.toFixed(1) + ' (aimed at ' + r.target + '; lowest second ' + Math.round(r.lowestSecond || 0) + '); ' + (r.shown != null /* (0.11.6, app 7: timed by when each picture reached the screen) */
      ? 'late on screen (over 1.5 pictures\' time): ' + r.shownLate + ' of ' + r.shown + ' (' + pct(r.shownLate, r.shown) + '); never shown ' + r.dropped + '; worst gap ' + Math.round(r.shownWorstMs) + ' ms (timed at the start of drawing: ' + r.drawLate + ' late, worst ' + Math.round(r.drawWorstMs) + ' ms)'
      : 'late (over 1.5 pictures\' time, timed at the start of drawing, which wobbles): ' + r.late + ' of ' + r.frames + ' (' + pct(r.late, r.frames) + '); worst gap ' + Math.round(r.worstMs) + ' ms'),
    'Time per picture: graphics chip ' + r.gpuMs.toFixed(2) + ' ms, processor ' + r.cpuMs.toFixed(2) + ' ms; screen ' + r.pixels + ' pixels (' + (r.sharp < 1 ? 'two-thirds' : 'full') + ' sharpness); terrain ' + r.triangles.toLocaleString('en-US') + ' triangles',
    'Heat: ' + heat + (r.heatChanges ? ' (changed ' + r.heatChanges + (r.heatChanges === 1 ? ' time)' : ' times)') : '') + '; battery ' + bat + after + (r.lowPower ? '; Low Power Mode was on' : ''),
    (r.modeSecs ? 'Head modes (D-pad up): ARKit + gyro, guessed ahead ' + r.modeSecs[0] + ' s (' + Math.round(r.leadMs || 0) + ' ms ahead on average), ARKit alone ' + r.modeSecs[1] + ' s, motion sensors alone ' + r.modeSecs[2] + ' s' : null),
    (r.arSecs != null ? 'Head: ARKit ' + r.arSecs + ' s (' + (r.arSecs ? (r.arFrames / r.arSecs).toFixed(1) : '0') + ' poses a second, normal ' + pct(r.arNormal, r.arNormal + r.arOther) + ', moved ' + r.arMoved.toFixed(1) + ' m in all), motion sensors alone ' + r.motionSecs + ' s; switched ' + r.headSwitches + (r.headSwitches === 1 ? ' time' : ' times') : 'Head: the motion sensors alone (app 6 has no ARKit here)'), /* (0.11.6, app 7) */
    'Moves: stood at full size ' + r.stands + ' times, changed place ' + r.placeSteps + ' times, faced forward again ' + r.recentres + ' times; controller ' + (r.controller || 'none seen') + (r.motion ? '' : '; NO MOTION SENSORS'),
    'Loading: ' + ((r.loads || []).join(', ') || 'nothing loaded') + ((r.errors || []).length ? '; failed: ' + r.errors.join('; ') : ''),
  ].filter((l) => l != null).join('\n');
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
  b.onclick = async () => {
    let sites = {}; try { sites = await (await fetch('demo/sites/sites.json')).json(); } catch (e) {}
    const keys = Object.keys(sites); if (!keys.length) { out.hidden = false; pre.textContent = 'The list of places could not load, so the native view has nothing to show.'; return; }
    const sel = $('site'), start = Math.max(0, keys.indexOf(sel ? sel.value : ''));
    document.body.dataset.native = '1'; /* (src/pad-nav.js leaves the controller alone while the native view has it) */
    b.disabled = true;
    try {
      const r = await cap.nativePromise('NativeView', 'open', { names: keys.map((k) => sites[k].name), tiles: keys.map((k) => sites[k].tiles), sizes: keys.map((k) => sites[k].sizeM), start });
      try { r.after = await cap.nativePromise('DeviceState', 'read', {}); } catch (e) {} /* (a fresh battery reading once closed) */
      pre.textContent = nativeText(r, sites[keys[start]].name);
    } catch (e) { pre.textContent = 'The native view did not open: ' + ((e && e.message) || e); }
    finally { delete document.body.dataset.native; b.disabled = false; out.hidden = false; }
  };
}

if (inApp && appNative >= NEED && cap) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', setup); else setup(); }
