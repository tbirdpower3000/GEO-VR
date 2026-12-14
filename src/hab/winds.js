// (hab 2) Wind that changes with height, for the balloon mission. One job: the wind (east and north, m/s) at a height.
// A profile is a list of { h, e, n }: height (m), wind blowing TOWARD east (+) and toward north (+). Between rows it is
// straight-line; above the top and below the bottom it holds the end rows. A forecast drops in the same way: turn the
// forecast's levels into rows (fromLevels) and pass them in place of a preset.
//   windAt(profile, h) -> { e, n }
// The presets are TYPICAL mid-latitude (40 to 41 deg N) profiles, rounded, not a forecast and not measured on any day:
// winter has the jet stream near 10 to 12 km; summer has the stratosphere's easterlies above about 22 km.
export const PRESETS = {
  winter: { name: 'Typical winter (40 deg N)', rows: [[0, 6], [2000, 12], [5000, 25], [10000, 45], [12000, 42], [16000, 22], [20000, 10], [25000, 15], [30000, 25]].map(([h, e]) => ({ h, e, n: 0 })) },
  summer: { name: 'Typical summer (40 deg N)', rows: [[0, 4], [2000, 7], [5000, 12], [10000, 22], [12000, 25], [16000, 12], [20000, 2], [25000, -10], [30000, -15]].map(([h, e]) => ({ h, e, n: 0 })) },
  calm: { name: 'Calm', rows: [{ h: 0, e: 0, n: 0 }] },
};
export function windAt(profile, h) {
  const r = profile.rows || profile;
  if (h <= r[0].h) return { e: r[0].e, n: r[0].n };
  for (let i = 0; i < r.length - 1; i++) if (h <= r[i + 1].h) { const t = (h - r[i].h) / (r[i + 1].h - r[i].h); return { e: r[i].e + t * (r[i + 1].e - r[i].e), n: r[i].n + t * (r[i + 1].n - r[i].n) }; }
  const z = r[r.length - 1]; return { e: z.e, n: z.n };
}
// fromLevels(levels): levels as { h m, speed m/s, from deg } (the way forecasts and weather reports give wind: the
// direction it comes FROM, clockwise from north) -> a profile, lowest first
export function fromLevels(levels) {
  const rows = levels.map(({ h, speed, from }) => { const b = from * Math.PI / 180; return { h, e: -speed * Math.sin(b), n: -speed * Math.cos(b) }; });
  return { name: 'Forecast', rows: rows.sort((a, b) => a.h - b.h) };
}
