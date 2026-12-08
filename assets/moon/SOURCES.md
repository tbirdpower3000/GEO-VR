# Where the Moon globe's data comes from

None of this data was made for GEO-VR. It is the Planetary Modeling Atlas's Moon pack
(github.com/tbirdpower3000/planetary-atlas-v15mk2, `moon.json`), redrawn for the globe by `scripts/moon-pack.py`:
the photo made 2048 by 1024, the height grid drawn as a picture and kept as numbers every half degree, and the named
sites rounded to 0.01 degree (about 300 m on the Moon). The atlas credits these sources; this is their published
work, reformatted.

- Wieczorek (2015), LOLA shape MoonTopo2600p (heights above a 1737.151 km sphere), gridded by Fatiando a Terra: https://github.com/fatiando-data/moon-topography-10arcmin
  Licence: CC BY 4.0 as published by Fatiando a Terra (the LOLA data itself is NASA, public domain). Accuracy: kept
  every half degree (about 15 km on the Moon), so a crater or a mountain reads as a broad bump; heights to within
  tens of metres in the full model, worse where the laser tracks are far apart.
- LRO Wide Angle Camera colour mosaic, NASA SVS CGI Moon Kit: https://svs.gsfc.nasa.gov/4720
  Licence: NASA, public domain (credit NASA/GSFC/Arizona State University). Accuracy: drawn 2048 pixels round the Moon,
  one pixel about 5 km; the colour is enhanced to show iron-rich maria and bright highlands, not the true colour.
- Landing and crash sites: List of artificial objects on the Moon (Wikipedia, CC BY-SA 4.0): https://en.wikipedia.org/wiki/List_of_artificial_objects_on_the_Moon
  Accuracy: spots rounded to 0.01 degree; the notes are short summaries, not checked against each agency. Robotic
  landers and crashes are all kept.
- The atlas's named features (the big basins and seas): the atlas's own list, public records.

The atlas also lists Goossens et al. (2020) GRAIL gravity, Lognonne et al. (2003) moonquakes and Tai Udovicic et al.
(2023) polar craters. GEO-VR's Moon pack does not use them yet.

The colours of the relief picture are GEO-VR's own (grey, no yellow, CORRECTIONS.md C1).
