// (0.11.2) Deep time: the same spot millions of years ago. Brian, 8 Dec 2026, from the list made after looking at Rockd
// and other field apps: "2: deep time, the same place millions of years ago, including whether it was under sea".
// Each use of the tool (Tools ring, LB, then Deep time; or "Geo, deep time") goes one step further back; after the
// oldest it comes back to today. For each step this works out, for the spot under the ring (or under you, standing):
// - Sea or land, from the rock record at the spot: Macrostrat's rock column (the same /units answer Under the ground
//   uses, CC BY 4.0) says which rock was being laid down then, and in what setting ("shallow subtidal", "eolian"...).
//   Where no unit covers that time, no rock from then is left there; that is said, not guessed.
// - Where on Earth the spot was then, from the GPlates Web Service (gws.gplates.org, EarthByte, University of Sydney)
//   with the PALEOMAP plate model (C. R. Scotese): the spot moved back with its plate, and the coastlines of that time.
//   The spot sent to it is rounded to 0.1 degree (about 10 km), coarser than anything else GEO-VR sends: plates move
//   as a whole, so a finer spot would change nothing.
// This file is plain sums and addresses (no three.js), used by src/view/deep-time.js in the view's thread; the checks
// read it in Node too.

// the steps back, oldest last: each a time Brian may know by name
export const AGES = [
  { ma: 66, title: '66 million years ago', when: 'the end of the dinosaurs (Cretaceous)' },
  { ma: 150, title: '150 million years ago', when: 'the Jurassic: dinosaurs at their height' },
  { ma: 252, title: '252 million years ago', when: 'the end of the Permian: one supercontinent, Pangaea' },
  { ma: 310, title: '310 million years ago', when: 'the Carboniferous: the coal forests' },
  { ma: 400, title: '400 million years ago', when: 'the Devonian: the first forests and fish' },
  { ma: 500, title: '500 million years ago', when: 'the Cambrian: the first animals with shells' },
];

const GWS = 'https://gws.gplates.org/reconstruct/';
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
// where the spot was then (lon,lat order, as the service asks), and the coastlines of that time
export const pointUrl = (lat, lon, ma) => GWS + 'reconstruct_points/?points=' + r1(lon) + ',' + r1(lat) + '&time=' + ma + '&model=PALEOMAP';
export const coastUrl = (ma) => GWS + 'coastlines/?time=' + ma + '&model=PALEOMAP';
// the rock column at the spot, rounded to 3 decimals (about 100 m) as Under the ground and the rock name are
export const unitsUrl = (lat, lon) => 'https://macrostrat.org/api/v2/units?lat=' + lat.toFixed(3) + '&lng=' + lon.toFixed(3) + '&response=long';

// the service's answer for one point: a MultiPoint, a Point, a FeatureCollection of points, or null where the spot's
// plate did not exist yet
export function parsePoint(j) {
  if (!j) return null;
  let c = null;
  if (j.type === 'MultiPoint' && Array.isArray(j.coordinates)) c = j.coordinates[0];
  else if (j.type === 'Point') c = j.coordinates;
  else if (j.type === 'FeatureCollection' && j.features && j.features[0] && j.features[0].geometry) c = parsePoint(j.features[0].geometry);
  else if (Array.isArray(j.coordinates)) c = j.coordinates[0];
  if (c && !Array.isArray(c) && c.lat != null) return c;
  if (!Array.isArray(c) || c.length < 2 || c[0] == null || c[1] == null || isNaN(+c[0]) || isNaN(+c[1])) return null;
  return { lat: +c[1], lon: +c[0] };
}

// the coastlines' answer (GeoJSON polygons) as rings of [lon, lat], at most `cap` points in all (a phone draws them
// into one small picture; more would only cost time)
export function coastRings(j, cap = 60000) {
  const out = []; let n = 0;
  const feats = j && j.type === 'FeatureCollection' ? j.features || [] : j && j.type ? [{ geometry: j }] : [];
  const add = (ring) => { if (!Array.isArray(ring) || ring.length < 3 || n >= cap) return; const step = Math.max(1, Math.ceil(ring.length / 400)), r = [];
    for (let i = 0; i < ring.length; i += step) { const p = ring[i]; if (Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) r.push([+p[0], +p[1]]); }
    if (r.length >= 3) { out.push(r); n += r.length; } };
  for (const f of feats) { const g = f && (f.geometry || f); if (!g) continue;
    if (g.type === 'Polygon') (g.coordinates || []).forEach(add);
    else if (g.type === 'MultiPolygon') (g.coordinates || []).forEach((poly) => (poly || []).forEach(add));
    else if (g.type === 'LineString') add(g.coordinates); }
  return out;
}

// a latitude in words: "5 degrees south, near the equator"
export function latWords(lat) {
  const a = Math.abs(lat), side = lat >= 0 ? 'north' : 'south', d = Math.round(a);
  const zone = a < 12 ? 'near the equator' : a < 30 ? 'in the tropics' : a < 55 ? 'in the middle latitudes' : a < 70 ? 'in the far ' + side : 'near the ' + side + ' pole';
  return (d === 0 ? 'on the equator' : d + ' degree' + (d === 1 ? '' : 's') + ' ' + side) + (d === 0 ? '' : ', ' + zone);
}

