// The iPhone app's native part, read from the page: the barometer, and the check that the page and the app match.
// The barometer, in the iPhone app only (app/ in this repository). Safari cannot read the phone's barometer; the app's
// small native part (app/ios/App/App/CapacitorView.swift) can, through Apple's altimeter. It gives the change in height
// since Start, in metres, the air pressure, and on newer phones a height above sea level. On the web site this file
// does nothing, and the report has no barometer line.
const cap = typeof window !== 'undefined' ? window.Capacitor : null;
export const inApp = !!(cap && typeof cap.nativePromise === 'function' && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios');
// The app opens the site's page when it is online, so a change to the site reaches the app without putting the app on
// the phone again; offline it opens the copy built into it (served as capacitor://localhost). The report says which.
// The app's native part (the Swift code) carries a number of its own, put in the web view's name as "GEO-VR-app/N"
// (ios.appendUserAgent in app/capacitor.config.json). APP_NEEDS is the number this page needs. Raise both together
// whenever the page starts to use something new from the native part. If the page from the site needs a newer native
// part than the app on the phone has, the app's own copy of the page (which always matches it) is opened instead, and
// it says to put the newest app on the phone.
export const APP_NEEDS = 2;
export const appNative = inApp ? +((navigator.userAgent.match(/GEO-VR-app\/(\d+)/) || [])[1] || 0) : 0;
const fromSite = inApp && location.protocol !== 'capacitor:';
const olderApp = inApp && !fromSite && /[?&]olderApp=/.test(location.search);
if (fromSite && appNative < APP_NEEDS) location.replace('capacitor://localhost/index.html?olderApp=' + APP_NEEDS);
if (olderApp) { const p = document.createElement('p'); p.id = 'olderApp';
  p.textContent = 'The newest GEO-VR needs a newer app than the one on this phone, so the app\'s own copy is running. Put the newest GEO-VR.ipa on with Sideloadly to get the newest version.';
  p.style.cssText = 'background:#24160f;color:#f08466;padding:10px 12px;border-radius:8px;font-weight:600';
  const at = document.getElementById('panel') || document.body; at.insertBefore(p, at.firstChild); }
export const appLabel = !inApp ? '' : ' (iPhone app ' + appNative + ', ' + (fromSite ? 'the page from the site' : 'its built-in copy of the page' + (olderApp ? ', as the site\'s page needs a newer app' : '')) + ')';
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
