// The start page's look and feel (0.6.5): the places (one large picture for the chosen one), a sheet with each place's
// facts, the settings list, the three first-run steps, the dock with Start, and the banner that says what went wrong
// and what to do. src/main.js still owns the work; this file only watches what it writes (the hidden place list, the
// message, the hand finder's note, the report) and shows it, so the two can change apart.
const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const AUTO = Q.get('auto') === '1';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const inApp = !!(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'ios');
// one icon set, Lucide (ISC licence), drawn at a 1.75 stroke
const ICON = {
  locate: 'M12 2v3M12 19v3M2 12h3M19 12h3M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14ZM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5Z',
  chev: 'm9 18 6-6-6-6', check: 'M5 12.5l4.5 4.5L19 7.5',
  ruler: 'M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0ZM14.5 12.5l2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2',
  low: 'M19 21H5M12 3v14M6 11l6 6 6-6', high: 'M5 3h14M12 21V7M18 13l-6-6-6 6', mountain: 'm8 3 4 8 5-5 5 15H2L8 3Z',
  timer: 'M10 2h4M12 14l3-3M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z', gauge: 'm12 14 4-4M3.3 19a10 10 0 1 1 17.4 0',
};
const icon = (name, size = 20, cls = '') => '<svg class="i ' + cls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true"' + (name === 'check' ? ' style="stroke-width: 2.5"' : '') + '><path d="' + ICON[name] + '"/></svg>';
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const txt = (tag, cls, t) => { const e = el(tag, cls); e.textContent = t; return e; };
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ---------- the places: Where I am as the hero tile, then the famous places three to a row ----------
let SITES = {};
fetch('demo/sites/sites.json').then((r) => r.json()).then((s) => { SITES = s; cards(); }).catch(() => {});
const nameOf = (k) => { const s = SITES[k], o = [...$('site').options].find((x) => x.value === k), [n, r] = ((s && s.name) || (o && o.textContent) || k).split(','); return { name: n.trim(), region: r ? r.trim() : '' }; };
const pick = (k) => { const sel = $('site'); if (sel.value !== k) { sel.value = k; sel.dispatchEvent(new Event('change')); } clearProblem(); cards(); };
// (0.6.5) each place is a tile as on VR Portal's home: its relief picture as the sign, its name beneath, in its own colour
const HUE = { 'st-helens': 18, 'grand-canyon': 6, yosemite: 140, here: 198, earth: 205 };
function cards() {
  const sel = $('site'), box = $('places'); if (!sel.options.length) return;
  const v = sel.value, keys = [...sel.options].map((o) => o.value), hero = $('hero');
  box.textContent = ''; hero.textContent = '';
  { const bk = v === 'here' ? keys.find((x) => x !== 'here') : v; if (bk) $('backdrop').style.backgroundImage = 'url(assets/places/' + encodeURIComponent(bk) + '.jpg)'; } /* (the glass shows the chosen place through it) */
  for (const k of keys) {
    const n = k === 'here' ? { name: 'Where I am' } : nameOf(k), b = el('button', 'place vt'); b.type = 'button'; b.dataset.key = k; b.style.setProperty('--h', HUE[k] != null ? HUE[k] : 200);
    b.setAttribute('aria-pressed', k === v ? 'true' : 'false'); b.innerHTML = '<span class="tick" aria-hidden="true">' + icon('check', 14) + '</span>';
    const plate = el('span', 'plate'); if (k === 'here') plate.innerHTML = icon('locate', 30); else { plate.classList.add('pic'); plate.style.backgroundImage = 'url(assets/places/' + encodeURIComponent(k) + '.jpg)'; }
    if (k === 'here') { /* (start page tidy) Where I am is the hero: wide, first, the sign beside its words */
      const t = el('span', 'ht'); t.append(txt('span', 'name', n.name), txt('span', 'state', 'The ground under your feet, from your GPS'));
      plate.innerHTML = icon('locate', 40); b.append(plate, t); hero.appendChild(b);
    } else b.append(plate, txt('span', 'name', n.name));
    if (k !== 'here') b.setAttribute('aria-label', n.name + (k === v ? ', selected' : '') + (SITES[k] ? '. Show its facts' : ''));
    b.onclick = () => { pick(k); if (k !== 'here') detail(k); }; if (k !== 'here') box.appendChild(b);
  }
  // the chosen place in one line under the tiles
  const s = SITES[v]; let line = $('chosen'); if (!line) { line = el('p', 'fn'); line.id = 'chosen'; box.after(line); }
  line.textContent = v === 'here' ? 'Where I am: the ground around you, from the GPS when you start.' : v === 'earth' ? 'Earth: the whole globe, with the atlas\'s maps. Pick any spot on it and its terrain opens there.' : nameOf(v).name + (s ? ' · ' + Math.round(s.sizeM / 1000) + ' km across · ' + fmt(s.max - s.min) + ' m relief' : '');
}
new MutationObserver(cards).observe($('site'), { childList: true });
// (0.11.11, Brian 8 Dec: "can we add a tile for going into pass through mode") See-through: starts the viewer at the
// chosen place with the camera in front (Walk), so you can walk about with the viewer on. In the viewer, Tools (LB),
// See-through steps Room, Walk and Off as before. It sets the step the next Start opens with (src/pass-cam.js, geoPass).
// In the iPhone app, this Start goes without ARKit, which would hold the camera.
ICON.eye = 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M18.9 12.3a1 1 0 0 0 0-.6C17.6 9 15 7 12 7s-5.6 2-6.9 4.7a1 1 0 0 0 0 .6C6.4 15 9 17 12 17s5.6-2 6.9-4.7ZM12 13a1 1 0 1 0 0-2a1 1 0 0 0 0 2Z';
{ const b = el('button', 'vt'); b.type = 'button'; b.id = 'passGo'; b.style.setProperty('--h', 172);
  const plate = el('span', 'plate'); plate.innerHTML = icon('eye', 30); const t = el('span', 'ht');
  t.append(txt('span', 'name', 'See-through'), txt('span', 'state', 'Start with the camera in front, to walk about'));
  b.append(plate, t); b.setAttribute('aria-label', 'See-through: start with the camera in front, to walk about');
  /* (in the iPhone app ARKit would hold the camera: this one Start goes without it; the Use ARKit box is left as it was) */
  b.onclick = () => { store.set('geoPass', 'walk'); const ar = $('arOn'), was = !!(ar && ar.checked); if (was) ar.checked = false; $('go').click(); if (was) ar.checked = true; }; $('passTile').appendChild(b); }
