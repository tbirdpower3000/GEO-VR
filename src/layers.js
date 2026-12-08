// Map layers draped over the terrain (0.7.5). Each entry is one picture made of map tiles that is laid on the relief
// picture in the tile thread. To add another (an aerial photo, say) add one more entry here: its address, the closest
// zoom its tiles go to, how it is laid on ('over' = on top, 'multiply' = darkens) and how strongly, and its credit.
export const LAYERS = {
  // (0.7.6) photos come first so geology can be laid over them. mode 'photo' = drawn solid, then the relief's shading is
  // laid on lightly (shade) so the hills still read. ArcGIS tile addresses go zoom/row/column. maxZ 16 is a guess that has
  // not been checked against the service; it is only a setting.
  imagery: { name: 'Aerial photos', url: (z, x, y) => 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/' + z + '/' + y + '/' + x, maxZ: 16, mode: 'photo', alpha: 1, shade: 0.35,
    credit: 'Photos: USDA, USGS The National Map' },
  // maxZ 14 is a guess that has not been checked against Macrostrat's own tiles; it is only a setting
  geology: { name: 'Geology', url: (z, x, y) => 'https://tiles.macrostrat.org/carto/' + z + '/' + x + '/' + y + '.png', maxZ: 14, mode: 'over', alpha: 0.6,
    credit: 'Geology: Macrostrat (CC BY 4.0) and the maps it draws on' },
  // (0.10.4) the Planetary Modeling Atlas's gravity and geoid, not fetched, but drawn in the tile thread (an 'atlas:'
  // address). (0.10.8) From the finer grids (assets/earth/gravity10.bin, geoid10.bin): one value every sixth of a degree,
  // about 18 km apart (the globe's half-degree grids.bin if they cannot load), so over a place broad features show: a colour wash (laid on by multiplying, so where the value is near nothing the relief shows as it is) and a contour line every step. span: the
  // value that takes the strongest colour; step: the contour spacing. local: nothing to fetch or save for offline use.
  gravity: { name: 'Gravity (atlas)', url: (z, x, y) => 'atlas:fa/' + z + '/' + x + '/' + y, maxZ: 11, mode: 'multiply', alpha: 0.85, local: true, grid: 'fa', unit: 'mGal', span: 60, step: 5,
    credit: 'Gravity: EIGEN-6C4 gravity disturbance at 10 km up (GFZ Potsdam, CC BY 4.0), via Fatiando a Terra; one value every sixth of a degree' },
  geoid: { name: 'Geoid (atlas)', url: (z, x, y) => 'atlas:geo/' + z + '/' + x + '/' + y, maxZ: 11, mode: 'multiply', alpha: 0.85, local: true, grid: 'geo', unit: 'm', span: 60, step: 0.5,
    credit: 'Geoid: EIGEN-6C4 geoid height (GFZ Potsdam, CC BY 4.0), via Fatiando a Terra; one value every sixth of a degree' },
};
// a frame's edges in degrees [west, south, east, north] (frame: { z, x0, y0, n })
export function frameBounds(fr) { const k = 2 ** fr.z, lon = (x) => (x / k) * 360 - 180, lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / k))) * 180) / Math.PI;
  return [lon(fr.x0), lat(fr.y0 + fr.n), lon(fr.x0 + fr.n), lat(fr.y0)]; }
// The tiles one layer needs for a place. frame: { z, x0, y0, n } is the place's corner tile at zoom z and n tiles across.
// zWant: the zoom wanted (one finer than the place, so the map is a little sharper than the relief). It is held to the
// layer's own finest zoom and lowered until at most 64 tiles are needed. When the zoom is coarser than the place, one
// map tile covers several of the place's and is cropped by where it is drawn. Returns { zt, S, tiles: [[address,
// left, top, width, height]...] } in pixels of a square picture S across (S = tiles across x 256, at most 2048).
export function drapePlan(L, frame, zWant) {
  let zt = Math.min(zWant, L.maxZ), r;
  for (;;) { const f = 2 ** (zt - frame.z), fx = frame.x0 * f, fy = frame.y0 * f, fw = frame.n * f;
    const a = Math.floor(fx), b = Math.floor(fy), c = Math.ceil(fx + fw - 1e-9), d = Math.ceil(fy + fw - 1e-9);
    if ((c - a) * (d - b) <= 64 || zt <= 0) { r = { f, fx, fy, fw, a, b, c, d }; break; } zt--; }
  const S = Math.max(64, Math.min(2048, Math.round(r.fw * 256))), k = S / r.fw, tiles = [];
  for (let y = r.b; y < r.d; y++) for (let x = r.a; x < r.c; x++) tiles.push([L.url(zt, x, y), (x - r.fx) * k, (y - r.fy) * k, k, k]);
  return { zt, S, tiles };
}
// the drape a job carries, for every layer that is on: [{ tiles, S, mode, alpha }]
export function drapeFor(on, frame, zWant) {
  const out = []; for (const [id, L] of Object.entries(LAYERS)) if (on[id]) { const p = drapePlan(L, frame, zWant); out.push({ id, tiles: p.tiles, S: p.S, mode: L.mode, alpha: L.alpha, shade: L.shade || 0, ...(L.local ? { grid: L.grid, span: L.span, step: L.step, bounds: frameBounds(frame) } : {}) }); }
  return out;
}
