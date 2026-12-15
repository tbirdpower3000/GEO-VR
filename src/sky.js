// (0.11.10) Sky sums for the Sextant (Tools ring): where the Sun and the navigators' stars are at a given moment, the
// height a body should have seen from a spot, and a position worked out from heights measured with the phone (a star
// fix), as a navigator does it with a sextant, an almanac and sight reduction. Brian, 8 Dec 2026: "can we add a
// sextant to this too so we can compare star sightings to gps".
// - The stars: the 57 navigational stars of the nautical almanacs, and Polaris, from the Yale Bright Star Catalogue,
//   5th revised edition (Hoffleit and Warren, 1991; public domain, via NASA's HEASARC and CDS), positions for the year
//   2000 (J2000). Moved to today's date by precession (IAU 1976). Left out: nutation and aberration (each under about
//   20 arc seconds) and the stars' own motion since 2000 (under about 2 arc minutes, Rigil Kentaurus the most). All
//   together a few km on the ground at most: tiny beside a phone's own error.
// - The Sun: the low-precision formulas in Jean Meeus, Astronomical Algorithms (2nd ed., 1998), chapter 25: about 0.01
//   degree (under 1 km on the ground).
// - The Moon and the planets (0.11.10, from VR Portal's Sky viewer): Astronomy Engine 2.1.19 (MIT, Don Cross), the
//   same file the Sky viewer uses, wrapped as a module (src/vendor/astronomy.js); about 1 arc minute. The Moon is near
//   enough for where you stand on the Earth to shift it by up to a degree (parallax): put in from its distance.
// - Refraction (the air lifts a low body): Bennett's formula (as in Meeus, chapter 16). The sight is a gravity sight (a
//   "bubble sextant", as navigators in aircraft used): the phone's sense of down stands in for the sea horizon, so
//   there is no dip for height of eye, but a turn or a bump in flight tilts that sense of down.
// - The fix needs no GPS: it searches the whole Earth for the spot whose worked-out heights best match the measured ones
//   (least squares), so a GPS spot can only be compared with it afterwards, never used to make it.
// No view or page needed: the checks run these in node.
import Astro from './vendor/astronomy.js';
export const D = Math.PI / 180;
export const NM_KM = 1.852, R_KM = 6371.0088;
// [name, right ascension (hours minutes seconds, J2000), declination (degrees minutes seconds, J2000), magnitude, Yale
// Bright Star number], as the catalogue prints them
const hms = (t) => { const [a, b, c] = t.replace(/^[+-]/, '').split(' ').map(Number), v = a + b / 60 + c / 3600; return t[0] === '-' ? -v : v; };
export const STARS = [
  ['Acamar', '02 58 15.7', '-40 18 17', 3.24, 897],
  ['Achernar', '01 37 42.9', '-57 14 12', 0.46, 472],
  ['Acrux', '12 26 35.9', '-63 05 57', 1.33, 4730],
  ['Adhara', '06 58 37.5', '-28 58 20', 1.50, 2618],
  ['Aldebaran', '04 35 55.2', '+16 30 33', 0.85, 1457],
  ['Alioth', '12 54 01.7', '+55 57 35', 1.77, 4905],
  ['Alkaid', '13 47 32.4', '+49 18 48', 1.86, 5191],
  ['Al Na\'ir', '22 08 14.0', '-46 57 40', 1.74, 8425],
  ['Alnilam', '05 36 12.8', '-01 12 07', 1.70, 1903],
  ['Alphard', '09 27 35.2', '-08 39 31', 1.98, 3748],
  ['Alphecca', '15 34 41.3', '+26 42 53', 2.23, 5793],
  ['Alpheratz', '00 08 23.3', '+29 05 26', 2.06, 15],
  ['Altair', '19 50 47.0', '+08 52 06', 0.77, 7557],
  ['Ankaa', '00 26 17.0', '-42 18 22', 2.39, 99],
  ['Antares', '16 29 24.4', '-26 25 55', 0.96, 6134],
  ['Arcturus', '14 15 39.7', '+19 10 57', -0.04, 5340],
  ['Atria', '16 48 39.9', '-69 01 40', 1.92, 6217],
  ['Avior', '08 22 30.8', '-59 30 35', 1.86, 3307],
  ['Bellatrix', '05 25 07.9', '+06 20 59', 1.64, 1790],
  ['Betelgeuse', '05 55 10.3', '+07 24 25', 0.50, 2061],
  ['Canopus', '06 23 57.1', '-52 41 45', -0.72, 2326],
  ['Capella', '05 16 41.4', '+45 59 53', 0.08, 1708],
  ['Deneb', '20 41 25.9', '+45 16 49', 1.25, 7924],
  ['Denebola', '11 49 03.6', '+14 34 19', 2.14, 4534],
  ['Diphda', '00 43 35.4', '-17 59 12', 2.04, 188],
  ['Dubhe', '11 03 43.7', '+61 45 03', 1.79, 4301],
  ['Elnath', '05 26 17.5', '+28 36 27', 1.65, 1791],
  ['Eltanin', '17 56 36.4', '+51 29 20', 2.23, 6705],
  ['Enif', '21 44 11.2', '+09 52 30', 2.39, 8308],
  ['Fomalhaut', '22 57 39.1', '-29 37 20', 1.16, 8728],
  ['Gacrux', '12 31 09.9', '-57 06 48', 1.63, 4763],
  ['Gienah', '12 15 48.4', '-17 32 31', 2.59, 4662],
  ['Hadar', '14 03 49.4', '-60 22 23', 0.61, 5267],
  ['Hamal', '02 07 10.4', '+23 27 45', 2.00, 617],
  ['Kaus Australis', '18 24 10.3', '-34 23 05', 1.85, 6879],
  ['Kochab', '14 50 42.3', '+74 09 20', 2.08, 5563],
  ['Markab', '23 04 45.7', '+15 12 19', 2.49, 8781],
  ['Menkar', '03 02 16.8', '+04 05 23', 2.53, 911],
  ['Menkent', '14 06 41.0', '-36 22 12', 2.06, 5288],
  ['Miaplacidus', '09 13 12.0', '-69 43 02', 1.68, 3685],
  ['Mirfak', '03 24 19.4', '+49 51 40', 1.79, 1017],
  ['Nunki', '18 55 15.9', '-26 17 48', 2.02, 7121],
  ['Peacock', '20 25 38.9', '-56 44 06', 1.94, 7790],
  ['Pollux', '07 45 18.9', '+28 01 34', 1.14, 2990],
  ['Procyon', '07 39 18.1', '+05 13 30', 0.38, 2943],
  ['Rasalhague', '17 34 56.1', '+12 33 36', 2.08, 6556],
  ['Regulus', '10 08 22.3', '+11 58 02', 1.35, 3982],
  ['Rigel', '05 14 32.3', '-08 12 06', 0.12, 1713],
  ['Rigil Kentaurus', '14 39 35.9', '-60 50 07', -0.01, 5459],
  ['Sabik', '17 10 22.7', '-15 43 29', 2.43, 6378],
  ['Schedar', '00 40 30.5', '+56 32 14', 2.23, 168],
  ['Shaula', '17 33 36.5', '-37 06 14', 1.63, 6527],
  ['Sirius', '06 45 08.9', '-16 42 58', -1.46, 2491],
  ['Spica', '13 25 11.6', '-11 09 41', 0.98, 5056],
  ['Suhail', '09 07 59.8', '-43 25 57', 2.21, 3634],
  ['Vega', '18 36 56.3', '+38 47 01', 0.03, 7001],
  ['Zubenelgenubi', '14 50 52.7', '-16 02 30', 2.75, 5531],
  ['Polaris', '02 31 48.7', '+89 15 51', 2.02, 424],
].map(([n, ra, dec, mag, hr]) => [n, hms(ra), hms(dec), mag, hr]); /* (to hours and degrees) */
const wrap360 = (a) => ((a % 360) + 360) % 360, wrap180 = (a) => wrap360(a + 180) - 180;
export const jd = (ms) => ms / 86400000 + 2440587.5; /* (the Julian day of a moment, given in ms since 1970, UTC) */
const cent = (ms) => (jd(ms) - 2451545) / 36525; /* (centuries since 2000 Jan 1 noon) */
// the turn of the Earth against the stars at Greenwich: Greenwich mean sidereal time, in degrees (IAU 1982, as in Meeus
// 12.4). The equation of the equinoxes (under 1.2 s of time) is left out.
export function gst(ms) { const T = cent(ms); return wrap360(280.46061837 + 360.98564736629 * (jd(ms) - 2451545) + 0.000387933 * T * T - (T * T * T) / 38710000); }
// a J2000 place moved to the date by precession (IAU 1976: Lieske's angles, Meeus 21.2). ra, dec and the answer in degrees.
export function precess(ra, dec, ms) {
  const T = cent(ms), s = D / 3600, z0 = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * s, z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * s, th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * s;
  const a = ra * D + z0, d = dec * D, A = Math.cos(d) * Math.sin(a), B = Math.cos(th) * Math.cos(d) * Math.cos(a) - Math.sin(th) * Math.sin(d), C = Math.sin(th) * Math.cos(d) * Math.cos(a) + Math.cos(th) * Math.sin(d);
  return { ra: wrap360((Math.atan2(A, B) + z) / D), dec: Math.asin(Math.max(-1, Math.min(1, C))) / D };
}
// the Sun's place for the date (Meeus chapter 25, low precision: about 0.01 degree)
export function sunPlace(ms) {
  const T = cent(ms), L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T, M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * D;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const om = (125.04 - 1934.136 * T) * D, lam = (L0 + C - 0.00569 - 0.00478 * Math.sin(om)) * D;
  const eps = (23 + (26 + (21.448 - 46.815 * T - 0.00059 * T * T + 0.001813 * T ** 3) / 60) / 60 + 0.00256 * Math.cos(om)) * D;
  return { ra: wrap360(Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / D), dec: Math.asin(Math.sin(eps) * Math.sin(lam)) / D };
}
// the Moon and the planets a navigator sights (a typical brightness each, for the drawing)
export const PLANETS = [['Moon', -10], ['Venus', -4.2], ['Jupiter', -2.3], ['Mars', 0.5], ['Saturn', 0.7]];
// every body the Sextant knows: the Sun, the Moon and planets, then the stars brightest first. { name, mag, sun?, planet? }
export const BODIES = [{ name: 'Sun', mag: -26.7, sun: true }].concat(PLANETS.map(([name, mag]) => ({ name, mag, planet: true })), STARS.map(([name, , , mag, hr]) => ({ name, mag, hr })).sort((a, b) => a.mag - b.mag));
const EARTH_KM = 6378.14, AU_KM = 149597870.7;
// the Moon's or a planet's place for the date, seen from the Earth's centre, and how much where you stand shifts it
// (its horizontal parallax, degrees)
function planetPlace(name, ms) {
  const v = Astro.GeoVector(Astro.Body[name], new Date(ms), true), q = Astro.EquatorFromVector(v), p = precess(q.ra * 15, q.dec, ms);
  return { ra: p.ra, dec: p.dec, hp: Math.asin(EARTH_KM / (q.dist * AU_KM)) / D };
}
// a body's Greenwich hour angle and declination at a moment (the almanac's two figures), in degrees
export function almanac(name, ms, at) {
  let p; if (at && at.ra != null) p = precess(at.ra, at.dec, ms); /* (a catalogue star with no name of its own: its J2000 place) */
  else if (name === 'Sun') p = sunPlace(ms);
  else if (PLANETS.some((x) => x[0] === name)) p = planetPlace(name, ms);
  else { const s = STARS.find((r) => r[0] === name); if (!s) return null; p = precess(s[1] * 15, s[2], ms); }
  return { gha: wrap360(gst(ms) - p.ra), dec: p.dec, hp: p.hp || 0 };
}
// height and bearing of a body (gha, dec) seen from lat, lon (east positive), in degrees: the sight reduction formula
export function altAz(gha, dec, lat, lon) {
  const t = (gha + lon) * D, d = dec * D, f = lat * D;
  const sh = Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(t);
  const z = Math.atan2(-Math.cos(d) * Math.sin(t), Math.cos(f) * Math.sin(d) - Math.sin(f) * Math.cos(d) * Math.cos(t));
  return { h: Math.asin(Math.max(-1, Math.min(1, sh))) / D, z: wrap360(z / D) };
}
// the air's lift, in degrees: from the height seen (Bennett), and from the true height (Saemundsson), for drawing
export const refrSeen = (h) => (h < -1 ? 0 : 1 / Math.tan((h + 7.31 / (h + 4.4)) * D) / 60);
export const refrTrue = (h) => (h < -1.5 ? 0 : 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * D) / 60);
// where a body is in the sky (height as seen, with the air's lift) from a spot, now
// (trueH: from where you stand, without the air; the Moon's parallax taken off)
export function skyAt(name, ms, lat, lon) { const a = almanac(name, ms); if (!a) return null; const p = altAz(a.gha, a.dec, lat, lon), t = p.h - a.hp * Math.cos(p.h * D); return { h: t + refrTrue(t), z: p.z, trueH: t }; }
// distance (km) and bearing (degrees) from one spot to another on the Earth (a sphere: under 0.5% off)
export function distKm(a, b) {
  const f1 = a.lat * D, f2 = b.lat * D, dl = (b.lon - a.lon) * D, df = f2 - f1;
  const s = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2; return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(s))); }
