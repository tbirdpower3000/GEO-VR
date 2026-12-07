// The start page's look and feel (0.5.0, reviewed 0.5.1): the place cards, the settings sheet, the three first-run steps, and the box
// that says what went wrong and what to do. src/main.js still owns the work; this file only watches what it writes
// (the hidden place list, the message, the hand finder's note) and shows it, so the two can change apart.
const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const AUTO = Q.get('auto') === '1';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const svg = (body, size = 40, stroke = '#6cc4e6') => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="' + stroke + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
const inApp = !!(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'ios');
const GPS_ICON = svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>');

// ---------- the place cards, made from the hidden list main.js fills ----------
let SITES = {};
fetch('demo/sites/sites.json').then((r) => r.json()).then((s) => { SITES = s; cards(); }).catch(() => {});
function cards() {
  const sel = $('site'), box = $('places'); if (!sel.options.length) return;
  box.textContent = '';
  for (const o of sel.options) {
    const s = SITES[o.value], b = document.createElement('button'); b.className = 'place'; b.type = 'button'; b.dataset.key = o.value;
    const pic = document.createElement('span'); pic.className = 'pic';
    const t = document.createElement('span'); t.className = 'txt'; const name = document.createElement('b'), sub = document.createElement('small');
    if (o.value === 'here') { pic.classList.add('gps'); pic.innerHTML = GPS_ICON; name.textContent = 'Where I am'; sub.textContent = 'Uses your location'; }
    else { pic.style.backgroundImage = 'url(assets/places/' + encodeURIComponent(o.value) + '.jpg)'; const [n, r] = (s ? s.name : o.textContent).split(','); name.textContent = n.trim();
      sub.textContent = (r ? r.trim() : '') + (s && s.sizeM ? (r ? ' · ' : '') + Math.round(s.sizeM / 1000) + ' km' : ''); }
    t.append(name, sub); b.append(pic, t);
    b.onclick = () => { sel.value = o.value; sel.dispatchEvent(new Event('change')); mark(); clearProblem(); };
    box.appendChild(b);
  }
  mark();
}
function mark() { const v = $('site').value; for (const b of $('places').children) b.setAttribute('aria-pressed', b.dataset.key === v ? 'true' : 'false'); }
new MutationObserver(cards).observe($('site'), { childList: true });
// (while the list loads: four quiet cards in place of a blank space)
if (!$('site').options.length) for (let i = 0; i < 4; i++) { const g = document.createElement('div'); g.className = 'place ghost'; g.setAttribute('aria-hidden', 'true'); $('places').appendChild(g); }

// ---------- the problem box: main.js writes its message into #msg; this gives it a title and a way on ----------
function clearProblem() { if ($('msg').textContent) $('msg').textContent = ''; }
function onMsg() {
  const m = $('msg').textContent.trim(), box = $('problem'), acts = $('problemActs'); box.hidden = !m; acts.textContent = ''; if (!/^Finding where you are/.test(m)) startReady();
  $('problemBody').hidden = true; $('problemMore').hidden = true; $('msg').classList.remove('folded'); if (!m) return;
  let title = 'Something needs a look', pickPlace = false;
  if (/^Finding where you are|^Starting ARKit/.test(m)) title = 'One moment';
  else if (/^ARKit did not start/.test(m)) title = 'ARKit did not start';
  else if (/scan|note was not saved/i.test(m)) title = 'Saved scans';
  else if (/Website Settings|tap GEO-VR, then Location/.test(m)) { title = 'Location is off'; pickPlace = true; $('problemBody').textContent = 'GEO-VR needs your location for Where I am.'; $('problemBody').hidden = false;
    $('msg').classList.add('folded'); $('problemSteps').textContent = m; $('problemMore').hidden = false; $('problemMore').open = false; } /* (the steps fold away behind "How to turn it on") */
  else if (/GPS gave no position/.test(m)) { title = 'No GPS position yet'; pickPlace = true; }
  else if (/motion sensor/i.test(m)) title = 'Motion is needed';
  else if (/places has not loaded|places could not load/.test(m)) title = 'The places did not load';
  else if (/OffscreenCanvas/.test(m)) title = 'This browser is too old';
  else if (/view stopped|lost|device/i.test(m)) title = 'The view stopped';
  $('problemTitle').textContent = title; requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  box.querySelector('svg').style.display = title === 'One moment' ? 'none' : '';
  const act = (label, fn, go) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (go) b.className = 'go'; b.onclick = fn; acts.appendChild(b); };
  if (/tap GEO-VR, then Location/.test(m) && inApp) act('Open Settings', () => { location.href = 'app-settings:'; }, true); /* (iOS's own link to this app's page in Settings) */
  if (pickPlace) { const first = [...$('site').options].find((o) => o.value !== 'here');
    if (first) act('Pick ' + first.textContent.split(',')[0] + ' instead', () => { $('site').value = first.value; $('site').dispatchEvent(new Event('change')); mark(); clearProblem(); }, false); }
  if (/places has not loaded|places could not load|view stopped/.test(m)) act('Try again', () => location.reload(), true);
}
new MutationObserver(onMsg).observe($('msg'), { childList: true, characterData: true, subtree: true });

