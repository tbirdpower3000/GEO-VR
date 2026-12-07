// (0.7.4) Earthquakes, from the US Geological Survey's earthquake catalogue (earthquake.usgs.gov: free, no key, open to
// web pages from any site). The view's thread says which part of the map is in view (its north, south, east and west
// edges, as the place's own tiles give them); this asks the catalogue for the earthquakes inside it:
//   /fdsnws/event/1/query?format=geojson&starttime=...&minmagnitude=...&minlatitude=...   (the same answer as USGS's
//   GeoJSON feeds, cut to the place)
// Each earthquake comes with its magnitude, its time, and where it started: the spot on the map above it (the epicentre)
// and how deep under it (the focus, or hypocentre). For one of magnitude 5 or more in the US, USGS also posts an
// aftershock forecast (its "oaf" product, in the event's own page): the chance of more shocks of each size in the next
// day, week, month and year. That is asked for too, for those few.
// The last answer for each place is kept on the phone (localStorage), so with no signal the viewer still shows it,
// with its age. The edges are sent rounded to 2 decimals (about 1 km); nothing about the place goes in the report.
const API = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const KEEP = 'geoQuakes';
export const QUAKE_DAYS = 30, QUAKE_MIN = 1.5, QUAKE_MAX = 300;
const r2 = (v) => (Math.round(v * 100) / 100).toFixed(2);

async function ask(url, ms) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(url, { signal: stop.signal });
    if (r.status === 204) return { features: [] }; /* (the catalogue's answer when nothing matches) */
    if (!r.ok) throw new Error('USGS answered ' + r.status);
    return await r.json();
  } catch (e) { if (e.name === 'AbortError') throw new Error('no answer in ' + Math.round(ms / 1000) + ' s'); if (e instanceof TypeError) throw new Error('no connection'); throw e; } finally { clearTimeout(t); }
}

function saved() { try { return JSON.parse(localStorage.getItem(KEEP) || '{}') || {}; } catch (e) { return {}; } }
function keep(key, q) { try { const all = saved(); delete all[key]; all[key] = q; const keys = Object.keys(all); if (keys.length > 12) delete all[keys[0]]; localStorage.setItem(KEEP, JSON.stringify(all)); } catch (e) {} }

// The aftershock forecast for one large earthquake: from its page in the catalogue, the "oaf" product's forecast.json.
// Kept short: for each time ahead (day, week, month, year) the chance of at least one shock of magnitude 3, 5 and 7.
// (The forecast's layout was read from USGS's description of the product; it is read with care, and left out if it
// does not match.)
async function forecastFor(detailUrl, ms) {
  try {
    const d = await ask(detailUrl, ms), oaf = d && d.properties && d.properties.products && d.properties.products.oaf;
    const c = oaf && oaf[0] && oaf[0].contents, f = c && (c['forecast.json'] || Object.entries(c).find(([k]) => /forecast.*\.json$/.test(k))?.[1]);
    if (!f || !f.url) return null;
    const j = await ask(f.url, ms), out = [];
    for (const w of (j && j.forecast) || []) {
      const bins = (w.bins || []).filter((b) => typeof b.probability === 'number').map((b) => ({ mag: +(b.magnitude ?? b.mag), p: b.probability })).filter((b) => Number.isFinite(b.mag));
      if (bins.length) out.push({ label: String(w.label || '').replace(/^1\s+/, '').toLowerCase(), bins });
    }
    return out.length ? out : null;
  } catch (e) { return null; }
}

// key: the place's key ('here' for Where I am); box: { n, s, e, w } in degrees
export async function quakesFor(key, box, ms = 9000) {
  const t0 = performance.now();
  try {
    const start = new Date(Date.now() - QUAKE_DAYS * 864e5).toISOString().slice(0, 19);
    const url = API + '?format=geojson&orderby=magnitude&limit=' + QUAKE_MAX + '&starttime=' + start + '&minmagnitude=' + QUAKE_MIN
      + '&minlatitude=' + r2(box.s) + '&maxlatitude=' + r2(box.n) + '&minlongitude=' + r2(box.w) + '&maxlongitude=' + r2(box.e);
    const j = await ask(url, ms);
    const list = ((j && j.features) || []).filter((f) => f && f.geometry && f.properties && typeof f.properties.mag === 'number' && f.properties.type !== 'quarry blast' && f.properties.type !== 'explosion')
      .map((f) => { const [lon, lat, depth] = f.geometry.coordinates; return { id: f.id, mag: f.properties.mag, t: f.properties.time, lat, lon, depth: +depth || 0, detail: f.properties.detail || null }; })
      .filter((q) => q.lat >= box.s && q.lat <= box.n && q.lon >= box.w && q.lon <= box.e); /* (the edges were rounded when asked) */
    // the aftershock forecast, for the few of magnitude 5 or more (at most three asked for)
    for (const q of list.filter((q) => q.mag >= 5 && q.detail).slice(0, 3)) q.oaf = await forecastFor(q.detail, ms);
    for (const q of list) delete q.detail;
    const out = { key, list, at: Date.now(), ms: Math.round(performance.now() - t0) };
    keep(key, out); return out;
  } catch (e) {
    const old = saved()[key];
    if (old) return { ...old, cached: true, err: e.message || String(e) };
    return { key, failed: true, list: [], err: e.message || String(e), at: Date.now() };
  }
}

const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 90 ? m + ' min old' : m < 48 * 60 ? Math.round(m / 60) + ' h old' : Math.round(m / 1440) + ' days old'; };

// the report's line: what was shown, never where
export function quakesLine(on, q, picked) {
  if (!on) return 'Quakes: off';
  if (!q) return 'Quakes: on, not asked yet';
  if (q.failed) return 'Quakes: on, none shown: USGS did not answer (' + q.err + ')';
  const n = q.list.length, big = n ? Math.max(...q.list.map((x) => x.mag)) : 0, deep = n ? Math.max(...q.list.map((x) => x.depth)) : 0;
  return 'Quakes: ' + n + ' in the place (past ' + QUAKE_DAYS + ' days, magnitude ' + QUAKE_MIN + ' and up)' + (n ? ', the largest ' + big.toFixed(1) + ', the deepest ' + Math.round(deep) + ' km' : '')
    + (q.list.some((x) => x.oaf) ? '; an aftershock forecast for ' + q.list.filter((x) => x.oaf).length : '')
    + '; ' + (picked || 0) + ' picked for details; ' + (q.cached ? 'from the saved copy, ' + ago(q.at) + ' (' + q.err + ')' : 'USGS answered in ' + q.ms + ' ms');
}
