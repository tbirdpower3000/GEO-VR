// The code map (docs/CODEMAP.md) names every file in src/, so a Claude thread that reads it first finds the right
// file without reading the big ones. This fails when a file in src/ (or src/vendor/) is missing from the map, or the
// map names a file that is gone. Under a second, no browser:  node tests/codemap.test.cjs
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), map = fs.readFileSync(path.join(root, 'docs', 'CODEMAP.md'), 'utf8');
const files = [];
(function walk(d) { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
  const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name)) files.push(p); } })('src');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const missing = files.filter((f) => !map.includes('`' + f + '`'));
ok(!missing.length, 'docs/CODEMAP.md names every file in src/' + (missing.length ? ' (add: ' + missing.join(', ') + ')' : ' (' + files.length + ')'));
const named = [...new Set(map.match(/`src\/[\w./-]+\.js`/g) || [])].map((s) => s.slice(1, -1));
const gone = named.filter((f) => !fs.existsSync(path.join(root, f)));
ok(!gone.length, 'every src/ file the map names is there' + (gone.length ? ' (gone: ' + gone.join(', ') + ')' : ''));
process.exit(fails ? 1 : 0);
