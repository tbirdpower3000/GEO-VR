// (0.9.1) The names of the peaks round a place, for the full-size view (drawn in src/standing.js). For the bundled
// places they come with the app (demo/sites/<place>-peaks.json, from OpenStreetMap); for Where I am they are asked of
// OpenStreetMap's Overpass service: every named peak and volcano inside the place's edges (sent rounded to 2 decimals,
// about 1 km; nothing about the place goes in the report). The last answer for each place is kept on the phone, so with
// no signal the names still show. With none at all, the view labels the ground's own high points by height.
// Map data (c) OpenStreetMap contributors, ODbL.
const APIS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'], KEEP = 'geoPeaks'; /* (the second, a public copy of the same service, when the first is busy: it often is) */
const r2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
function saved() { try { return JSON.parse(localStorage.getItem(KEEP) || '{}') || {}; } catch (e) { return {}; } }
function keep(key, list) { try { const all = saved(); all[key] = list; const k = Object.keys(all); if (k.length > 8) delete all[k[0]]; localStorage.setItem(KEEP, JSON.stringify(all)); } catch (e) {} }
const tidy = (els) => (els || []).filter((e) => e && e.tags && e.tags.name && isFinite(e.lat) && isFinite(e.lon))
  .map((e) => ({ name: String(e.tags.name).slice(0, 40), lat: +(+e.lat).toFixed(5), lon: +(+e.lon).toFixed(5), ele: isFinite(parseFloat(e.tags.ele)) ? Math.round(parseFloat(e.tags.ele)) : null, kind: e.tags.natural || '' }));
// area: { key, n, s, e, w } -> { list, from: 'bundled' | 'osm' | 'saved' | 'none', err }
export async function peaksFor(area) {
  const key = area.key === 'here' ? 'here:' + r2(area.n) + ',' + r2(area.w) : area.key;
  if (area.key !== 'here') { try { const r = await fetch(new URL('../demo/sites/' + area.key + '-peaks.json', import.meta.url)); if (r.ok) return { list: await r.json(), from: 'bundled' }; } catch (e) {} }
  const q = '[out:json][timeout:20];node["natural"~"^(peak|volcano)$"]["name"](' + [r2(area.s), r2(area.w), r2(area.n), r2(area.e)].join(',') + ');out body 300;';
  let err = '';
  for (const api of APIS) { const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    try { const r = await fetch(api, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: stop.signal });
      if (!r.ok) throw new Error('OpenStreetMap answered ' + r.status); const list = tidy((await r.json()).elements); keep(key, list); return { list, from: 'osm' }; }
    catch (e) { err = e.name === 'AbortError' ? 'no answer in 15 s' : e instanceof TypeError ? 'no connection' : e.message; }
    finally { clearTimeout(t); } }
  const old = saved()[key]; return old ? { list: old, from: 'saved', err } : { list: [], from: 'none', err };
}
