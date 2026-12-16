// The Moon globe pack (assets/moon/, made by scripts/moon-pack.py from the Planetary Modeling Atlas's Moon):
// the files are there, the heights are the right size, Apollo 11 is where it landed, and every layer says where it came
// from (rule C8). Under a second, no browser:  node tests/moon-pack.test.cjs
const fs = require('fs'), path = require('path');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const root = path.join(__dirname, '..'), dir = path.join(root, 'assets', 'moon');
const files = ['colour.jpg', 'relief.jpg', 'grids.bin', 'moon.json', 'SOURCES.md'];
ok(files.every((f) => fs.existsSync(path.join(dir, f))), 'the Moon pack files exist: ' + files.join(', '));
const size = (f) => { try { return fs.statSync(path.join(dir, f)).size; } catch (e) { return -1; } };
ok(size('grids.bin') === 720 * 361 * 2, 'grids.bin is 720 x 361 x 2 bytes (' + size('grids.bin') + ')');
let pack = null;
try { pack = JSON.parse(fs.readFileSync(path.join(dir, 'moon.json'), 'utf8')); } catch (e) { /* reported below */ }
ok(!!pack && pack.id === 'moon' && Math.abs(pack.radiusKm - 1737.151) < 1e-6, 'moon.json parses, radius 1737.151 km');
const a11 = pack && pack.places.find((p) => /^Apollo 11/.test(p[0]));
ok(!!a11 && Math.abs(a11[1] - 0.674) < 0.05 && Math.abs(a11[2] - 23.473) < 0.05, 'Apollo 11 is at Tranquility Base, 0.674 N 23.473 E' + (a11 ? ' (' + a11[1] + ', ' + a11[2] + ')' : ''));
ok(!!pack && ['crew', 'robot', 'crash'].every((k) => pack.places.some((p) => p[3] === k)) && Array.isArray(pack.sources) && pack.sources.length > 0, 'the sites include crewed, robotic and crash entries, and moon.json lists its sources');
// every layer has a Sources entry (src/sources.js) with a fix route, whose globe list names it
const text = fs.readFileSync(path.join(root, 'src', 'sources.js'), 'utf8');
const entries = text.split(/\n  \{ id: /).slice(1).map((b) => "{ id: " + b).filter((b) => /^\{ id: 'moon-/.test(b));
const missing = [];
for (const l of (pack ? pack.layers : [])) {
  const e = entries.find((b) => new RegExp("globe: \\[[^\\]]*'" + l.id + "'").test(b.split('\n')[0]));
  if (!e || !/fix: \{ (url|none)/.test(e) || !/accuracy:/.test(e) || !/licence:/.test(e)) missing.push(l.id);
}
ok(!!pack && !missing.length, 'every Moon layer has a moon-* entry in src/sources.js with licence, accuracy and a fix route' + (missing.length ? ': missing ' + missing.join(', ') : ''));
ok(entries.some((b) => /^\{ id: 'moon-sites'/.test(b)), 'the Moon sites have a sources entry (moon-sites)');
const total = fs.existsSync(dir) ? fs.readdirSync(dir).reduce((n, f) => n + size(f), 0) : 0;
ok(total > 0 && total < 4 * 1024 * 1024, 'the Moon folder is under 4 MB (' + (total / 1048576).toFixed(2) + ' MB)');
process.exit(fails ? 1 : 0);
