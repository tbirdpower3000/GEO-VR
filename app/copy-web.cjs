// Copies the web page (the repository's own index.html, src, wasm, demo and assets) into www/, the folder the iPhone app is
// built from. Nothing is changed on the way: the app shows the same page as the site.
//   node copy-web.cjs
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), www = path.join(__dirname, 'www');
fs.rmSync(www, { recursive: true, force: true }); fs.mkdirSync(www);
for (const p of ['index.html', 'src', 'wasm', 'demo', 'assets']) fs.cpSync(path.join(root, p), path.join(www, p), { recursive: true });
console.log('Copied the page into ' + www);