// (while the list loads: the shapes of what is coming, with a slow shine across them)
if (!$('site').options.length) { $('hero').append(el('div', 'place ghost ghostHero')); $('places').append(el('div', 'place ghost'), el('div', 'place ghost'), el('div', 'place ghost')); [...$('places').children, ...$('hero').children].forEach((g) => g.setAttribute('aria-hidden', 'true')); }

// ---------- a place's facts, in a sheet ----------
function detail(k) {
  const s = SITES[k]; if (!s) return; const n = nameOf(k);
  $('dPic').style.backgroundImage = 'url(assets/places/' + encodeURIComponent(k) + '.jpg)'; $('dPic').setAttribute('aria-label', 'Relief picture of ' + n.name);
  $('dTitle').textContent = n.name; $('dRegion').textContent = n.region;
  const facts = [['ruler', 'Size', (s.sizeM / 1000).toFixed(1) + ' km across'], ['low', 'Lowest point', fmt(s.min) + ' m'], ['high', 'Highest point', fmt(s.max) + ' m'], ['mountain', 'Relief', fmt(s.max - s.min) + ' m']];
  $('dStats').innerHTML = facts.map(([i, l, v]) => '<div>' + icon(i) + '<dt>' + l + '</dt><dd>' + v + '</dd></div>').join('');
  sheet('detail', true);
}
$('closeDetail').onclick = () => sheet('detail', false);
$('dGo').onclick = () => { sheet('detail', false, true); $('go').click(); }; /* (in the same tap, so the phone still lets Start ask for motion and the camera) */

