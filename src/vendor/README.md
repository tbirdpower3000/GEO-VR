# src/vendor

`3d-tiles.js` is NASA JPL's [3d-tiles-renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS) 0.5.4 (Apache-2.0,
copyright California Institute of Technology) with three.js r178's DRACOLoader (MIT), bundled into one file by
`scripts/vendor-3d-tiles.cjs` so that every use of three.js points at the same pinned
`three@0.178.0/build/three.webgpu.min.js` the view loads. Do not edit it by hand; change the pinned version in the script
and run it again. GEO-VR loads it only when Buildings and city 3D is switched on (`src/city3d.js`).
