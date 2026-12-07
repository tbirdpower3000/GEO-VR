// The start page's look and feel (0.5.0): the place cards, the settings sheet, the three first-run steps, and the box
// that says what went wrong and what to do. src/main.js still owns the work; this file only watches what it writes
// (the hidden place list, the message, the hand finder's note) and shows it, so the two can change apart.
const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const AUTO = Q.get('auto') === '1';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const svg = (body, size = 40, stroke = '#6cc4e6') => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="' + stroke + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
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

// ---------- the problem box: main.js writes its message into #msg; this gives it a title and a way on ----------
function clearProblem() { if ($('msg').textContent) $('msg').textContent = ''; }
function onMsg() {
  const m = $('msg').textContent.trim(), box = $('problem'), acts = $('problemActs'); box.hidden = !m; acts.textContent = ''; if (!m) return;
  let title = 'Something needs a look', pickPlace = false;
  if (/^Finding where you are/.test(m)) title = 'One moment';
  else if (/Website Settings|tap GEO-VR, then Location/.test(m)) { title = 'Location is off'; pickPlace = true; }
  else if (/GPS gave no position/.test(m)) { title = 'No GPS position yet'; pickPlace = true; }
  else if (/motion sensor/i.test(m)) title = 'Motion is needed';
  else if (/places has not loaded|places could not load/.test(m)) title = 'The places did not load';
  else if (/OffscreenCanvas/.test(m)) title = 'This browser is too old';
  else if (/view stopped|lost|device/i.test(m)) title = 'The view stopped';
  $('problemTitle').textContent = title; requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  box.querySelector('svg').style.display = title === 'One moment' ? 'none' : '';
  const act = (label, fn, go) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (go) b.className = 'go'; b.onclick = fn; acts.appendChild(b); };
  if (pickPlace) { const first = [...$('site').options].find((o) => o.value !== 'here');
    if (first) act('Pick ' + first.textContent.split(',')[0] + ' instead', () => { $('site').value = first.value; $('site').dispatchEvent(new Event('change')); mark(); clearProblem(); }, false); }
  if (/places has not loaded|places could not load|view stopped/.test(m)) act('Try again', () => location.reload(), true);
}
new MutationObserver(onMsg).observe($('msg'), { childList: true, characterData: true, subtree: true });

// ---------- the chips: hand pinch and lenses ----------
function onHand() { const c = $('handNote'), t = c.textContent; c.className = 'chip ' + (/ready/i.test(t) && !/Getting/.test(t) ? 'on' : /^Getting/.test(t) ? 'wait' : 'off'); }
new MutationObserver(onHand).observe($('handNote'), { childList: true, characterData: true, subtree: true });
function onLens() { const on = $('lensOn').checked; $('lensChip').className = 'chip ' + (on ? 'on' : 'off'); $('lensChip').textContent = on ? 'Cardboard lenses' : 'Lenses off'; }
$('lensOn').addEventListener('change', onLens); setTimeout(onLens, 0);

// ---------- the settings sheet ----------
// a sheet is a dialog: focus goes into it, stays in it, Escape closes it, and focus goes back where it was
let opener = null, openSheet = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const sheet = (id, on) => { const el = $(id); if (on === !el.hidden) return; el.hidden = !on; $('panel').inert = on;
  if (on) { opener = document.activeElement; openSheet = el; const f = el.querySelector(FOCUSABLE); if (f) f.focus({ preventScroll: true }); }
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
const STEPS = [
  { short: 'Allow motion, camera and location', title: 'Say yes to three questions', text: 'When you press Start, the phone asks for motion (so the view follows your head), the camera (so it sees your hand) and location (for Where I am).',
    art: svg('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/><path d="M9 9l2 2 4-4"/>', 72, '#6cc4e6') },
  { short: 'Slide it into the viewer', title: 'Slide it into the viewer', text: 'Screen towards your eyes. The picture turns itself the right way up.', art: VIEWER_ART },
  { short: 'Look at a spot and pinch', title: 'Look, then pinch', text: 'Look at a spot on the model and pinch to stand there, or press the viewer\'s button. Look down at your feet for the places: hold the ring still on one to pick it.',
    art: svg('<circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8" fill="#f5a524"/><path d="M4 12a8 8 0 0 1 16 0"/>', 72, '#f5a524') },
];
let step = 0;
function intro(n) {
  step = n; const s = STEPS[n]; sheet('intro', true);
  $('introTitle').textContent = s.title; $('introDots').setAttribute('aria-label', 'Step ' + (n + 1) + ' of ' + STEPS.length); $('introText').textContent = s.text; $('introArt').innerHTML = s.art;
  [...$('introDots').children].forEach((d, i) => { d.className = i === n ? 'now' : i < n ? 'done' : ''; });
  $('introSteps').textContent = '';
  STEPS.forEach((t, i) => { const li = document.createElement('li'); li.className = i === n ? 'now' : i < n ? 'done' : ''; const k = document.createElement('span'); k.className = 'n';
    k.innerHTML = i < n ? svg('<path d="M5 12l5 5L19 7"/>', 14, 'currentColor') : String(i + 1); li.append(k, document.createTextNode(t.short)); $('introSteps').appendChild(li); });
  $('introNext').textContent = n === STEPS.length - 1 ? 'Got it' : 'Next';
}
function introDone() { sheet('intro', false); store.set('geoIntro', '1'); }
$('introNext').onclick = () => (step < STEPS.length - 1 ? intro(step + 1) : introDone());
$('introSkip').onclick = introDone;
$('howTo').onclick = () => intro(0);
if (!AUTO && !store.get('geoIntro')) intro(0);