// the setting a rock was laid down in, from Macrostrat's environ (a list of { name, type, class }, or words), else its
// rock type. sea: true, false or null (not known); depth: 'shore' | 'shallow' | 'deep' for the sea.
const SEA_WORDS = /marine|subtidal|peritidal|tidal|shoreface|foreshore|offshore|basin|slope|reef|shelf|carbonate platform|lagoon|pelagic|submarine|deep water|shoal/;
const LAND = [[/eolian|aeolian|dune|erg/, 'Desert dunes'], [/fluvial|river|alluvial|braided|meander|flood ?plain/, 'Rivers and flood plains'], [/lacustrine|lake/, 'A lake'],
  [/glacial|till/, 'Under ice'], [/volcan|lava|pyroclastic/, 'Volcanoes'], [/paludal|swamp|marsh|coal|mire/, 'Swamps'], [/playa|sabkha|evaporit/, 'Salt flats'], [/soil|paleosol|terrestrial|non-marine|nonmarine|continental/, 'Dry land']];
function seaDepth(t) { return /peritidal|intertidal|tidal flat|foreshore|beach|shoreface|lagoon|estuar|delta front|sabkha/.test(t) ? 'shore' : /deep|offshore|basin|slope|submarine fan|pelagic|abyss|turbidit/.test(t) ? 'deep' : 'shallow'; }
const SEA_SAY = { shore: 'At the edge of a sea', shallow: 'Under a shallow sea', deep: 'Under a deep sea' };
export function envOf(u) {
  const env = Array.isArray(u && u.environ) ? u.environ : u && u.environ ? [{ name: String(u.environ) }] : [];
  const cls = env.map((e) => String((e && e.class) || '').toLowerCase()), names = env.map((e) => [e && e.name, e && e.type].filter(Boolean).join(' ').toLowerCase()), all = names.join(' ');
  const name = env[0] && env[0].name ? String(env[0].name) : '';
  if (cls.some((c) => c === 'marine') || (!cls.some((c) => c === 'non-marine') && SEA_WORDS.test(all) && !/non-marine|nonmarine/.test(all))) { const depth = seaDepth(all); return { sea: true, depth, say: SEA_SAY[depth], env: name, guessed: false }; }
  if (cls.some((c) => c === 'non-marine') || env.length) { for (const [re, say] of LAND) if (re.test(all)) return { sea: false, depth: null, say, env: name, guessed: false };
    if (cls.some((c) => c === 'non-marine')) return { sea: false, depth: null, say: 'Dry land', env: name, guessed: false }; }
  // no setting given: the rock type alone, said as a guess
  const liths = Array.isArray(u && u.lith) ? u.lith.map((l) => String((l && l.name) || '').toLowerCase()).join(' ') : String((u && u.lith) || '').toLowerCase();
  if (/limestone|dolomite|dolostone|chalk|chert|marl/.test(liths)) return { sea: true, depth: 'shallow', say: 'Probably under a sea', env: '', guessed: true };
  if (/coal/.test(liths)) return { sea: false, depth: null, say: 'Probably swamps', env: '', guessed: true };
  return { sea: null, depth: null, say: 'Sea or land: not known', env: '', guessed: true };
}

// what the rock record at the spot says about one time. data: Macrostrat's /units answer (j.success.data).
// state: 'sea' | 'land' | 'mixed' | 'gap' (no rock of that age left there) | 'none' (no column here) | 'unknown'
export function deepAt(data, ma) {
  const us = (Array.isArray(data) ? data : []).filter((u) => u && u.t_age != null && u.b_age != null);
  if (!us.length) return { ma, state: 'none', say: 'No rock record here', why: 'Macrostrat has no rock column for this spot (it covers mostly North America).', rock: '', unit: null };
  const at = us.filter((u) => +u.t_age <= ma && ma <= +u.b_age);
  if (!at.length) { const older = us.filter((u) => +u.t_age > ma).sort((a, b) => a.t_age - b.t_age)[0], younger = us.filter((u) => +u.b_age < ma).sort((a, b) => b.b_age - a.b_age)[0];
    const nm = (u) => String(u.strat_name_long || u.unit_name || 'a unit').slice(0, 40);
    return { ma, state: 'gap', say: 'No rock from then is left here', why: 'None was laid down then (often dry land), or it was worn away later.' + (younger && older ? ' Just after: ' + nm(younger) + '; just before: ' + nm(older) + '.' : ''), rock: '', unit: null }; }
  const envs = at.map(envOf), seas = envs.filter((e) => e.sea === true).length, lands = envs.filter((e) => e.sea === false).length;
  const pick = (seas >= lands ? envs.findIndex((e) => e.sea === true) : envs.findIndex((e) => e.sea === false)), k = pick < 0 ? 0 : pick, u = at[k], e = envs[k];
  const lith = Array.isArray(u.lith) && u.lith.length ? String(u.lith.slice().sort((a, b) => (b.prop || 0) - (a.prop || 0))[0].name || '') : '';
  const rock = String(u.strat_name_long || u.unit_name || 'Unnamed unit').slice(0, 44) + (lith ? ', ' + lith : '');
  const state = seas && lands ? 'mixed' : seas ? 'sea' : lands ? 'land' : 'unknown';
  const say = state === 'mixed' ? 'Sea and land by turns' : e.say;
  const why = (e.env ? 'Laid down in: ' + e.env + '.' : e.guessed && e.sea != null ? 'Guessed from the rock type; Macrostrat gives no setting.' : '') + (state === 'mixed' ? ' Rocks of this age here show both.' : '');
  const pal = u.t_plat != null && u.t_plng != null && !isNaN(+u.t_plat) ? { lat: +u.t_plat, lon: +u.t_plng, ma: +u.t_age } : null; /* (Macrostrat's own: the column's middle at the unit's top age) */
  return { ma, state, say, why: why.trim(), rock, depth: e.depth, guessed: e.guessed, unit: u.unit_id != null ? +u.unit_id : null, pal };
}

// how high the sea is drawn above today's ground, in metres above the place's highest point (shore: at its middle
// height). Only to show the idea: the ground's shape then is not known.
export const SEA_UP = { shore: null, shallow: 40, deep: 400 };