// ---------- the problem banner: main.js writes its message into #msg; this gives it a title, one line, and a way on ----------
function clearProblem() { if ($('msg').textContent) $('msg').textContent = ''; }
const firstPlace = () => [...$('site').options].find((o) => o.value !== 'here');
function onMsg() {
  const m = $('msg').textContent.trim(), box = $('problem'), acts = $('problemActs'); acts.textContent = '';
  const finding = /^Finding where you are/.test(m); status(); if (!finding) startReady();
  box.hidden = !m || finding; $('problemBody').hidden = true; $('problemMore').hidden = true; $('msg').classList.remove('folded'); if (!m || finding) return;
  let title = 'Something needs a look', body = '', steps = '', more = 'How to turn it on', usePlace = false;
  const act = (label, fn, filled) => { const b = el('button', filled ? 'btn2' : 'link'); b.type = 'button'; b.textContent = label; b.onclick = fn; acts.appendChild(b); };
  if (/^Starting ARKit/.test(m)) { title = 'One moment'; body = 'Starting ARKit.'; }
  else if (/^ARKit did not start/.test(m)) { title = 'ARKit did not start'; body = 'Using the motion sensor and the web camera instead.'; steps = m; more = 'What happened'; }
  else if (/scan|note was not saved/i.test(m)) { title = 'Saved scans'; body = m; }
  else if (/Website Settings|tap GEO-VR, then Location/.test(m)) { title = 'Location is off'; body = 'Where I am needs your location.'; steps = m; usePlace = true; }
  else if (/GPS gave no position/.test(m)) { title = 'No GPS position yet'; body = 'Step outside or wait a moment.'; usePlace = true; }
  else if (/motion sensor/i.test(m)) { title = 'Motion is off'; body = 'The view follows your head with the motion sensor.'; steps = m; more = 'What to do'; }
  else if (/places has not loaded|places could not load/.test(m)) { title = 'Places did not load'; body = 'Check the connection.'; }
  else if (/OffscreenCanvas/.test(m)) { title = 'This browser is too old'; body = 'GEO-VR needs iOS 17 or later, or a current Chrome.'; }
  else if (/view stopped|lost|device/i.test(m)) { title = 'The view stopped'; body = 'The phone ended the 3D view. Your place is still selected.'; }
  $('problemTitle').textContent = title;
  if (body) { $('problemBody').textContent = body; $('problemBody').hidden = false; $('msg').classList.add('folded'); }
  if (steps) { $('problemSteps').textContent = steps; $('problemMore').querySelector('summary').textContent = more; $('problemMore').hidden = false; $('problemMore').open = false; }
  if (/tap GEO-VR, then Location/.test(m) && inApp) act('Open Settings', () => { location.href = 'app-settings:'; }, true); /* (iOS's own link to this app's page in Settings) */
  const f = firstPlace(); if (usePlace && f) act('Use ' + nameOf(f.value).name, () => pick(f.value), !acts.children.length);
  if (/GPS gave no position|motion sensor|view stopped/i.test(m)) act(/motion/i.test(m) ? 'Allow motion' : /view stopped/.test(m) ? 'Start again' : 'Try again', () => $('go').click(), !acts.children.length);
  if (/places has not loaded|places could not load/.test(m)) act('Try again', () => location.reload(), true);
}
new MutationObserver(onMsg).observe($('msg'), { childList: true, characterData: true, subtree: true });

// ---------- the dock's status line: hand pinch and lenses, or that it is finding you ----------
function status() {
  const st = $('status'), t = $('handNote').textContent, finding = /^Finding where you are/.test($('msg').textContent);
  st.className = 'status ' + (finding ? 'find' : /ready/i.test(t) && !/Getting/.test(t) ? 'on' : /^Getting/.test(t) ? 'wait' : 'idle'); /* (pinch off is a normal state, not a fault: grey, not ember) */
  let f = $('findNote'); if (!f) { f = txt('span', '', 'Finding where you are'); f.id = 'findNote'; st.appendChild(f); }
  f.hidden = !finding; st.children[1].hidden = finding;
  const short = st.classList.contains('on') || st.classList.contains('wait'); $('lensSep').hidden = $('lensChip').hidden = !short; /* (a long note about the hand stands alone, so it is not cut short) */
}
new MutationObserver(status).observe($('handNote'), { childList: true, characterData: true, subtree: true });
function onLens() { const on = $('lensOn').checked; $('lensChip').textContent = on ? 'Cardboard lenses' : 'Lenses off'; }
$('lensOn').addEventListener('change', onLens); setTimeout(() => { onLens(); status(); }, 0);
// (the page keeps clear of the dock, whatever is in it)
new ResizeObserver(() => document.documentElement.style.setProperty('--dockH', ($('dock').offsetHeight + 20) + 'px')).observe($('dock'));
// (the top bar turns to frosted glass once the page scrolls)
$('panel').addEventListener('scroll', () => $('topbar').classList.toggle('scrolled', $('panel').scrollTop > 8), { passive: true });