export function bearing(a, b) { const f1 = a.lat * D, f2 = b.lat * D, dl = (b.lon - a.lon) * D;
  return wrap360(Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / D); }
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const point8 = (b) => POINTS[Math.round(wrap360(b) / 45) % 8];

// a sight: { name, ms (UTC, the middle of the sight), seen (height measured, degrees, as seen: the air's lift is taken
// off here, and the Moon's parallax put back), az (bearing measured with the compass, degrees, or null) }. Each is turned
// into the almanac's figures.
export function reduce(s) { const a = almanac(s.name, s.ms, s); if (!a) return null; const t = s.seen - refrSeen(s.seen); return { ...s, gha: a.gha, dec: a.dec, ho: t + a.hp * Math.cos(t * D) }; }
// the twilight at a spot now, from the Sun's height: 'day', 'civil' (only the brightest show), 'nautical' (stars and a
// horizon both: the navigator's time for star sights), 'astro' or 'night'
export function twilight(ms, lat, lon) { const h = skyAt('Sun', ms, lat, lon).trueH; return { h, part: h > -0.833 ? 'day' : h > -6 ? 'civil' : h > -12 ? 'nautical' : h > -18 ? 'astro' : 'night' }; }
// the Sky viewer's star file (VR Portal apps/sky, data/stars.bin): 'SKY1', count, then 10 bytes a star: RA, Dec, V x100,
// B-V x1000, HR. Answer: [{ ra, dec (degrees, J2000), v, bv, hr }] up to a brightness.
export function readStars(buf, maxV = 99) {
  const dv = new DataView(buf), n = dv.getUint32(4, true), out = [];
  for (let i = 0; i < n; i++) { const o = 8 + i * 10, v = dv.getInt16(o + 4, true) / 100; if (v > maxV) continue;
    out.push({ ra: (dv.getUint16(o, true) / 65536) * 360, dec: (dv.getInt16(o + 2, true) / 32767) * 90, v, bv: dv.getInt16(o + 6, true) / 1000, hr: dv.getUint16(o + 8, true) }); }
  return out;
}
// a J2000 place (ra, dec in degrees) to height and bearing from a spot now, without the air (for the drawn sky)
export function placeAt(ra, dec, ms, lat, lon) { const p = precess(ra, dec, ms); return altAz(wrap360(gst(ms) - p.ra), p.dec, lat, lon); }
// how badly a spot fits the sights: heights weigh by sigH (degrees), compass bearings (if any) by sigZ
function misfit(R, lat, lon, sigH, sigZ) { let c = 0; for (const s of R) { const p = altAz(s.gha, s.dec, lat, lon), dh = (s.ho - p.h) / sigH; c += dh * dh; if (s.az != null && sigZ) { const dz = wrap180(s.az - p.z) / sigZ; c += dz * dz; } } return c; }
// the star fix: the spot whose heights best match the sights, searched over the whole Earth (2 degree grid, then finer
// and finer round the best), with no starting guess from the GPS. opts: { sigH: 1, sigZ: 12 } in degrees.
// Answer: { lat, lon, n, rmsMin (how far the heights miss, in arc minutes: 1' is 1 nautical mile), twin (with only two
// heights and no compass, two spots fit equally: the other one) } or null.
export function starFix(sights, opts = {}) {
  const R = sights.map(reduce).filter(Boolean), sigH = opts.sigH || 1, sigZ = opts.sigZ == null ? 12 : opts.sigZ; if (R.length < 2 && !(R.length === 1 && R[0].az != null)) return null;
  const best = []; /* (the best few cells, kept apart, to find a twin) */
  for (let lat = -89; lat <= 89; lat += 2) for (let lon = -180; lon < 180; lon += 2) { const c = misfit(R, lat, lon, sigH, sigZ); best.push([c, lat, lon]); }
  best.sort((a, b) => a[0] - b[0]);
  const polish = (lat, lon) => { let st = 2, c = misfit(R, lat, lon, sigH, sigZ);
    for (let round = 0; round < 40 && st > 1e-6; round++) { let moved = false; const cl = Math.max(0.05, Math.cos(lat * D));
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const la = Math.max(-90, Math.min(90, lat + a * st)), lo = wrap180(lon + (b * st) / cl), c2 = misfit(R, la, lo, sigH, sigZ); if (c2 < c) { c = c2; lat = la; lon = lo; moved = true; } }
      if (!moved) st /= 2; }
    return { lat, lon, c }; };
  const first = polish(best[0][1], best[0][2]); let twin = null;
  for (const [, la, lo] of best.slice(0, 400)) { if (distKm(first, { lat: la, lon: lo }) < 800) continue; const o = polish(la, lo); if (distKm(o, first) > 300 && o.c < first.c + 1) { twin = { lat: o.lat, lon: o.lon }; break; } }
  let sq = 0; for (const s of R) { const p = altAz(s.gha, s.dec, first.lat, first.lon); sq += (s.ho - p.h) ** 2; }
  return { lat: first.lat, lon: first.lon, n: R.length, rmsMin: Math.sqrt(sq / R.length) * 60, twin };
}
// the honest words: how far off a fix from a phone can be. sd: the scatter of one sight's height (degrees), n sights.
// A phone's sense of down is good to about half a degree to a degree when held still, and the viewer can sit tilted on
// the head; each degree of height is 60 nautical miles (111 km) on the ground. Averaging helps only the shake.
export const PHONE_SD = 0.7;
export function expectKm(n, sd = PHONE_SD) { return Math.round((sd * 60 * NM_KM) / Math.sqrt(Math.max(1, n - 1))); }
