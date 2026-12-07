// (0.9.0) Settings, Map layers: Buildings and city 3D (the view's side is src/city3d.js). Off unless switched on. The
// choice is kept as geoCity ({"on":true,"source":"osm"}); each key is kept on its own, under geoCityKey.ion or
// geoCityKey.google, in this browser's (or the app's) own storage on the device. A key is never put in the report, the
// stream to a computer, an offline pack or the repository; it goes only to the view's thread, which sends it only to
// the service it belongs to.
import { scansHere, listScans, readScan } from './scans.js';

const $ = (id) => document.getElementById(id);
const KEY_OF = { osm: 'ion', 'google-ion': 'ion', google: 'google' };
const KEY_WORDS = { ion: 'Cesium ion access token', google: 'Google Maps Platform key (Map Tiles API)' };
const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } };
const put = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} };

export function cityUI(send) {
  if (!$('cityBox')) return { line: () => '' };
  let c = {}; try { c = JSON.parse(get('geoCity', '{}')) || {}; } catch (e) {}
  const S = { on: !!c.on, source: ['osm', 'google', 'google-ion', 'scans'].includes(c.source) ? c.source : 'osm' };
  const canScans = scansHere(); if (!canScans && S.source === 'scans') S.source = 'osm';
  $('citySrc').querySelector('[data-src="scans"]').hidden = !canScans;
  const keyFor = () => (S.source === 'scans' ? '' : get('geoCityKey.' + KEY_OF[S.source], ''));
  let scansSent = false;
  async function sendScans() { /* (the app only: every saved scan with a position, read from the phone's own folder) */
    if (scansSent || S.source !== 'scans' || !S.on) return; scansSent = true; const out = [], moved = [];
    try { for (const s of await listScans()) { if (!s.gps || s.gps.lat == null) continue; const glb = await readScan(s.name); out.push({ gps: s.gps, size: s.size, glb: glb.buffer }); moved.push(glb.buffer); } }
    catch (e) { $('cityLine').textContent = 'The saved scans could not be read: ' + ((e && e.message) || e); }
    send({ city3d: { scans: out } }, moved); }
  function tell() { send({ city3d: { on: S.on, source: S.source, key: keyFor() } }); sendScans(); }
  function draw() {
    $('layCity').checked = S.on; $('cityMore').hidden = !S.on;
    for (const b of $('citySrc').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.src === S.source));
    $('cityKeyRow').hidden = S.source === 'scans'; if (S.source !== 'scans') { $('cityKeyFor').textContent = KEY_WORDS[KEY_OF[S.source]]; $('cityKey').value = keyFor(); }
    if (!S.on) $('cityLine').textContent = 'Off. Online only, with your own key.';
    else if (S.source !== 'scans' && !keyFor()) $('cityLine').textContent = 'Needs your key, below.';
  }
  const save = () => put('geoCity', JSON.stringify(S));
  $('layCity').onchange = () => { S.on = $('layCity').checked; save(); draw(); tell(); };
  for (const b of $('citySrc').querySelectorAll('button')) b.onclick = () => { S.source = b.dataset.src; save(); draw(); tell(); };
  $('cityKey').onchange = () => { put('geoCityKey.' + KEY_OF[S.source], $('cityKey').value.trim()); draw(); tell(); };
  draw();
  return {
    tell, /* (the view's thread is told at start, and on each change) */
    // what the view says, in Settings and in the report: never the key, never a position
    line(st) { const s = st && st.city3d; if (!S.on) return 'off';
      if (!s || !s.on) return 'on, waiting for the view';
      const t = s.state === 'drawing' ? s.loaded + ' pieces in, ' + s.shown + ' shown' + (s.lift != null ? ', set ' + s.lift + ' m to the ground' : '') + ', first in ' + s.firstMs + ' ms' : s.state;
      const w = 'on (' + ({ osm: 'Cesium OSM Buildings', google: 'Google 3D', 'google-ion': 'Google 3D via Cesium ion', scans: 'my scans' })[s.source] + '), ' + t + (s.failed ? ', ' + s.failed + ' failed' : '') + (s.err ? '; ' + s.err : '');
      $('cityLine').textContent = w.charAt(0).toUpperCase() + w.slice(1) + (s.credits ? '. Data: ' + s.credits : ''); return w; },
  };
}
