// (0.9.10) Settings, Data sources: every source GEO-VR shows, from src/sources.js, with its licence, an honest accuracy
// and the best way to correct it at the source (Brian, 8 Dec: CORRECTIONS.md C8). An OpenStreetMap edit link opens at
// the place chosen on the start page; for Where I am, at the phone's last GPS fix, which main.js keeps in memory only
// (window.geoSpot). Nothing here is saved or sent: the spot goes only into the link the person chooses to open.
import { SOURCES, fixOf } from './sources.js';
const $ = (id) => document.getElementById(id);
let SITES = {}; fetch('demo/sites/sites.json').then((r) => r.json()).then((s) => { SITES = s || {}; }).catch(() => {});
function spot() {
  const k = ($('site') || {}).value; if (k === 'here') return window.geoSpot || null;
  const s = SITES[k] || SITES[Object.keys(SITES)[0]]; return s ? { lat: (s.north + s.south) / 2, lon: (s.east + s.west) / 2 } : null;
}
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const link = (href, txt) => { const a = el('a', txt); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
function draw() {
  const box = $('srcList'); if (!box) return; box.textContent = ''; const at = spot();
  for (const s of SOURCES) { const d = el('div', null, 'src'), f = fixOf(s, at);
    d.append(el('b', s.name), el('p', 'Shows: ' + s.shows), el('p', 'From: ' + s.from), el('p', 'Licence: ' + s.licence), el('p', 'Accuracy: ' + s.accuracy, 'acc'));
    const ls = el('div', null, 'links');
    if (f.url) ls.append(link(f.url, 'Fix: ' + f.label)); else ls.append(el('p', f.label + ': ' + f.why));
    if (s.about) ls.append(link(s.about, 'About the data'));
    d.append(ls); box.append(d); } }
draw();
if ($('srcMore')) $('srcMore').addEventListener('toggle', draw); /* (redrawn on open, for the place chosen now) */
if ($('openSettings')) $('openSettings').addEventListener('click', draw);
if ($('srcLink')) $('srcLink').onclick = () => { $('openSettings').click(); const m = $('srcMore'); m.open = true; draw(); setTimeout(() => $('srcSect').scrollIntoView({ block: 'start', behavior: 'smooth' }), 350); };
