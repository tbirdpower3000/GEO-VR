// Copies the web page (the repository's own index.html, rock.html, src, wasm, demo and assets) into www/, the folder the iPhone
// app is built from. This copy is the one the app opens when it cannot reach the site (offline), so it is made to work
// with no connection: the outside files the headset page loads from the internet (three.js, meshoptimizer and Google's
// hand finder, with its model) are packed in beside it, and the page's addresses for them are pointed at the packed copies. Only
// the copy in www/ is changed; the repository's own files, and the site, are not.
//   node copy-web.cjs
// three.js and the hand finder come from this folder's npm packages (package.json), which must be the very versions
// the page asks for; the build stops if they differ. The hand finder's model is downloaded from Google.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), www = path.join(__dirname, 'www'), mods = path.join(__dirname, 'node_modules');
fs.rmSync(www, { recursive: true, force: true }); fs.mkdirSync(www);
for (const p of ['index.html', 'rock.html', 'src', 'wasm', 'demo', 'assets']) if (fs.existsSync(path.join(root, p))) fs.cpSync(path.join(root, p), path.join(www, p), { recursive: true });
console.log('Copied the page into ' + www);

// the outside files: [the address's start, as the page writes it, the npm package, the files to pack]
const CDN = 'https://cdn.jsdelivr.net/npm/';
const PACKS = [
  { pkg: 'three', files: ['build/three.webgpu.min.js', 'build/three.core.min.js', 'build/three.module.js', 'build/three.core.js', 'examples/jsm/libs/draco/gltf/draco_decoder.js', 'examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js', 'examples/jsm/libs/draco/gltf/draco_decoder.wasm'] }, /* (three.module.js: the phone-to-PC link, src/pc.js; the Draco decoder: Google's 3D tiles, src/vendor/3d-tiles.js) */
  { pkg: 'meshoptimizer', files: ['meshopt_simplifier.js'] }, /* (saved LiDAR scans made smaller: src/scans.js) */
  { pkg: 'qrcode-generator', files: ['qrcode.js'] }, /* (the QR code for the phone-to-PC link, src/pc.js; the same file as its integrity hash) */
  { pkg: '@mediapipe/tasks-vision', files: ['vision_bundle.cjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_nosimd_internal.js', 'wasm/vision_wasm_nosimd_internal.wasm'] },
];
const MODEL = 'https://storage.googleapis.com/mediapipe-models/';
const fail = (m) => { console.error('copy-web: ' + m); process.exit(1); };
const pageFiles = fs.readdirSync(path.join(www, 'src')).filter((f) => f.endsWith('.js')).map((f) => path.join(www, 'src', f));
/* (0.9.0) and src/vendor/ (the 3D Tiles loader): it must load the very same packed three.js as the view, one folder deeper */
if (fs.existsSync(path.join(www, 'src', 'vendor'))) for (const f of fs.readdirSync(path.join(www, 'src', 'vendor'))) if (f.endsWith('.js')) pageFiles.push(path.join(www, 'src', 'vendor', f));

(async () => {
  for (const f of pageFiles) {
    let s = fs.readFileSync(f, 'utf8'); const was = s;
    for (const P of PACKS) {
      const re = new RegExp(CDN.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + P.pkg.replace(/[\/@.]/g, '\\$&') + '@([0-9][^/\'"]*)', 'g');
      for (const m of s.matchAll(re)) {
        const want = m[1], have = JSON.parse(fs.readFileSync(path.join(mods, P.pkg, 'package.json'), 'utf8')).version;
        if (want !== have) fail(path.basename(f) + ' asks for ' + P.pkg + '@' + want + ' but app/package.json has ' + have + ': set the same version there (npm install --save-exact ' + P.pkg + '@' + want + ')');
        const to = path.join(www, 'vendor', P.pkg + '@' + want);
        for (const x of P.files) { fs.mkdirSync(path.dirname(path.join(to, x)), { recursive: true }); fs.copyFileSync(path.join(mods, P.pkg, x), path.join(to, x)); }
      }
      const up = path.relative(path.dirname(f), path.join(www, 'vendor')).split(path.sep).join('/') + '/';
      s = s.replace(re, (all) => up + all.slice(CDN.length)); // (src/x.js -> www/vendor/pkg@version, and src/vendor/x.js one more folder up)
    }
    for (const m of [...s.matchAll(new RegExp(MODEL.replace(/[.\/]/g, '\\$&') + '([^\'"]+)', 'g'))]) {
      const to = path.join(www, 'vendor', 'models', m[1]);
      if (!fs.existsSync(to)) { const r = await fetch(m[0]); if (!r.ok) fail('could not download ' + m[0] + ' (' + r.status + ')');
        fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); }
      s = s.split(m[0]).join('../vendor/models/' + m[1]);
    }
    if (s !== was) { fs.writeFileSync(f, s); console.log('Pointed ' + path.basename(f) + ' at the packed copies'); }
  }
  // nothing the headset page loads may still come from the internet (the flat-screen demo is left as it is)
  for (const f of pageFiles) { const left = fs.readFileSync(f, 'utf8').match(/https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|storage\.googleapis\.com)\/[^'"\s)]*/g);
    if (left) fail(path.basename(f) + ' still loads ' + left.join(', ') + ' from the internet: add it to PACKS in copy-web.cjs'); }
  // the built-in copy must not need a newer native part than this app carries (see src/barometer.js)
  const needs = +((fs.readFileSync(path.join(www, 'src', 'barometer.js'), 'utf8').match(/APP_NEEDS = (\d+)/) || [])[1] || 0);
  const ua = (JSON.parse(fs.readFileSync(path.join(__dirname, 'capacitor.config.json'), 'utf8')).ios || {}).appendUserAgent || '';
  const has = +((ua.match(/GEO-VR-app\/(\d+)/) || [])[1] || 0);
  if (!needs || !has) fail('could not read APP_NEEDS (src/barometer.js) or the app\'s number (ios.appendUserAgent in capacitor.config.json)');
  if (needs > has) fail('the page needs native part ' + needs + ' but this app is ' + has + ': raise GEO-VR-app/N in capacitor.config.json');
  console.log('The page needs native part ' + needs + '; this app is ' + has);
  console.log('The built-in copy needs no connection to start (places beyond the three built in still need one)');
})().catch((e) => fail(e.message));