// ---------- sheets ----------
// a sheet is a dialog: focus goes into it, stays in it, Escape closes it, and focus goes back where it was
let opener = null, openSheet = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
function sheet(id, on, quick) {
  const e = $(id); if (on === !e.hidden && !e.classList.contains('leaving')) return;
  if (on) { e.classList.remove('leaving'); e.hidden = false; $('panel').inert = true; opener = document.activeElement; openSheet = e; e.querySelector('.sheet').focus({ preventScroll: true }); return; } /* (the sheet itself takes focus, so no button looks pressed when it opens) */
  openSheet = null; $('panel').inert = false;
  const done = () => { e.hidden = true; e.classList.remove('leaving'); };
  if (quick) done(); else { e.classList.add('leaving'); setTimeout(() => { if (e.classList.contains('leaving')) done(); }, 240); }
  const back = opener && opener.isConnected ? opener : document.querySelector('.place[aria-pressed="true"]'); if (back && back.focus) back.focus({ preventScroll: true }); opener = null;
}
document.addEventListener('keydown', (e) => { if (!openSheet) return;
  if (e.key === 'Escape') { e.preventDefault(); if (openSheet.id === 'intro') introDone(); else sheet(openSheet.id, false); return; }
  if (e.key === 'Tab') { const f = [...openSheet.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null); if (!f.length) return;
    const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } });
for (const id of ['settings', 'detail']) $(id).addEventListener('click', (e) => { if (e.target === $(id)) sheet(id, false); });
// (a sheet can be pulled down to close: past 120 px, or a quick flick)
for (const id of ['settings', 'detail']) { const sh = $(id).querySelector('.sheet'); let y0 = null, t0 = 0, dy = 0;
  sh.addEventListener('touchstart', (e) => { y0 = sh.scrollTop <= 0 ? e.touches[0].clientY : null; t0 = performance.now(); dy = 0; }, { passive: true });
  sh.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; sh.style.transition = 'none'; }, { passive: true });
  sh.addEventListener('touchend', () => { if (y0 == null) return; const flick = dy > 40 && dy / (performance.now() - t0) > 0.6; sh.style.transition = 'transform 0.35s cubic-bezier(.32,.72,0,1)'; sh.style.transform = '';
    if (dy > 120 || flick) sheet(id, false); y0 = null; }); }
$('openSettings').onclick = () => sheet('settings', true);
$('closeSettings').onclick = () => sheet('settings', false);
$('introAgain').onclick = (e) => { e.preventDefault(); store.set('geoGuide', ''); sheet('settings', false, true); intro(0); };
// (the slider's filled part)
const fillPct = () => { const r = $('lensSize'); r.style.setProperty('--fillPct', ((r.value - r.min) / (r.max - r.min)) * 100 + '%'); };
$('lensSize').addEventListener('input', fillPct); setTimeout(fillPct, 0);