// ---------- the chips: hand pinch and lenses ----------
function onHand() { const c = $('handNote'), t = c.textContent; c.className = 'chip ' + (/ready/i.test(t) && !/Getting/.test(t) ? 'on' : /^Getting/.test(t) ? 'wait' : 'idle'); } /* (pinch off is a normal state, not a fault: grey, not ember) */
new MutationObserver(onHand).observe($('handNote'), { childList: true, characterData: true, subtree: true });
function onLens() { const on = $('lensOn').checked; $('lensChip').className = 'chip ' + (on ? 'on' : 'idle'); $('lensChip').textContent = on ? 'Cardboard lenses' : 'Lenses off'; }
$('lensOn').addEventListener('change', onLens); setTimeout(onLens, 0);

// ---------- the settings sheet ----------
// a sheet is a dialog: focus goes into it, stays in it, Escape closes it, and focus goes back where it was
let opener = null, openSheet = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const sheet = (id, on) => { const el = $(id); if (on === !el.hidden) return; el.hidden = !on; $('panel').inert = on;
  if (on) { opener = document.activeElement; openSheet = el; el.querySelector('.sheet').focus({ preventScroll: true }); } /* (the sheet itself takes focus, so no button looks pressed when it opens) */
  else { openSheet = null; if (opener && opener.focus) opener.focus({ preventScroll: true }); opener = null; } };
document.addEventListener('keydown', (e) => { if (!openSheet) return;
  if (e.key === 'Escape') { e.preventDefault(); if (openSheet.id === 'intro') introDone(); else sheet(openSheet.id, false); return; }
  if (e.key === 'Tab') { const f = [...openSheet.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null); if (!f.length) return;
    const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } });
$('openSettings').onclick = () => { $('ver2').textContent = $('ver').textContent.replace(/^Version /, ''); sheet('settings', true); };
$('closeSettings').onclick = () => sheet('settings', false);
$('settings').addEventListener('click', (e) => { if (e.target === $('settings')) sheet('settings', false); });
$('introAgain').onclick = (e) => { e.preventDefault(); sheet('settings', false); intro(0); };

// ---------- the first-run steps: three short ones, shown once ----------
const VIEWER_ART = '<svg width="220" height="140" viewBox="0 0 280 190" aria-hidden="true"><path d="M40 80 h200 a16 16 0 0 1 16 16 v62 a16 16 0 0 1 -16 16 h-60 l-16 -22 h-48 l-16 22 h-60 a16 16 0 0 1 -16 -16 v-62 a16 16 0 0 1 16 -16 z" fill="#3a2f22" stroke="#8c6a3e" stroke-width="2"/><rect x="62" y="24" width="156" height="64" rx="10" fill="#0d1316" stroke="#c9d3d9" stroke-width="2.5"/><rect x="70" y="31" width="68" height="50" rx="4" fill="#2b3a33"/><rect x="142" y="31" width="68" height="50" rx="4" fill="#2b3a33"/><path d="M76 70 l14 -16 l10 8 l14 -18 l18 26 z" fill="#b0926a"/><path d="M148 70 l14 -16 l10 8 l14 -18 l18 26 z" fill="#b0926a"/><path d="M140 6 v12 m-6 -6 l6 6 l6 -6" stroke="#f5a524" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// (all three drawn the same way: flat shapes on slate, one amber accent)
const ASK_ART = '<svg width="220" height="150" viewBox="0 0 280 190" aria-hidden="true"><rect x="96" y="14" width="88" height="164" rx="16" fill="#0d1316" stroke="#c9d3d9" stroke-width="2.5"/><rect x="126" y="24" width="28" height="6" rx="3" fill="#2c3a44"/>'
  + [52, 92, 132].map((y, i) => '<rect x="106" y="' + y + '" width="68" height="30" rx="8" fill="#18222a"/><circle cx="121" cy="' + (y + 15) + '" r="7" fill="none" stroke="#6cc4e6" stroke-width="2"/><rect x="134" y="' + (y + 11) + '" width="30" height="8" rx="4" fill="#4e5c66"/>').join('')
  + '<circle cx="196" cy="58" r="16" fill="#f5a524"/><path d="M188 58l6 6 10-11" stroke="#1a1200" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PINCH_ART = '<svg width="220" height="150" viewBox="0 0 280 190" aria-hidden="true"><path d="M30 150 C 70 110, 100 120, 130 96 S 200 60, 250 110 L 250 170 L 30 170 Z" fill="#3a2f22"/><path d="M30 150 C 70 110, 100 120, 130 96 S 200 60, 250 110" fill="none" stroke="#b0926a" stroke-width="2.5"/>'
  + '<circle cx="140" cy="62" r="17" fill="none" stroke="#e8edf0" stroke-width="3.5"/><circle cx="140" cy="62" r="3" fill="#e8edf0"/><path d="M140 79 v14" stroke="#f5a524" stroke-width="2" stroke-dasharray="3 4"/><ellipse cx="140" cy="98" rx="12" ry="4" fill="none" stroke="#f5a524" stroke-width="2.5"/>'
  + '<path d="M200 150 c -6 -14 -2 -30 8 -36 l 8 -4 c 6 -3 12 2 10 8 l -6 12 M 210 112 l -14 -18 c -3 -4 2 -9 6 -6 l 18 16" fill="none" stroke="#6cc4e6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="198" cy="92" r="4" fill="#f5a524"/></svg>';
