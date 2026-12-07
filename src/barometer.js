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

// (0.8.11) the phone's heat and battery, from the app's DeviceState part (app 3 and later; Safari cannot read them).
// Read once a second while running: seconds at each heat level, how often it changed, battery at Start and at Stop.
export const dev = { on: false, heat: {}, changes: 0, was: '', b0: null, b1: null, charging: '', lowPower: false };
let devIv = 0;
export function devStart() {
  Object.assign(dev, { on: false, heat: {}, changes: 0, was: '', b0: null, b1: null, charging: '', lowPower: false });
  if (!inApp || appNative < 3) return; dev.on = true; clearInterval(devIv);
  const read = async () => { try { const r = await cap.nativePromise('DeviceState', 'read', {}); const t = r.thermal || 'unknown';
    dev.heat[t] = (dev.heat[t] || 0) + 1; if (dev.was && t !== dev.was) dev.changes++; if (t !== dev.was && dev.onHeat) dev.onHeat(t); /* (0.9.4: the view cuts its load when hot) */ dev.was = t;
    if (r.battery >= 0) { if (dev.b0 == null) dev.b0 = r.battery; dev.b1 = r.battery; } dev.charging = r.charging || ''; dev.lowPower = dev.lowPower || !!r.lowPower; } catch (e) { dev.err = (e && e.message) || 'no answer'; } };
  read(); devIv = setInterval(read, 1000);
}
export function devStop() { clearInterval(devIv); devIv = 0; }
// (app 4) iOS closes the page's process when the phone runs short of memory, and the app then opens the page again from
// the start; the page itself is told nothing. The app's native part writes a note when that happens (PageWatch in
// app/ios/App/App/CapacitorView.swift), and it is read here once, at the page's start: the start page says so, and
// the report counts it.
export const pageClose = { asked: false, note: null };
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
if (inApp && appNative >= 4) cap.nativePromise('DeviceState', 'lastClose', {}).then((r) => { pageClose.asked = true;
  if (!r || !r.closed) return; pageClose.note = r;
  const p = document.createElement('p'); p.id = 'pageClosed';
  p.textContent = 'iOS closed GEO-VR\'s page at ' + clock(r.at) + ' while it was ' + (r.state || 'in view') + ', most likely because the phone ran short of memory, and it started again here.' + (r.thermal === 'serious' || r.thermal === 'critical' ? ' The phone was hot then.' : '') + ' The report counts it.';
  p.style.cssText = 'background:#24160f;color:#f08466;padding:10px 12px;border-radius:8px;font-weight:600';
  const at = document.getElementById('panel') || document.body; at.insertBefore(p, at.firstChild); }).catch(() => {});
function pageLine() {
  if (!inApp || appNative < 4) return [];
  const r = pageClose.note; if (!pageClose.asked) return ['Page (app): not known whether iOS closed it (the app did not answer)'];
  if (!r) return ['Page (app): not closed by iOS before this start'];
  return ['Page (app): closed by iOS ' + r.count + (r.count === 1 ? ' time' : ' times') + ' before this start (the last at ' + clock(r.at) + ', ' + r.state + ', heat ' + r.thermal + '); last trouble: iOS closed it, most likely short of memory'];
}
export function devLines() {
  if (!inApp) return [];
  return devLines0().concat(pageLine());
}
function devLines0() {
  if (!dev.on) return ['Heat and battery (app): not read (app ' + appNative + '; app 3 or later reads them)'];
  const order = ['nominal', 'fair', 'serious', 'critical', 'unknown'], h = order.filter((k) => dev.heat[k]).map((k) => k + ' ' + dev.heat[k] + ' s');
  return ['Heat (app): ' + (h.length ? h.join(', ') + (dev.changes ? '; changed ' + dev.changes + ' times' : '') : 'no readings' + (dev.err ? ' (' + dev.err + ')' : '')),
    'Battery (app): ' + (dev.b0 == null ? 'not given by the phone' : Math.round(dev.b0 * 100) + '% at Start, ' + Math.round(dev.b1 * 100) + '% at Stop') + (dev.charging && dev.charging !== 'unknown' ? ', ' + { unplugged: 'not charging', charging: 'charging', full: 'full' }[dev.charging] : '') + (dev.lowPower ? '; Low Power Mode on' : '')];
}