// ---------- the first-run steps: three short ones, shown once ----------
const VIEWER_ART = '<svg width="220" height="150" viewBox="0 0 280 190" aria-hidden="true"><path d="M40 80 h200 a16 16 0 0 1 16 16 v62 a16 16 0 0 1 -16 16 h-60 l-16 -22 h-48 l-16 22 h-60 a16 16 0 0 1 -16 -16 v-62 a16 16 0 0 1 16 -16 z" fill="#3a3128" stroke="#5d6b75" stroke-width="2"/><rect x="62" y="24" width="156" height="64" rx="10" fill="#14110e" stroke="#d9d1c7" stroke-width="2.5"/><rect x="70" y="31" width="68" height="50" rx="4" fill="#2b3a33"/><rect x="142" y="31" width="68" height="50" rx="4" fill="#2b3a33"/><path d="M76 70 l14 -16 l10 8 l14 -18 l18 26 z" fill="#b0926a"/><path d="M148 70 l14 -16 l10 8 l14 -18 l18 26 z" fill="#b0926a"/><path d="M140 6 v12 m-6 -6 l6 6 l6 -6" stroke="#c9854a" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// (all three drawn the same way: flat shapes on slate, one blue accent)
const ASK_ART = '<svg width="220" height="160" viewBox="0 0 280 190" aria-hidden="true"><rect x="96" y="14" width="88" height="164" rx="16" fill="#14110e" stroke="#d9d1c7" stroke-width="2.5"/><rect x="126" y="24" width="28" height="6" rx="3" fill="#3a3229"/>'
  + [52, 92, 132].map((y) => '<rect x="106" y="' + y + '" width="68" height="30" rx="8" fill="#241e18"/><circle cx="121" cy="' + (y + 15) + '" r="7" fill="none" stroke="#b8afa4" stroke-width="2"/><rect x="134" y="' + (y + 11) + '" width="30" height="8" rx="4" fill="#4e5c66"/>').join('')
  + '<circle cx="196" cy="58" r="16" fill="#c9854a"/><path d="M188 58l6 6 10-11" stroke="#1c1008" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PINCH_ART = '<svg width="220" height="160" viewBox="0 0 280 190" aria-hidden="true"><path d="M30 150 C 70 110, 100 120, 130 96 S 200 60, 250 110 L 250 170 L 30 170 Z" fill="#3a2f22"/><path d="M30 150 C 70 110, 100 120, 130 96 S 200 60, 250 110" fill="none" stroke="#b0926a" stroke-width="2.5"/>'
  + '<circle cx="140" cy="62" r="17" fill="none" stroke="#f0ebe4" stroke-width="3.5"/><circle cx="140" cy="62" r="3" fill="#f0ebe4"/><path d="M140 79 v14" stroke="#c9854a" stroke-width="2" stroke-dasharray="3 4"/><ellipse cx="140" cy="98" rx="12" ry="4" fill="none" stroke="#c9854a" stroke-width="2.5"/>'
  + '<path d="M200 150 c -6 -14 -2 -30 8 -36 l 8 -4 c 6 -3 12 2 10 8 l -6 12 M 210 112 l -14 -18 c -3 -4 2 -9 6 -6 l 18 16" fill="none" stroke="#d9d1c7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="198" cy="92" r="4" fill="#c9854a"/></svg>';
// (the guided first 30 s) the steps follow what you control with: the controller by default, hands as the option
const pad = () => document.body.dataset.cw !== 'hands';
const STEPS = [
  { get title() { return pad() ? 'Allow two things' : 'Allow three things'; }, get text() { return pad() ? 'Motion, so the view follows your head. Location, for Where I am.' : 'Motion, so the view follows your head. Camera, so it sees your hand. Location, for Where I am.'; }, art: ASK_ART },
  { title: 'Slide the phone into the viewer', text: 'Screen towards your eyes. The picture turns itself the right way up.', art: VIEWER_ART },
  { get title() { return pad() ? 'Then the controller shows you' : 'Look, then pinch'; }, get text() { return pad() ? 'The first time, five quick steps in the viewer teach each button by doing it. A picks, B goes back.' : 'Put the ring on a spot and pinch to stand there, or press the viewer\'s button. Look down for places and tools.'; }, art: PINCH_ART },
];
let step = 0;
function intro(n) {
  step = n; const s = STEPS[n]; sheet('intro', true);
  $('introTitle').textContent = s.title; $('introDots').setAttribute('aria-label', 'Step ' + (n + 1) + ' of ' + STEPS.length); $('introText').textContent = s.text; $('introArt').innerHTML = s.art;
  [...$('introDots').children].forEach((d, i) => { d.className = i === n ? 'now' : i < n ? 'done' : ''; });
  $('introBack').hidden = n === 0;
  $('introNext').textContent = n === STEPS.length - 1 ? 'Done' : 'Continue';
}
function introDone() { sheet('intro', false); store.set('geoIntro', '1'); }
$('introNext').onclick = () => (step < STEPS.length - 1 ? intro(step + 1) : introDone());
$('introSkip').onclick = introDone;
$('introBack').onclick = () => { if (step > 0) intro(step - 1); };
$('howTo').onclick = () => { store.set('geoGuide', ''); intro(0); }; /* (and the guide in the viewer shows again next Start) */
if (!AUTO && !store.get('geoIntro')) intro(0);

