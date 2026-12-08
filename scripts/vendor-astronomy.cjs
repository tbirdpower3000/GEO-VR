// Makes src/vendor/astronomy.js: Astronomy Engine 2.1.19 (MIT, Don Cross, github.com/cosinekitty/astronomy), the very
// file VR Portal's Sky viewer uses (apps/sky/vendor/astronomy-engine-2.1.19/astronomy.browser.min.js), wrapped so the
// view's thread can import it as a module (a module worker cannot load a plain script). The code itself is unchanged.
//   node scripts/vendor-astronomy.cjs path/to/astronomy.browser.min.js
'use strict';
const fs = require('fs'), path = require('path');
const src = process.argv[2]; if (!src) { console.error('give the path of astronomy.browser.min.js'); process.exit(1); }
const code = fs.readFileSync(src, 'utf8');
const out = '/* Astronomy Engine 2.1.19 (MIT licence, below), unchanged, wrapped as a module by scripts/vendor-astronomy.cjs\n' +
  '   (from VR Portal\'s Sky viewer, apps/sky/vendor/). Do not edit by hand. */\n' +
  'const module = { exports: {} }, exports = module.exports;\n' + code + '\nexport default module.exports;\n';
fs.writeFileSync(path.join(__dirname, '..', 'src', 'vendor', 'astronomy.js'), out);
console.log('src/vendor/astronomy.js', out.length, 'bytes');