const STEPS = [
  { short: 'Allow motion, camera and location', title: 'The phone will ask to use three things', text: 'Motion, so the view follows your head. The camera, so it sees your hand. Location, for Where I am. Choose Allow for each.',
    art: ASK_ART },
  { short: 'Slide it into the viewer', title: 'Slide it into the viewer', text: 'Screen towards your eyes. The picture turns itself the right way up.', art: VIEWER_ART },
  { short: 'Look at a spot and pinch', title: 'Look, then pinch', text: 'Put the ring on a spot and pinch to stand there, or press the viewer\'s button. Look down at your feet for the places.',
    art: PINCH_ART },
];
let step = 0;
function intro(n) {
  step = n; const s = STEPS[n]; sheet('intro', true);
  $('introTitle').textContent = s.title; $('introDots').setAttribute('aria-label', 'Step ' + (n + 1) + ' of ' + STEPS.length); $('introText').textContent = s.text; $('introArt').innerHTML = s.art;
  [...$('introDots').children].forEach((d, i) => { d.className = i === n ? 'now' : i < n ? 'done' : ''; });
  $('introBack').hidden = n === 0;
  $('introNext').textContent = n === STEPS.length - 1 ? 'Got it' : 'Next';
}
function introDone() { sheet('intro', false); store.set('geoIntro', '1'); }
$('introNext').onclick = () => (step < STEPS.length - 1 ? intro(step + 1) : introDone());
$('introSkip').onclick = introDone;
$('introBack').onclick = () => { if (step > 0) intro(step - 1); };
$('howTo').onclick = () => intro(0);
if (!AUTO && !store.get('geoIntro')) intro(0);

// ---------- after a run: one line, with the full report folded away ----------
new MutationObserver(() => { if ($('out').hidden) return; const t = $('txt').value, secs = (t.match(/, (\d+) s\n/) || [])[1], fps = (t.match(/Pictures a second: ([\d.]+)/) || [])[1];
  $('outSum').textContent = (secs ? secs + ' s' : '') + (fps ? ', ' + fps + ' pictures a second' : ''); startReady(); }).observe($('out'), { attributes: true, attributeFilter: ['hidden'] });

// ---------- Start: says it is starting, and cannot be pressed twice ----------
let startTimer = 0;
function startReady() { clearTimeout(startTimer); const g = $('go'); g.disabled = false; g.querySelector('span').textContent = 'Start in the viewer'; }
$('go').addEventListener('click', () => { const g = $('go'); g.disabled = true; g.querySelector('span').textContent = 'Starting...'; startTimer = setTimeout(startReady, 15000); });
new MutationObserver(() => { if ($('panel').hidden) startReady(); }).observe($('panel'), { attributes: true, attributeFilter: ['hidden'] });

// ---------- the speed figures in the viewer: off unless asked for ----------
$('showSpeed').checked = store.get('geoSpeed') === '1'; $('showSpeed').addEventListener('change', () => store.set('geoSpeed', $('showSpeed').checked ? '1' : '0'));
