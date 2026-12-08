// (0.7.2) Weather alerts and the latest weather, from the US National Weather Service (api.weather.gov: free, no key).
// Asked for where the GPS puts you, or, with no GPS fix, the middle of the place in view. Three questions:
//   /points/lat,lon                  which forecast office and which weather stations cover the spot (404 outside the US)
//   /alerts/active?point=lat,lon     the warnings, watches and advisories in force there
//   /stations/ID/observations/latest the last reading at the nearest station
// The last answer for each spot is kept on the phone (localStorage), so with no signal the viewer still shows it, with
// its age. The service asks programs to name themselves in a User-Agent header; a browser always sends its own and
// does not let a page change it, which the service accepts. The spot is sent rounded to 3 decimals (about 100 m).
// What goes in the report is only what can be made public: no station, no county names, no position.
const API = 'https://api.weather.gov';
const KEEP = 'geoWeather';
const round = (v) => (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
const RANK = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 };

async function ask(url, ms) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(url, { headers: { Accept: 'application/geo+json' }, signal: stop.signal });
    if (r.status === 404) { const e = new Error('outside the US'); e.outside = true; throw e; }
    if (!r.ok) throw new Error('the weather service answered ' + r.status);
    return await r.json();
  } catch (e) { if (e.name === 'AbortError') throw new Error('no answer in ' + Math.round(ms / 1000) + ' s'); if (e instanceof TypeError) throw new Error('no connection'); throw e; } finally { clearTimeout(t); }
}

function saved() { try { return JSON.parse(localStorage.getItem(KEEP) || '{}') || {}; } catch (e) { return {}; } }
function keep(key, w) { try { const all = saved(); delete all[key]; all[key] = w; const keys = Object.keys(all); if (keys.length > 12) delete all[keys[0]]; localStorage.setItem(KEEP, JSON.stringify(all)); } catch (e) {} } /* (0.8.18: the last 12 spots, as the earthquakes keep, so the phone's saved copies do not grow without end) */

// key: 'here' or a place's name in the list; by: 'gps' or 'place'
export async function weatherFor(lat, lon, key, by, ms = 9000) {
  const t0 = performance.now(), pt = round(lat) + ',' + round(lon);
  try {
    const where = await ask(API + '/points/' + pt, ms);
    const stationsUrl = where.properties && where.properties.observationStations;
    const [al, st] = await Promise.all([ask(API + '/alerts/active?point=' + pt, ms), stationsUrl ? ask(stationsUrl, ms).catch(() => null) : null]);
    const sid = st && st.features && st.features[0] && st.features[0].properties.stationIdentifier;
    const ob = sid ? await ask(API + '/stations/' + encodeURIComponent(sid) + '/observations/latest', ms).catch(() => null) : null;
    const alerts = ((al && al.features) || []).map((f) => f.properties || {}).filter((a) => a.event && a.status !== 'Test')
      .map((a) => ({ event: a.event, severity: a.severity || 'Unknown', ends: a.ends || a.expires || null }))
      .sort((a, b) => (RANK[b.severity] || 0) - (RANK[a.severity] || 0));
    const o = ob && ob.properties;
    const num = (q) => (q && typeof q.value === 'number' ? q.value : null);
    const obs = o ? { tempC: num(o.temperature), text: o.textDescription || '', windKmh: num(o.windSpeed), gustKmh: num(o.windGust), windDir: num(o.windDirection) /* (0.11.10: for Fly drone) */, time: o.timestamp || null } : null;
    const w = { us: true, by, alerts, obs, at: Date.now(), ms: Math.round(performance.now() - t0) };
    keep(key, w); return w;
  } catch (e) {
    if (e.outside) { const w = { us: false, by, alerts: [], obs: null, at: Date.now(), ms: Math.round(performance.now() - t0) }; keep(key, w); return w; }
    const old = saved()[key];
    if (old) return { ...old, cached: true, err: e.message || String(e) };
    return { failed: true, by, err: e.message || String(e), at: Date.now() };
  }
}

const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 90 ? m + ' min ago' : m < 48 * 60 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
const fahr = (c) => Math.round((c * 9) / 5 + 32);
const live = (w) => (w.alerts || []).filter((a) => !a.ends || Date.parse(a.ends) > Date.now());
function until(t) { if (!t) return ''; const d = new Date(t), same = d.toDateString() === new Date().toDateString();
  return 'until ' + (same ? '' : d.toLocaleDateString([], { weekday: 'short' }) + ' ') + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function now(o) { if (!o) return ''; const bits = [];
  if (o.tempC != null) bits.push(fahr(o.tempC) + ' °F (' + Math.round(o.tempC) + ' °C)');
  if (o.text) bits.push(o.text.toLowerCase());
  if (o.gustKmh != null && o.gustKmh > 40) bits.push('gusts ' + Math.round(o.gustKmh / 1.609) + ' mph');
  return bits.join(', '); }

// for the banner in the viewer: a title, a line, and whether it needs you (an alert)
export function weatherBanner(w) {
  if (!w) return null;
  if (w.failed) return { title: 'Weather not available', line: 'The weather service did not answer (' + w.err + ').', alert: false };
  const old = w.cached ? ' (saved ' + ago(w.at) + ')' : '';
  if (!w.us) return { title: 'Weather alerts: US only', line: 'The National Weather Service covers the United States only.' + old, alert: false };
  const a = live(w);
  if (a.length) return { title: (a.length > 1 ? a.length + ' alerts: ' : '') + a[0].event, line: [a[0].severity, until(a[0].ends)].filter(Boolean).join(', ') + old, alert: true };
  return { title: 'No weather alerts', line: (now(w.obs) || 'No recent reading from the nearest station') + old, alert: false };
}

// for the bar at the top while the viewer runs
export function weatherShort(w) {
  if (!w || w.failed) return ''; if (!w.us) return 'weather: US only';
  const a = live(w); if (a.length) return '⚠ ' + a[0].event + (a.length > 1 ? ' +' + (a.length - 1) : '');
  return w.obs && w.obs.tempC != null ? fahr(w.obs.tempC) + ' °F' + (w.obs.text ? ' ' + w.obs.text.toLowerCase() : '') : 'no weather alerts';
}

// for Copy report: public, so only counts, kinds, severity and ages (no station, no area, no position)
export function weatherLine(w) {
  if (!w) return 'Weather: not asked for (no GPS fix and no place yet)';
  const src = w.by === 'gps' ? 'for the GPS spot' : 'for the middle of the place';
  if (w.failed) return 'Weather: not available ' + src + ' (' + w.err + '), and no saved copy';
  const old = w.cached ? '; from the saved copy, fetched ' + ago(w.at) + ' (' + w.err + ')' : '; fetched in ' + (w.ms / 1000).toFixed(1) + ' s';
  if (!w.us) return 'Weather: outside the US ' + src + ' (no National Weather Service data)' + old;
  const a = live(w), o = w.obs;
  return 'Weather: National Weather Service ' + src + '; ' + (a.length ? a.length + ' alert' + (a.length > 1 ? 's' : '') + ' (' + a.map((x) => x.event + ', ' + x.severity).join('; ') + ')' : 'no alerts') +
    '; ' + (o && o.time ? 'reading observed ' + ago(Date.parse(o.time)) : o && o.tempC != null ? 'a reading' : 'no reading') + old; /* (0.8.11: the temperature and sky left out: they say what the weather was, not how the app did) */
}
