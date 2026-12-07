// Makes src/vendor/3d-tiles.js: NASA JPL's 3D Tiles loader for three.js (3d-tiles-renderer, Apache-2.0), pinned, in
// one file, with every use of three.js pointed at the same pinned r178 WebGPU build the view already loads from
// jsDelivr. The page itself has no build step: this is run by hand only when the pinned version changes, and the file
// it writes is kept in the repository (like wasm/portal_core.wasm).
//
//   (in any spare folder) npm i 3d-tiles-renderer@0.5.4 three@0.178.0 esbuild, then from that folder:
//   node path/to/GEO-VR/scripts/vendor-3d-tiles.cjs
//
// Only the parts GEO-VR uses are kept: the loader, the Cesium ion and Google sign-in plugins, glTF extras, turning the
// globe so a place is flat at the middle, unloading what is out of sight, and Google's Draco-squeezed meshes.
const path = require('path');
const fs = require('fs');
const esbuild = require(require.resolve('esbuild', { paths: [process.cwd()] }));

const VERSION = '0.5.4';
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.178.0/examples/jsm/libs/draco/gltf/';
const got = require(path.join(process.cwd(), 'node_modules', '3d-tiles-renderer', 'package.json')).version;
if (got !== VERSION) { console.error('3d-tiles-renderer ' + got + ' is installed; this pins ' + VERSION); process.exit(1); }

const entry = `
export { TilesRenderer } from '3d-tiles-renderer/three';
export { GoogleCloudAuthPlugin } from '3d-tiles-renderer/src/three/plugins/GoogleCloudAuthPlugin.js';
export { CesiumIonAuthPlugin, GLTFExtensionsPlugin, ReorientationPlugin, UnloadTilesPlugin, TileCompressionPlugin } from '3d-tiles-renderer/three/plugins';
export { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
export const DRACO_PATH = new URL(${JSON.stringify(DRACO)}, import.meta.url).href; /* (an address the iPhone app may make relative: taken from this file's own place) */
export const VERSION = ${JSON.stringify(VERSION)};
`;
// three's WebGPU build has no WebGLRenderer; one of the loader's image-overlay helpers (not used here) names it, so a
// stand-in that says so is given in its place
const oneThree = { name: 'one-three', setup(b) {
  b.onResolve({ filter: /^three(\/(webgpu|tsl))?$/ }, () => ({ path: 'three', namespace: 'one-three' }));
  b.onResolve({ filter: /^https:/ }, (a) => ({ path: a.path, external: true }));
  b.onLoad({ filter: /.*/, namespace: 'one-three' }, () => ({ loader: 'js', contents: 'export * from ' + JSON.stringify(THREE) +
    ';\nexport class WebGLRenderer { constructor() { throw new Error("GEO-VR draws with WebGPU: no WebGLRenderer here"); } }' }));
} };
const out = path.join(__dirname, '..', 'src', 'vendor', '3d-tiles.js');
esbuild.build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'js' }, bundle: true, format: 'esm', minify: true, target: 'es2022',
  legalComments: 'none', plugins: [oneThree], write: false, logLevel: 'warning',
  /* (it runs in the view's own thread, where there is no window: its few uses of window, such as the page's address, are given the thread's own) */
  banner: { js: 'const window = globalThis.window || globalThis;' } }).then((r) => {
  const head = '/* 3d-tiles-renderer ' + VERSION + ' (NASA-AMMOS/3DTilesRendererJS, Apache-2.0) and three.js r178 DRACOLoader (MIT),\n' +
    '   bundled by scripts/vendor-3d-tiles.cjs so they share the view\'s own three.js. Do not edit by hand. */\n';
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, head + r.outputFiles[0].text);
  console.log('wrote ' + path.relative(process.cwd(), out) + ' (' + Math.round(fs.statSync(out).size / 1024) + ' KB)');
});