// ---------- after a run: the place, how long, how smooth; the full report folded away ----------
new MutationObserver(() => { if ($('out').hidden) return; const t = $('txt').value, secs = (t.match(/, (\d+) s\n/) || [])[1], fps = (t.match(/Pictures a second: ([\d.]+)/) || [])[1], how = (t.match(/In short: (smooth|mostly smooth|not smooth)/) || [])[1];
  $('outPlace').textContent = $('site').value === 'here' ? 'Where I am' : nameOf($('site').value).name;
  $('outSum').textContent = [secs ? secs + ' s' : '', fps ? Math.round(fps) + ' pictures a second' : '', how || ''].filter(Boolean).join(' · ');
  const st = [[ICON.timer, 'Time', secs ? secs + ' s' : ''], [ICON.gauge, 'Speed', fps ? Math.round(fps) + ' /s' : '']].filter((x) => x[2]);
  $('outStats').innerHTML = st.map(([d, l, v]) => '<div><svg class="i" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg><dt>' + l + '</dt><dd>' + v + '</dd></div>').join(''); $('outStats').hidden = !st.length;
  startReady(); }).observe($('out'), { attributes: true, attributeFilter: ['hidden'] });

// ---------- Start: says it is starting, and cannot be pressed twice ----------
let startTimer = 0;
function startReady() { clearTimeout(startTimer); const g = $('go'); g.disabled = false; g.querySelector('span').textContent = g.dataset.label || 'Start in the viewer'; /* (0.11.32: Enter VR on a headset, src/xr.js) */ }
$('go').addEventListener('click', () => { const g = $('go'); g.disabled = true; g.querySelector('span').textContent = 'Starting...'; startTimer = setTimeout(startReady, 15000); });
new MutationObserver(() => { if ($('panel').hidden) startReady(); }).observe($('panel'), { attributes: true, attributeFilter: ['hidden'] });

// ---------- the speed figures in the viewer: off unless asked for ----------
$('showSpeed').checked = store.get('geoSpeed') === '1'; $('showSpeed').addEventListener('change', () => store.set('geoSpeed', $('showSpeed').checked ? '1' : '0'));

// ---------- the picture's look (Clear day unless another was chosen): src/main.js keeps it, as geoLook ----------
function lookMark() { const v = store.get('geoLook') || 'clear'; for (const b of $('lookBox').children) b.setAttribute('aria-pressed', b.dataset.look === v ? 'true' : 'false'); }
for (const b of $('lookBox').children) b.onclick = () => { if (window.geoVR && window.geoVR.setLook) window.geoVR.setLook(b.dataset.look); else store.set('geoLook', b.dataset.look); lookMark(); };
lookMark();
$('openSettings').addEventListener('click', lookMark); /* (the look may have changed in the viewer, or by the L key) */
// ---------- (0.8.3) Settings > Offline: save a place's terrain, photos and geology on the phone ----------
// The work is src/packs.js's; this only shows it. Saving runs here on the start page, never in the viewer.
import { supported, planPack, savePack, deletePack, listPacks, storageInfo, mb } from './packs.js';
const off = { km: 3, run: null, touched: false }, offLayers = { imagery: 'offImagery', geology: 'offGeology' };
const offPlace = () => { const k = $('site').value, s = SITES[k] || {}, fix = k === 'here' && window.geoVR && window.geoVR.fix ? window.geoVR.fix() : null;
  return { key: k, name: k === 'here' ? 'Where I am' : (s.name || k).split(',')[0], tiles: s.tiles, fix: fix ? { lat: fix.lat, lon: fix.lon } : null }; };
