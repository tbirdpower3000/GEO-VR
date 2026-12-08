# Where the Earth globe's data comes from

None of this data was made for GEO-VR. It is the Planetary Modeling Atlas's Earth pack
(github.com/tbirdpower3000/planetary-atlas-v15mk2, `earth.json`), redrawn for the globe by `scripts/earth-pack.py`:
the photo layers made 2048 by 1024, the three grids drawn as pictures and kept as numbers every half degree, and the
named places rounded to 0.01 degree. The atlas itself credits these sources, and its own README says the same: this
is their published work, reformatted.

- Amante & Eakins (2009), ETOPO1, via Fatiando a Terra earth-topography-10arcmin: https://github.com/fatiando-data/earth-topography-10arcmin
- Förste et al. (2014), EIGEN-6C4 gravity, via Fatiando a Terra earth-gravity-10arcmin: https://github.com/fatiando-data/earth-gravity-10arcmin
- EIGEN-6C4 geoid via Fatiando a Terra earth-geoid-10arcmin: https://github.com/fatiando-data/earth-geoid-10arcmin
- gravity10.bin and geoid10.bin (and grids10.json): the same two grids every 1/6 degree (release v1; doi 10.5281/zenodo.5882207 and 10.5281/zenodo.5882205), gravity less WGS84 normal gravity (Boule), used for the gravity and geoid laid on the ground.
- WGS84 normal gravity from Boule (Fatiando a Terra): https://www.fatiando.org/boule
- Celestia Content: Earth colour, cloud and night textures (see repository for licence; derived from NASA Blue Marble Next Generation, the Mappamondo map and Natural Earth II): https://github.com/CelestiaProject/CelestiaContent
- NASA Earth Observatory, Blue Marble and Night Lights: https://earthobservatory.nasa.gov/
- Impact structures: List of impact structures on Earth (Wikipedia, CC BY-SA 4.0), after the Earth Impact Database (Planetary and Space Science Centre, University of New Brunswick): https://en.wikipedia.org/wiki/List_of_impact_structures_on_Earth
- Earth Impact Database, PASSC, University of New Brunswick: http://www.passc.net/EarthImpactDatabase/
- Merdith et al. (2021), Earth-Science Reviews; GPlates Web Service (reconstructed coastlines): https://gws.gplates.org/

The colours of the relief, gravity and geoid pictures are GEO-VR's own (no yellow, CORRECTIONS.md C1); the night
lights are brightened so they read through the lenses.
