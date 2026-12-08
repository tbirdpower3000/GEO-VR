// (0.10.1) Where every piece of data in GEO-VR comes from, how accurate it is, and where to correct it.
// Brian, 8 Dec 2026: "When adding data to any interactive tool, include a disclaimer that says where the data came from
// and how accurate it is, and add an edit link so the user can correct it against the primary source." (CORRECTIONS.md
// C8; tests/corrections.test.cjs checks that every layer and readout has an entry here with all of these filled in.)
// Each entry:
//   name      what the person sees it called
//   shows     where it shows in GEO-VR
//   from      who makes the data, and the service it is read from
//   licence   its licence or credit line
//   short     the accuracy in a few words, for the headset's card
//   accuracy  an honest, plain figure: how far off it can be, and how old
//   fix       { url, label } the best real route to correct it at the source; url(lat, lon) for one that opens at a
//             spot. Where there is no public way to correct it, fix is { none: 'why, and the nearest thing' }.
//   about     a page that describes the data (its licence or its documentation)
// The headset shows name, accuracy and the fix route's label (the Tools ring, LB, then Sources); the phone shows it all,
// with the links (Settings, Data sources). Each address was checked on 8 Dec 2026 where the checker could reach it, and
// scripts/check-sources.cjs opens them all from GitHub's checks (the cloud machine that wrote this could not reach most).
// The spot an edit link opens at is worked out on the phone when the list is shown; it is never saved or sent anywhere
// but to the page the person opens.
const r4 = (v) => (Math.round(v * 1e4) / 1e4).toFixed(4);
export const SOURCES = [
  { id: 'terrain', short: '~10 m apart in the US, ~30 m elsewhere; a few m up and down', name: 'Ground shape (heights)', shows: 'the terrain at every place, on the table and standing',
    from: 'Terrain Tiles on AWS (Mapzen/Tilezen, the "terrarium" set): in the US from USGS 3DEP, elsewhere mostly SRTM and other national elevation models',
    licence: 'Open data; credit: Mapzen, USGS 3DEP, NASA SRTM and the other sources Tilezen lists',
    accuracy: 'Heights every ~10 m in the US, ~30 m in most other places; usually within a few metres up and down in the US, often 5 to 15 m elsewhere. Built from surveys of different years; steep cliffs and narrow canyons are smoothed.',
    fix: { url: 'https://github.com/tilezen/joerd/issues', label: 'Report bad heights to Tilezen (its issue list); the tiles are a fixed copy, so a fix may not come' },
    about: 'https://registry.opendata.aws/terrain-tiles/' },
  { id: 'detail', short: 'Lidar: every 1 to 3 m, about 10 to 20 cm up and down', name: 'Detail patch (USGS lidar map)', shows: 'the sharper ground round a spot after X (Build detail)',
    from: 'USGS 3D Elevation Program (3DEP), the best heights it has for the spot (lidar in most of the US)',
    licence: 'Public domain (US Government); credit: U.S. Geological Survey',
    accuracy: 'Where lidar exists: heights every 1 to 3 m, usually within about 10 to 20 cm up and down on open ground (worse under thick trees). Elsewhere it falls back to the 10 m map. Each area was flown in a different year.',
    fix: { url: 'https://www.usgs.gov/faqs/i-found-error-a-map-how-can-i-report-it-and-when-will-you-fix-it', label: 'Report it to USGS (tnm_help@usgs.gov)' },
    about: 'https://www.usgs.gov/3d-elevation-program' },
  { id: 'imagery', short: '~1 m a pixel, within ~5 m; often a few years old', layer: 'imagery', name: 'Aerial photos', shows: 'Map layers: Photos, laid on the ground (US only)',
    from: 'USGS The National Map, the USGSImageryOnly basemap (mostly USDA NAIP photos)',
    licence: 'Public domain (US Government); credit: USDA, USGS The National Map',
    accuracy: 'About 1 m a pixel (finer in places); a spot is usually within about 5 m of where it really is. Taken in summer, often a few years ago, so new buildings, roads or slides may be missing.',
    fix: { url: 'https://www.usgs.gov/faqs/i-found-error-a-map-how-can-i-report-it-and-when-will-you-fix-it', label: 'Report it to USGS (tnm_help@usgs.gov)' },
    about: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer' },
  { id: 'geology', short: "Edges 10s to 100s of m off, by the map's scale", layer: 'geology', name: 'Geology map and rock names', shows: 'Map layers: Geology on the ground, the rock name at a spot',
    from: 'Macrostrat (University of Wisconsin-Madison), which joins hundreds of published geological maps',
    licence: 'CC BY 4.0; credit: Macrostrat and the maps it draws on',
    accuracy: 'As good as the map it came from: at 1:24,000 a boundary can be about 10 to 20 m off, at 1:500,000 or coarser, hundreds of metres or more. Rock names and ages are the map\'s own, often decades old; a unit can hold several kinds of rock.',
    fix: { url: 'https://github.com/UW-Macrostrat/macrostrat/issues', label: 'Report to Macrostrat (its issue list)' },
    about: 'https://macrostrat.org/' },
  { id: 'column', short: 'An area summary: depths off by 10s to 100s of m', name: 'Rock column under the ground', shows: 'Tools: Under the ground (the walls of the hole)',
    from: 'Macrostrat\'s rock columns (the units under a spot, with their thicknesses)',
    licence: 'CC BY 4.0; credit: Macrostrat',
    accuracy: 'A summary for a whole area, not a drill hole at your spot: each layer is drawn at the middle of its least and greatest thickness, so depths can be off by tens to hundreds of metres. Below the deepest unit nothing is mapped. Leaning layers come from your own scan and are a guess.',
    fix: { url: 'https://github.com/UW-Macrostrat/macrostrat/issues', label: 'Report to Macrostrat (its issue list)' },
    about: 'https://macrostrat.org/' },
  { id: 'quakes', short: 'Within 1 to 5 km across; depth less sure; newest revised', layer: 'quakes', name: 'Earthquakes', shows: 'Map layers: Earthquakes (rings on the map, dots at depth), and the card when you pick one',
    from: 'USGS Earthquake Hazards Program, the ComCat catalogue (last 30 days, magnitude 1.5 and up)',
    licence: 'Public domain (US Government); credit: U.S. Geological Survey',
    accuracy: 'Where an earthquake started is usually right to within 1 to 5 km across, and depth less well than that; magnitudes to within about 0.1 to 0.3. The newest ones are computer-made and are revised by USGS in the hours and days after.',
    fix: { url: 'https://earthquake.usgs.gov/contactus/', label: 'Contact the USGS earthquake team' },
    about: 'https://earthquake.usgs.gov/data/comcat/' },
  { id: 'weather', short: 'Nearest station, can be km away and up to 1 h old', name: 'Weather and alerts', shows: 'the weather tile at your feet, and alert cards',
    from: 'US National Weather Service (api.weather.gov): alerts in force at the spot, and the latest reading of the nearest station',
    licence: 'Public domain (US Government); credit: NOAA National Weather Service',
    accuracy: 'Alerts are the official ones. The reading is from the nearest station, which can be many kilometres away and lower or higher than you, and up to about an hour old. US only.',
    fix: { url: 'https://github.com/weather-gov/api/discussions', label: 'Tell the weather service\'s data team (its forum)' },
    about: 'https://www.weather.gov/documentation/services-web-api' },
  { id: 'peaks', short: 'Volunteer map: usually within 10s of m', name: 'Peak names', shows: 'the names over the hills when you stand at full size',
    from: 'OpenStreetMap (named peaks and volcanoes, read through the Overpass service)',
    licence: 'ODbL; credit: (c) OpenStreetMap contributors',
    accuracy: 'Added by volunteers: a peak is usually within tens of metres of the right spot, and its height comes from many sources, some old. Names can be missing or wrong.',
    fix: { url: (lat, lon) => 'https://www.openstreetmap.org/edit#map=16/' + r4(lat) + '/' + r4(lon), label: 'Edit it on OpenStreetMap (opens at the place)' },
    about: 'https://www.openstreetmap.org/copyright' },
  { id: 'buildings', short: 'Outlines within a few m; some heights guessed', layer: 'city', name: 'Buildings (Cesium OSM Buildings)', shows: 'Map layers: Buildings and city 3D, Buildings',
    from: 'Cesium OSM Buildings, made from OpenStreetMap, served by Cesium ion with your own key',
    licence: 'ODbL; credit: (c) OpenStreetMap contributors, Cesium',
    accuracy: 'Outlines drawn by volunteers, usually within a few metres. Where a building\'s height or floors were never entered, its height is a guess.',
    fix: { url: (lat, lon) => 'https://www.openstreetmap.org/edit#map=18/' + r4(lat) + '/' + r4(lon), label: 'Edit it on OpenStreetMap (opens at the place)' },
    about: 'https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/' },
  { id: 'google3d', short: 'Photo mesh, within a few m; mixed dates', layer: 'city', name: 'Google 3D cities', shows: 'Map layers: Buildings and city 3D, Google 3D',
    from: 'Google Photorealistic 3D Tiles (Map Tiles API), with your own key',
    licence: 'Google\'s terms; credit: Google and its data providers (shown as Google asks)',
    accuracy: 'A mesh made from aerial photos: usually right to within a few metres, softer on trees and thin things. Photos of different years.',
    fix: { none: 'No public edit route for the 3D mesh. Google Maps\' own "Send feedback" is the nearest thing.' },
    about: 'https://developers.google.com/maps/documentation/tile/3d-tiles-overview' },
  { id: 'north', short: 'Within ~0.5 degree; iron nearby can throw the compass off', name: 'True north (compass correction)', shows: 'the compass band and which way the view faces',
    from: 'NOAA/BGS World Magnetic Model 2025, worked out on the phone',
    licence: 'Public domain; credit: NOAA NCEI and the British Geological Survey',
    accuracy: 'Usually right to within about half a degree; near iron, power lines or magnetic rock the phone\'s compass itself can be off by many degrees.',
    fix: { url: 'https://www.ncei.noaa.gov/products/world-magnetic-model', label: 'NOAA\'s page for the model (with its contact)' },
    about: 'https://www.ncei.noaa.gov/products/world-magnetic-model' },
  { id: 'notes', short: 'Your GPS: usually 5 to 10 m', name: 'Your field notes', shows: 'the pins and notes you drop (Tools: Field note)',
    from: 'You: your words or voice, at the phone\'s GPS spot',
    licence: 'Yours; kept on this phone only',
    accuracy: 'As good as the phone\'s GPS when you dropped it: usually 5 to 10 m in the open, worse under trees or cliffs.',
    fix: { own: 'Change or delete it on the start page, under Field notes.' },
    about: '' },
  { id: 'scans', short: '1 to 2 cm close up; placed by GPS (5 to 10 m)', name: 'Your LiDAR scans', shows: 'Tools: LiDAR scan, and Saved scans on the start page (iPhone app)',
    from: 'You: the iPhone\'s own LiDAR and camera',
    licence: 'Yours; kept on this phone only',
    accuracy: 'Shapes to within about 1 to 2 cm close up, worse past about 5 m; placed on the map by GPS (5 to 10 m).',
    fix: { own: 'Scan again, or delete it under Saved scans.' },
    about: '' },
  // (0.10.2) the Earth globe (src/globe.js): the Planetary Modeling Atlas's Earth pack, redrawn by scripts/earth-pack.py
  { id: 'globe-maps', short: 'About 20 km a pixel; pictures, not a map', name: 'Globe pictures (colour, clouds, night lights)', shows: 'the Earth globe: Colour, Clouds and Night lights (X changes the map)',
    from: 'Celestia Content\'s Earth pictures (made from NASA Blue Marble Next Generation, the Mappamondo map and Natural Earth II), by way of the Planetary Modeling Atlas',
    licence: 'Credit: Celestia Project, NASA Earth Observatory. The licence of the Celestia pictures has not been checked yet: see their repository before sharing them further',
    accuracy: 'About 20 km a pixel at the equator (2048 across). The colour is a cloud-free picture put together from many days; the clouds are one moment, not today\'s weather; the night lights are made brighter so they show in the viewer.',
    fix: { url: 'https://github.com/CelestiaProject/CelestiaContent/issues', label: 'Report a wrong picture to the Celestia Project (its issue list)' },
    about: 'https://github.com/CelestiaProject/CelestiaContent' },
  { id: 'globe-data', short: 'Every half degree (~55 km): big shapes only', name: 'Globe relief, gravity and geoid', shows: 'the Earth globe: Relief, Gravity and Geoid, and the height or value under the ring',
    from: 'ETOPO1 heights (NOAA) and the EIGEN-6C4 gravity field and geoid (GFZ Potsdam), from Fatiando a Terra\'s 10-minute grids, by way of the Planetary Modeling Atlas',
    licence: 'ETOPO1: public domain (NOAA); EIGEN-6C4: CC BY 4.0 (Förste et al. 2014); grids: Fatiando a Terra (CC BY 4.0)',
    accuracy: 'One value every half degree, about 55 km apart at the equator: each is an average of a wide square, so peaks and trenches read far lower than they are (at Mount St. Helens the grid says about 900 m, not 2,549 m). Gravity is good to a few mGal and the geoid to a few tens of centimetres at that spacing.',
    fix: { url: 'https://github.com/fatiando-data/earth-topography-10arcmin/issues', label: 'Report it to Fatiando a Terra (the grids\' issue list); the heights come from NOAA\'s ETOPO' },
    about: 'https://www.ncei.noaa.gov/products/etopo-global-relief-model' },
  { id: 'globe-places', short: 'Places within ~1 km; the list may miss some', name: 'Globe places (craters, launch sites)', shows: 'the Earth globe: the dots, and the name under the ring',
    from: 'The Planetary Modeling Atlas\'s list: impact craters from Wikipedia\'s list of impact structures (after the Earth Impact Database), launch sites and named features',
    licence: 'Crater list: Wikipedia, CC BY-SA 4.0; Earth Impact Database, PASSC, University of New Brunswick',
    accuracy: 'Each place is rounded to 0.01 degree, about 1 km. Crater centres and ages are as the list gives them; new or disputed craters may be missing.',
    fix: { url: 'https://en.wikipedia.org/wiki/List_of_impact_structures_on_Earth', label: 'Correct a crater on Wikipedia\'s list (anyone can edit it)' },
    about: 'https://en.wikipedia.org/wiki/Earth_Impact_Database' },
];
// the sources in use now. on: the layers switched on ({ imagery, geology, quakes, city }), city: 'osm' | 'google' |
// 'google-ion' | 'scans', plus what the view is showing ({ standing, under, notes, scans }).
export function sourcesInUse(on = {}, now = {}) {
  return SOURCES.filter((s) => {
    if (s.id === 'terrain' || s.id === 'north') return true;
    if (s.id === 'buildings') return !!on.city && now.city !== 'google' && now.city !== 'google-ion' && now.city !== 'scans';
    if (s.id === 'google3d') return !!on.city && (now.city === 'google' || now.city === 'google-ion');
    if (s.layer) return !!on[s.layer];
    if (s.id === 'column') return !!now.under; if (s.id === 'peaks') return !!now.standing; if (s.id === 'detail') return !!now.detail;
    if (/^globe-/.test(s.id)) return !!now.globe;
    if (s.id === 'weather') return !!now.weather; if (s.id === 'notes') return !!now.notes; if (s.id === 'scans') return !!now.scans;
    return false; });
}
// the correction route of a source as words and an address (address '' where there is none). at: { lat, lon } or null.
export function fixOf(s, at) {
  const f = s.fix || {};
  if (f.none) return { label: 'No public edit route', why: f.none, url: '' };
  if (f.own) return { label: 'Your own data', why: f.own, url: '' };
  const url = typeof f.url === 'function' ? (at ? f.url(at.lat, at.lon) : f.url(0, 0).replace(/#map=.*$/, '')) : f.url;
  return { label: f.label, why: '', url };
}
