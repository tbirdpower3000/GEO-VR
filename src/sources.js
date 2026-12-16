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
  { id: 'geology', short: "Edges 10s to 100s of m off, by the map's scale", layer: 'geology', name: 'Geology map and rock names', shows: 'Map layers: Geology on the ground, the rock name at a spot, and Tools: What rock (the card under the ring)',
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
  { id: 'quakes', short: 'Within 1 to 5 km across; depth less sure; newest revised', layer: 'quakes', name: 'Earthquakes', shows: 'Map layers: Earthquakes (rings on the map, dots at depth), and the card when you pick one; in the Swift view (app 9), dots over where they started',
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
  { id: 'peaks', short: 'Volunteer map: usually within 10s of m', name: 'Peak names', shows: 'the names over the hills when you stand at full size (in the web view and the Swift view)',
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
  { id: 'compare', short: 'Shows changes over ~20 to 30 cm; since the lidar flight', name: 'Scan and compare (what changed)', shows: 'Tools: Compare, on a LiDAR scan on the table (iPhone app, US)',
    from: 'Your LiDAR scan, lined up on the USGS 3D Elevation Program (3DEP) lidar heights of a 40 m square round you; when and how well that area was flown from the USGS lidar index (WESM)',
    licence: 'Your scan is yours, kept on this phone; the lidar heights are public domain (US Government); credit: U.S. Geological Survey',
    accuracy: 'Only changes bigger than what the two can tell apart are coloured, worked out each time: the phone\'s LiDAR (about 2 cm within 5 m), the USGS lidar (about 10 cm on open ground, its quality level\'s figure; worse under trees and on steep rock) and how well the scan lined up. Usually 20 to 30 cm. The lidar is often several years old, so a change can be from any time since it was flown. It is the bare ground: plants always stand above it, so green above the ground is left out. Where most of a scan changed, the lining up can be fooled.',
    fix: { url: 'https://www.usgs.gov/faqs/i-found-error-a-map-how-can-i-report-it-and-when-will-you-fix-it', label: 'Report a lidar map error to USGS (tnm_help@usgs.gov); for your scan, scan again' },
    about: 'https://www.usgs.gov/3d-elevation-program' },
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
  // (8 Dec) jet flight's plane: the F-104 model and the figures that set how it flies (assets/models/f104.json, docs/AIRCRAFT.md)
  { id: 'aircraft', short: 'Size within ~2%; speeds and climb: sources differ by 10 to 25%', name: 'Jet flight: the F-104 and its figures', shows: 'Tools: Jet flight, the plane you fly behind and how fast it goes, climbs and stalls',
    from: 'Size: the Smithsonian\'s record of the ex-NASA F-104A; speed, climb, ceiling, weights and thrust: This Day in Aviation and the Federation of American Scientists (each figure names its own in assets/models/f104.json). The shape is GEO-VR\'s own true-size model, made from code in Blender (scripts/blender/f104.py)',
    licence: 'Figures are facts quoted from the sources named; the model is GEO-VR\'s own, with no markings',
    accuracy: 'The size is within about 2%. Top speed (Mach 2 high up), climb and ceiling differ between sources by 10 to 25%; the stall speed has one source only. Roll and turn rates are not published: those are game choices, said as such.',
    fix: { url: 'https://github.com/tbirdpower3000/GEO-VR/blob/main/assets/models/f104.json', label: 'Correct a figure in GEO-VR\'s F-104 spec; each figure links its own source' },
    about: 'https://airandspace.si.edu/collection-objects/lockheed-f-104a-starfighter/nasm_A19761017000' },
  // (0.10.2) the Earth globe (Tools: Earth globe), from the Planetary Modeling Atlas's Earth pack (assets/earth/SOURCES.md)
  { id: 'globe-colour', globe: ['colour', 'clouds', 'night'], short: 'A world picture ~20 km a pixel; clouds and lights not live', name: 'Globe pictures (colour, clouds, night lights)', shows: 'Tools: Earth globe, the Colour, Clouds and Night lights maps',
    from: 'Celestia Content\'s Earth textures (the Mappamondo mosaic with Natural Earth II, and NASA Blue Marble Next Generation clouds and night lights), through the Planetary Modeling Atlas',
    licence: 'Not yet confirmed: Celestia Content gives its own terms per file; the NASA parts are public domain. Credit: Celestia, NASA, Tom Patterson (Natural Earth)',
    accuracy: 'Drawn 2048 pixels round the world, so one pixel is about 20 km. The clouds are one typical day, not today\'s weather; the night lights are from around 2012 and brightened to read in the viewer.',
    fix: { none: 'No edit route: these are fixed pictures. The nearest thing is Celestia Content\'s issue list.' },
    about: 'https://github.com/CelestiaProject/CelestiaContent' },
  { id: 'globe-relief', globe: ['relief'], short: 'ETOPO1, kept every half degree (~55 km)', name: 'Globe relief (land and sea floor)', shows: 'Tools: Earth globe, the Relief map and the height under the ring',
    from: 'NOAA ETOPO1 (Amante and Eakins, 2009), the 10-minute copy from Fatiando a Terra, through the Planetary Modeling Atlas',
    licence: 'Public domain (NOAA); credit: Amante and Eakins (2009), Fatiando a Terra',
    accuracy: 'Kept as one height every half degree (about 55 km), so a mountain or trench reads as a broad bump. The sea floor away from ship surveys is worked out from satellites and can be off by hundreds of metres.',
    fix: { url: 'https://github.com/fatiando-data/earth-topography-10arcmin/issues', label: 'Report to Fatiando a Terra (its issue list)' },
    about: 'https://github.com/fatiando-data/earth-topography-10arcmin' },
  { id: 'globe-gravity', globe: ['gravity'], short: 'EIGEN-6C4 at 10 km up; ring value every sixth of a degree', name: 'Globe gravity', shows: 'Tools: Earth globe, the Gravity map and its value under the ring',
    from: 'EIGEN-6C4 gravity model (Forste et al., 2014) at 10 km up, minus WGS84 normal gravity (Boule), from Fatiando a Terra, through the Planetary Modeling Atlas',
    licence: 'Open (GFZ, CC BY 4.0 as published by Fatiando a Terra); credit: Forste et al. (2014), Fatiando a Terra',
    accuracy: 'A smooth model. The map on the globe is kept every half degree (about 55 km); the value under the ring comes from the finer grid, every sixth of a degree (about 18 km), the same the ground uses. Either way it shows big highs and lows, not anything under a single hill. Read to within a few mGal.',
    fix: { url: 'https://github.com/fatiando-data/earth-gravity-10arcmin/issues', label: 'Report to Fatiando a Terra (its issue list)' },
    about: 'https://github.com/fatiando-data/earth-gravity-10arcmin' },
  { id: 'globe-geoid', globe: ['geoid'], short: 'EIGEN-6C4 geoid; ring value every sixth of a degree', name: 'Globe geoid (sea level shape)', shows: 'Tools: Earth globe, the Geoid map and its value under the ring',
    from: 'EIGEN-6C4 geoid height above the WGS84 ellipsoid, from Fatiando a Terra, through the Planetary Modeling Atlas',
    licence: 'Open (GFZ, CC BY 4.0 as published by Fatiando a Terra); credit: Forste et al. (2014), Fatiando a Terra',
    accuracy: 'The map on the globe is kept every half degree (about 55 km); the value under the ring comes from the finer grid, every sixth of a degree (about 18 km), kept to 10 cm. Within a few tens of centimetres of the full model in most places.',
    fix: { url: 'https://github.com/fatiando-data/earth-geoid-10arcmin/issues', label: 'Report to Fatiando a Terra (its issue list)' },
    about: 'https://github.com/fatiando-data/earth-geoid-10arcmin' },
  { id: 'globe-craters', globe: ['*'], short: 'Spots rounded to ~1 km; some sizes and ages disputed', name: 'Globe impact craters', shows: 'Tools: Earth globe, the crater names under the ring',
    from: 'Wikipedia\'s List of impact structures on Earth, after the Earth Impact Database (University of New Brunswick), through the Planetary Modeling Atlas',
    licence: 'CC BY-SA 4.0 (Wikipedia); credit: Wikipedia contributors, Earth Impact Database',
    accuracy: 'Spots rounded to 0.01 degree (about 1 km). Some structures are still argued over, and their sizes and ages are best guesses.',
    fix: { url: 'https://en.wikipedia.org/wiki/List_of_impact_structures_on_Earth', label: 'Edit the Wikipedia list (Edit at the top)' },
    about: '' }, /* (the Earth Impact Database's own site, passc.net, is http only) */
  { id: 'globe-places', globe: ['*'], short: 'Hand-picked list; spots rounded to ~1 km', name: 'Globe launch sites and features', shows: 'Tools: Earth globe, the launch sites, landing zones and named features under the ring',
    from: 'The Planetary Modeling Atlas\'s own list (your project, planetary-atlas-v15mk2)',
    licence: 'Your project\'s own list; the facts are from public records',
    accuracy: 'Spots rounded to 0.01 degree (about 1 km); the notes are short summaries, not checked against each agency.',
    fix: { url: 'https://github.com/tbirdpower3000/planetary-atlas-v15mk2', label: 'Change it in the atlas (your project, earth.json)' },
    about: 'https://github.com/tbirdpower3000/planetary-atlas-v15mk2' },
  // (0.10.4; finer grids 0.10.8) the atlas's gravity and geoid laid on the ground (src/layers.js: gravity, geoid)
  { id: 'atlas-gravity', layer: 'gravity', short: 'Every sixth of a degree (~18 km); a few mGal', name: 'Gravity (atlas)', shows: 'Map layers: Gravity (atlas), on the ground; Tools: Gravity map',
    from: 'The EIGEN-6C4 gravity field (GFZ Potsdam), as Fatiando a Terra\'s 10-arc-minute grid of gravity at 10 km above the ellipsoid (release v1, doi 10.5281/zenodo.5882207), less WGS84 normal gravity (Boule): the gravity disturbance, the same quantity as the Earth globe\'s',
    licence: 'EIGEN-6C4: CC BY 4.0 (Förste et al. 2014, doi 10.5880/icgem.2015.1); grid: Fatiando a Terra, CC BY 4.0',
    accuracy: 'One value every sixth of a degree, about 18 km apart, smoothed between, and worked out 10 km up, so it is smoother than at the ground: over a place 20 to 30 km across it shows features tens of km wide, not single hills. The model itself is good to a few mGal at that spacing.',
    fix: { url: 'https://github.com/fatiando-data/earth-gravity-10arcmin/issues', label: 'Report it to Fatiando a Terra (the grid\'s issue list); the field is GFZ\'s EIGEN-6C4' },
    about: 'https://github.com/fatiando-data/earth-gravity-10arcmin' },
  { id: 'atlas-geoid', layer: 'geoid', short: 'Every sixth of a degree (~18 km); kept to 10 cm', name: 'Geoid (atlas)', shows: 'Map layers: Geoid (atlas), on the ground; Tools: Gravity map',
    from: 'The EIGEN-6C4 geoid (GFZ Potsdam), as Fatiando a Terra\'s 10-arc-minute grid (release v1, doi 10.5281/zenodo.5882205)',
    licence: 'EIGEN-6C4: CC BY 4.0 (Förste et al. 2014, doi 10.5880/icgem.2015.1); grid: Fatiando a Terra, CC BY 4.0',
    accuracy: 'One value every sixth of a degree, about 18 km apart, smoothed between; the grid keeps the height to 10 cm, and the model is good to a few tens of centimetres in most places.',
    fix: { url: 'https://github.com/fatiando-data/earth-geoid-10arcmin/issues', label: 'Report it to Fatiando a Terra (the grid\'s issue list); the model is GFZ\'s EIGEN-6C4' },
    about: 'https://github.com/fatiando-data/earth-geoid-10arcmin' },
  // (0.10.5) the sharper globe: NASA's Blue Marble map tiles laid on the patch in front of you as it zooms in (src/globe.js)
  { id: 'globe-tiles', globe: ['colour', 'relief'], short: 'Down to ~610 m a pixel; a 2004 cloud-free picture', name: 'Globe close-up pictures (NASA Blue Marble)', shows: 'the Earth globe zoomed in, Colour or Relief map: the sharper patch in front of you',
    from: 'NASA Blue Marble: Shaded Relief and Bathymetry (MODIS), served by NASA GIBS (Global Imagery Browse Services) as web-mercator tiles, zoom 0 to 8',
    licence: 'NASA imagery: no copyright restrictions; credit: NASA Earth Observatory, NASA GIBS',
    accuracy: 'At the finest (zoom 8) one pixel is about 610 m at the equator, finer towards the poles; nothing past 85 degrees north or south. A cloud-free picture put together from MODIS images of the early 2000s, so newer changes (lakes, ice, cities) are not in it; the shading is drawn from a height model, not a photo.',
    fix: { url: 'https://forum.earthdata.nasa.gov/', label: 'Report a problem to NASA Earthdata (its user forum, which covers GIBS)' },
    about: 'https://nasa-gibs.github.io/gibs-api-docs/' },
  // (0.10.7) past NASA's finest zoom: hill shading and a slight lift from the terrain's own elevation tiles (src/globe.js)
  { id: 'globe-shading', globe: ['colour', 'relief'], short: 'Heights ~2.4 km to ~40 m apart as you zoom; the colour stays at ~610 m', name: 'Globe close-up shading and lift (elevation tiles)', shows: 'the Earth globe zoomed in past about 6 times, Colour or Relief map: the hill shading and the raised ground in front of you',
    from: 'Terrain Tiles on AWS (Mapzen/Tilezen, the "terrarium" set, zoom 6 to 12), the same set the terrain uses: in the US from USGS 3DEP, elsewhere mostly SRTM; the colour under it is NASA\'s zoom-8 Blue Marble tile, stretched',
    licence: 'Open data; credit: Mapzen, USGS 3DEP, NASA SRTM and the other sources Tilezen lists',
    accuracy: 'The shading and lift come from heights about 2.4 km apart at zoom 6 down to about 40 m at zoom 12 (less towards the poles), lit from the north-west with the slopes steepened (up to about 4 times at zoom 9) so the shape reads; the lift is three times the true height, and the sea is kept flat. The colour does not get sharper past zoom 8 (about 610 m a pixel): only the shape of the ground does.',
    fix: { url: 'https://github.com/tilezen/joerd/issues', label: 'Report bad heights to Tilezen (its issue list); the tiles are a fixed copy, so a fix may not come' },
    about: 'https://registry.opendata.aws/terrain-tiles/' },
  // the Moon globe, from the Planetary Modeling Atlas's Moon pack (assets/moon/SOURCES.md; scripts/moon-pack.py)
  { id: 'moon-colour', globe: ['colour'], short: 'LRO camera colour picture ~5 km a pixel; colour enhanced', name: 'Moon globe picture (colour)', shows: 'Tools: Moon globe, the Colour map',
    from: 'NASA\'s LRO Wide Angle Camera colour mosaic (NASA SVS CGI Moon Kit), through the Planetary Modeling Atlas',
    licence: 'NASA, public domain; credit: NASA/GSFC/Arizona State University, NASA SVS',
    accuracy: 'Drawn 2048 pixels round the Moon, so one pixel is about 5 km. The colour is enhanced to show iron-rich dark maria and bright highlands; it is not the Moon\'s true colour.',
    fix: { none: 'No edit route: this is a fixed picture. The nearest thing is NASA SVS\'s own page for it.' },
    about: 'https://svs.gsfc.nasa.gov/4720' },
  { id: 'moon-relief', globe: ['relief'], short: 'LOLA heights kept every half degree (~15 km)', name: 'Moon globe relief (heights)', shows: 'Tools: Moon globe, the Relief map and the height under the ring',
    from: 'Wieczorek (2015), LOLA shape MoonTopo2600p (heights above a 1737.151 km sphere), the 10-minute copy from Fatiando a Terra, through the Planetary Modeling Atlas',
    licence: 'CC BY 4.0 as published by Fatiando a Terra (the LOLA laser data is NASA, public domain); credit: Wieczorek (2015), Fatiando a Terra',
    accuracy: 'Kept as one height every half degree (about 15 km on the Moon), so a crater or mountain reads as a broad bump. The picture is grey, low ground darker, with hill shading from the north-west.',
    fix: { url: 'https://github.com/fatiando-data/moon-topography-10arcmin/issues', label: 'Report to Fatiando a Terra (its issue list)' },
    about: 'https://github.com/fatiando-data/moon-topography-10arcmin' },
  { id: 'moon-sites', globe: ['*'], short: 'Landers, crashes and basins; spots rounded to ~300 m', name: 'Moon globe landing sites and features', shows: 'Tools: Moon globe, the landing and crash sites (crewed, robotic, impactors, planned) and named basins under the ring',
    from: 'Wikipedia\'s List of artificial objects on the Moon, through the Planetary Modeling Atlas\'s own list (your project, planetary-atlas-v15mk2)',
    licence: 'CC BY-SA 4.0 (Wikipedia); credit: Wikipedia contributors; the list itself is your project\'s',
    accuracy: 'Spots rounded to 0.01 degree (about 300 m on the Moon); the notes are short summaries, not checked against each agency. Some crash spots are only known to a few hundred metres or worse.',
    fix: { url: 'https://en.wikipedia.org/wiki/List_of_artificial_objects_on_the_Moon', label: 'Edit the Wikipedia list (Edit at the top)' },
    about: 'https://github.com/tbirdpower3000/planetary-atlas-v15mk2' },
  // (0.11.2) deep time (Tools: Deep time): the spot millions of years ago (src/deeptime.js, src/view/deep-time.js)
  { id: 'deep-rock', short: 'Sea or land from the rock laid down then; an area summary', name: 'Deep time: sea or land then', shows: 'Tools: Deep time, the card\'s "This spot" line, the rock from then, and the sea drawn over the ground',
    from: 'Macrostrat\'s rock columns (the units under a spot, their ages and the setting each was laid down in, such as "shallow subtidal" or "eolian")',
    licence: 'CC BY 4.0; credit: Macrostrat',
    accuracy: 'A summary for a whole area, mostly North America: it says what rock of that age is known under the area and the setting it formed in, not a survey of the spot. Ages are usually right to within a few million years. Where no rock of that age is left, it says so rather than guess. Where a rock has no setting given, sea or land is guessed from the rock type and marked "probably". The sea is drawn over today\'s ground as a sketch: shallow 40 m, deep 400 m, round figures, not measured, and the ground of then was a different shape.',
    fix: { url: 'https://github.com/UW-Macrostrat/macrostrat/issues', label: 'Report to Macrostrat (its issue list)' },
    about: 'https://macrostrat.org/' },
  { id: 'deep-plates', short: 'Plate model: hundreds of km off, more the further back', name: 'Deep time: where the spot was, and the coastlines', shows: 'Tools: Deep time, the "Where it was" line and the small map of that time',
    from: 'GPlates Web Service (EarthByte, University of Sydney), with the PALEOMAP plate model and coastlines (C. R. Scotese, PALEOMAP Project); the spot is sent rounded to 0.1 degree',
    licence: 'Not yet confirmed: the GPlates software is open source (GPL), but the web service\'s and the PALEOMAP model\'s own terms could not be read when this was written. Credit: GPlates, EarthByte, C. R. Scotese (PALEOMAP Project)',
    accuracy: 'A model of how the plates moved, one of several that disagree: positions can be off by hundreds of kilometres, more before about 200 million years ago, and the older coastlines are best guesses drawn from rocks and fossils. Where a spot\'s plate is not in the model at that time, no place is shown.',
    fix: { url: 'https://github.com/GPlates/gplates-web-service/issues', label: 'Report to the GPlates Web Service (its issue list)' },
    about: 'https://www.gplates.org/' },
  { id: 'microscope', short: 'Your own camera, live; about 0.1 to 0.5 s behind; no scale', name: 'Your microscope (Raspberry Pi)', shows: 'Tools: Microscope, the live picture from your Pi microscope',
    from: 'You: the camera on your own microscope, sent by your Raspberry Pi (pi/geo_pi.py) over your private Tailscale link',
    licence: 'Yours; pictures and snapshots stay on your Pi and this phone',
    accuracy: 'A live picture, usually a tenth to half a second behind what the microscope sees (more on a weak link). It has no scale yet: sizes in it are not measured. Zoom above 1x enlarges part of the picture. The focus and stage positions are counted in motor steps from where they were at the start, not measured.',
    fix: { own: 'It is your own picture: adjust the microscope (focus, light) or its settings file on the Pi (docs/PI-MICROSCOPE.md).' },
    about: '' },
  { id: 'microscope-model', short: 'The stand from its print files, put together approximately; the DM2 within ~5 mm', name: 'Microscope rig model (3D)', shows: 'assets/models/dm2-rig.glb, the microscope stand with the DM2 in it',
    from: 'GEO-VR, scripts/blender/dm2-rig.py: the stand from VR Portal\'s print files and placing ("Microscope, assembled (approx.)"); the DM2 digital microscope drawn from two photos (its 4.3-inch screen as the scale)',
    licence: 'GEO-VR\'s and VR Portal\'s own models',
    accuracy: 'The printed parts are as their print files; how they sit together is approximate, as VR Portal says. The DM2 is within about 5 mm until it is measured.',
    fix: { url: 'https://github.com/tbirdpower3000/VR-Portal/tree/main/models/robotic-microscope-assembled', label: 'The stand in VR Portal (change it there, then run the script again)' },
    about: '' },
  { id: 'sky', short: 'Star, Moon and planet places within ~1 arc minute (2 km); the phone\'s tilt: tens to hundreds of km', name: 'Sextant: stars, Sun, Moon and planets', shows: 'Tools: Sextant, the drawn sky (stars, constellation lines, Moon, planets) and the star fix against the GPS',
    from: 'The 57 navigational stars and Polaris, and the faint star field, from the Yale Bright Star Catalogue, 5th revised edition (Hoffleit and Warren, 1991; the star file of VR Portal\'s Sky viewer), moved to today by precession; constellation lines from d3-celestial (Olaf Frohn), as in the Sky viewer; the Moon and planets from Astronomy Engine 2.1.19 (Don Cross), the Sky viewer\'s copy; the Sun from Meeus, Astronomical Algorithms (1998), chapter 25; all worked out on the phone (src/sky.js)',
    licence: 'Bright Star Catalogue (CDS V/50): free to use with the citation Hoffleit, D. and Warren, W. H. Jr. (1991); constellation lines: BSD 3-Clause, (c) 2015 Olaf Frohn (assets/sky/LICENSE-d3-celestial.txt); Astronomy Engine: MIT, (c) 2019-2023 Don Cross; the formulas are published methods',
    accuracy: 'Star, Sun, Moon and planet places within about 1 arc minute (about 2 km on the ground; checked on a computer against the open astronomy-engine library to under 0.6 arc minute, the Moon with its parallax). The fix is only as good as the phone\'s sense of down: about half a degree to a degree, and each degree is 111 km, so expect tens to hundreds of km. A real sextant: 1 to 5 km.',
    fix: { url: 'https://cdsarc.cds.unistra.fr/viz-bin/cat/V/50', label: 'The Bright Star Catalogue at the CDS (VizieR V/50), with its contact; Moon and planets: github.com/cosinekitty/astronomy' },
    about: 'https://github.com/cosinekitty/astronomy' },
];
// the sources in use now. on: the layers switched on ({ imagery, geology, quakes, city }), city: 'osm' | 'google' |
// 'google-ion' | 'scans', plus what the view is showing ({ standing, under, notes, scans, compare, globe: the globe's map id when on the globe }).
export function sourcesInUse(on = {}, now = {}) {
  return SOURCES.filter((s) => {
    if (s.globe) return !!now.globe && s.id.startsWith('moon-') === (now.body === 'moon') && (s.globe.includes('*') || s.globe.includes(now.globe)); /* (on the globe: the map shown, the names) */
    if (now.globe) return false; /* (the ground's own sources are not in view on the globe) */
    if (s.id === 'terrain' || s.id === 'north') return true;
    if (s.id === 'buildings') return !!on.city && now.city !== 'google' && now.city !== 'google-ion' && now.city !== 'scans';
    if (s.id === 'google3d') return !!on.city && (now.city === 'google' || now.city === 'google-ion');
    if (s.id === 'geology' && now.rock) return true; /* (0.11.1: the What rock card reads the same map, with the layer on or off) */
    if (s.layer) return !!on[s.layer];
    if (s.id === 'column') return !!now.under; if (s.id === 'deep-rock' || s.id === 'deep-plates') return !!now.deep; if (s.id === 'peaks') return !!now.standing; if (s.id === 'detail') return !!now.detail;
    if (s.id === 'weather') return !!now.weather; if (s.id === 'notes') return !!now.notes; if (s.id === 'compare') return !!now.compare; if (s.id === 'scans') return !!now.scans; if (s.id === 'sky') return !!now.sextant; if (s.id === 'microscope') return !!now.scope; /* (0.11.25) */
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