const offOpts = () => ({ layers: Object.entries(offLayers).filter(([, id]) => $(id).checked).map(([k]) => k), detailKm: off.km });
const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function offWarn(t) { $('offWarn').textContent = t || ''; $('offWarn').hidden = !t; }
async function offRefresh() {
  const ok = supported(); if (!ok) $('offOldText').textContent = window.Capacitor ? 'Saving maps for offline is not available in this version of the app. It works in Safari.' : 'Saving maps for offline needs a newer browser than this one.'; $('offOld').hidden = ok; $('offMain').hidden = !ok; if (!ok) { $('offList').hidden = true; return; }
  if (!off.touched) { let g = {}; try { g = JSON.parse(store.get('geoLayers') || '{}') || {}; } catch (e) {} for (const [k, id] of Object.entries(offLayers)) $(id).checked = !!g[k]; }
  const pl = offPlace(); $('offPlace').textContent = pl.name; $('offSave').disabled = !!off.run; $('offSave').textContent = off.run ? 'Saving...' : 'Save for offline';
  if (!off.run) {
    if (pl.key === 'here' && !pl.fix) { $('offLine').textContent = 'The size shows once your location is known.'; offWarn('Where I am needs your location first. Press Save and allow it.'); }
    else { const p = planPack(pl, offOpts()); $('offLine').textContent = 'About ' + mb(p.bytes).replace('< 1 MB', '1 MB') + ' (' + p.urls.length + ' tiles' + (pl.key === 'here' ? '' : ', and the place itself is already in the page') + ').'; offWarn(''); } }
  const info = await storageInfo(); $('offStore').textContent = info ? 'This phone: ' + mb(info.used) + ' used by this site, about ' + mb(info.free) + ' free.' : '';
  const l = listPacks(), box = $('offList'); box.hidden = !l.length; box.textContent = '';
  for (const p of l.sort((a, b) => b.when - a.when)) { const r = document.createElement('div'), t = document.createElement('span'), n = document.createElement('span'), g = document.createElement('small'), bd = document.createElement('span'), d = document.createElement('button'); r.className = 'item saved'; bd.className = 'body';
    n.textContent = p.name; g.className = 'tag'; g.textContent = 'Saved · ' + mb(p.bytes) + ' · ' + day(p.when) + (p.failed ? ' · ' + p.failed + ' tiles did not save' : ''); t.append(n, g);
    d.type = 'button'; d.className = 'textbtn'; d.textContent = 'Delete'; d.setAttribute('aria-label', 'Delete ' + p.name); d.onclick = async () => { d.disabled = true; await deletePack(p.key); offRefresh(); }; bd.append(t, d); r.append(bd); box.appendChild(r); }
}
for (const b of document.querySelectorAll('#offMain .seg button')) b.onclick = () => { off.km = +b.dataset.km; for (const x of document.querySelectorAll('#offMain .seg button')) x.setAttribute('aria-pressed', String(x === b)); offRefresh(); };
for (const id of Object.values(offLayers)) $(id).addEventListener('change', () => { off.touched = true; offRefresh(); });
$('openSettings').addEventListener('click', offRefresh);
$('offSave').onclick = async () => {
  if (off.run) return; offWarn(''); let pl = offPlace();
  if (pl.key === 'here' && !pl.fix) { $('offSave').disabled = true; $('offSave').textContent = 'Finding where you are...'; const f = window.geoVR && window.geoVR.findMe ? await window.geoVR.findMe() : null; if (!f) { offRefresh(); offWarn('Needs your location first. Allow it for this site, or choose a place.'); return; } pl = offPlace(); }
  const ac = new AbortController(); off.run = ac; $('offProg').hidden = false; $('offFill').style.width = '0'; $('offSave').disabled = true; $('offSave').textContent = 'Saving...'; $('offProgText').textContent = 'Starting';
  let res = null, bad = '';
  try { res = await savePack(pl, offOpts(), (p) => { $('offFill').style.width = (p.total ? Math.round((100 * p.done) / p.total) : 100) + '%'; $('offProgText').textContent = p.done + ' of ' + p.total + ' tiles' + (p.failed ? ', ' + p.failed + ' did not save' : ''); }, ac.signal); }
  catch (e) { bad = (e && e.message) || 'it failed'; }
  off.run = null; $('offProg').hidden = true; await offRefresh();
  if (bad) offWarn(/quota|storage|full/i.test(bad) ? 'No room left on the phone for this place. Try a smaller detail size, fewer layers, or delete a saved place.' : 'Could not save: ' + bad);
  else if (res && res.failed) offWarn(res.failed + ' tiles did not save (no signal, or no map there). The rest are saved.');
};
$('offStop').onclick = () => { if (off.run) off.run.abort(); };
