// Opens every link in src/sources.js (the Fix and About links of Settings, Data sources) and says which answer.
// Run by GitHub's checks (it reaches the government sites; some cloud machines cannot), and by hand:
//   node scripts/check-sources.cjs
// It prints one line a link and exits 1 if any link is missing (404 or 410) or cannot be reached. The checks run it
// without stopping a merge, because a site that is down for an hour is not a fault here; read its lines in the log.
// OpenStreetMap edit links are checked at a made-up spot (0, 0), since only the page matters.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'sources.js'), 'utf8');
const SOURCES = new Function(src.replace(/export (const|function) /g, '$1 ') + '; return SOURCES;')();
const links = new Map();
for (const s of SOURCES) { const f = s.fix || {}; const u = typeof f.url === 'function' ? f.url(0, 0).replace(/#.*$/, '') : f.url;
  if (u) links.set(u, (links.get(u) || []).concat(s.id + ' fix')); if (s.about) links.set(s.about, (links.get(s.about) || []).concat(s.id + ' about')); }
(async () => {
  let bad = 0;
  for (const [u, who] of links) {
    let code = 0, why = '';
    for (const method of ['HEAD', 'GET']) {
      try { const r = await fetch(u, { method, redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'GEO-VR link check (github.com/tbirdpower3000/GEO-VR)' } }); code = r.status; if (r.ok) break; }
      catch (e) { why = e.cause && e.cause.code || e.name || String(e); } }
    const ok = code >= 200 && code < 400 || code === 403 || code === 405 || code === 429; /* (a refused robot is still a page that exists) */
    if (!ok) bad++;
    console.log(`${ok ? 'OK  ' : 'FAIL'}  ${code || why}  ${u}  (${who.join(', ')})`);
  }
  console.log(bad ? `${bad} link(s) did not answer` : `all ${links.size} links answer`);
  process.exit(bad ? 1 : 0);
})();
