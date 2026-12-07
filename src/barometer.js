// The barometer, in the iPhone app only (app/ in this repository). Safari cannot read the phone's barometer; the app's
// small native part (app/ios/App/App/CapacitorView.swift) can, through Apple's altimeter. It gives the change in height
// since Start, in metres, the air pressure, and on newer phones a height above sea level. On the web site this file
// does nothing, and the report has no barometer line.
const cap = typeof window !== 'undefined' ? window.Capacitor : null;
export const inApp = !!(cap && typeof cap.nativePromise === 'function' && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios');
// The app opens the site's page when it is online, so a change to the site reaches the app without putting the app on
// the phone again; offline it opens the copy built into it (served as capacitor://localhost). The report says which.
export const appLabel = !inApp ? '' : location.protocol === 'capacitor:' ? ' (iPhone app, its built-in copy of the page)' : ' (iPhone app, the page from the site)';
export const baro = { on: false, why: '', reads: 0, rise: null, low: null, high: null, kPa: null, sea: null, seaAcc: null };
let iv = 0;
export async function baroStart() {
  if (!inApp) return;
  Object.assign(baro, { on: false, why: '', reads: 0, rise: null, low: null, high: null, kPa: null, sea: null, seaAcc: null });
  try { const r = await cap.nativePromise('Altimeter', 'start', {}); baro.on = !!r.available; if (!r.available) baro.why = 'this phone has no barometer'; }
  catch (e) { baro.why = (e && e.message) || String(e); return; }
  clearInterval(iv);
  iv = setInterval(async () => { try { const r = await cap.nativePromise('Altimeter', 'read', {});
    if (r.relativeAltitude != null) { baro.reads++; baro.rise = r.relativeAltitude; baro.low = Math.min(baro.low ?? r.relativeAltitude, r.relativeAltitude); baro.high = Math.max(baro.high ?? r.relativeAltitude, r.relativeAltitude); baro.kPa = r.pressureKPa; }
    if (r.absoluteAltitude != null) { baro.sea = r.absoluteAltitude; baro.seaAcc = r.absoluteAccuracy; }
    if (r.error) baro.why = r.error; } catch (e) {} }, 1000);
}
export function baroStop() { clearInterval(iv); iv = 0; if (inApp) cap.nativePromise('Altimeter', 'stop', {}).catch(() => {}); }
export function baroLine() {
  if (!inApp) return null;
  if (!baro.on || !baro.reads) return 'Barometer (app): no readings' + (baro.why ? ' (' + baro.why + ')' : '');
  return 'Barometer (app): ' + baro.reads + ' readings; height now ' + baro.rise.toFixed(2) + ' m from Start (lowest ' + baro.low.toFixed(2) + ', highest ' + baro.high.toFixed(2) + '); air ' + baro.kPa.toFixed(2) + ' kPa' +
    (baro.sea != null ? '; about ' + Math.round(baro.sea) + ' m above sea level (give or take ' + Math.round(baro.seaAcc) + ' m)' : '');
}
