// (0.11.25) Microscope page (scope.html): drive the Pi microscope from the phone or a computer, without the headset.
// Brian, 15 Dec 2026: "can i also operate it". The same Pi helper and commands as the headset view (src/microscope.js):
// the live picture (one asked for at a time, each newer than the last), hold-to-move buttons and keys for focus and the
// stage (a move every 125 ms while held, a stop on letting go; the Pi stops on its own 0.5 s after the last), zoom on
// the Pi's camera, the light, snapshots (saved on the Pi). The address and key are Settings, Microscope's (this device).
import { scopeSaved, scopeFromHash } from './microscope.js';
const $ = (id) => document.getElementById(id);
const SEND_MS = 125, FINE = 0.3;
const st = { url: '', key: '', info: null, cam: 0, seq: -1, zoom: 1, light: 0.6, lightOn: true, fast: false, held: {}, shown: 0, snaps: 0, gen: 0 };
const hdr = () => ({ 'X-Geo-Key': st.key });
async function ask(path, body) {
  const r = await fetch(st.url + path, body ? { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: hdr(), cache: 'no-store' });
  if (r.status === 401) throw new Error('The key is wrong (Settings, Microscope).'); if (!r.ok) throw new Error('The microscope answered ' + r.status + '.'); return r; }
const say = (t, bad) => { $('state').textContent = t; $('state').classList.toggle('bad', !!bad); };
const words = (e) => { const m = (e && e.message) || String(e); return /key/.test(m) ? m : /fetch|NetworkError|Load failed/i.test(m) ? 'No answer from ' + st.url + '. Is the Pi on, geo_pi.py running, and Tailscale on in this device?' : m; };
let busy = false, waiting = null;
function send(m) { if (busy) { waiting = m; return; } busy = true;
  ask('/cmd', m).then((r) => r.json()).then((a) => { if (m.cmd === 'snap' && a.snap) { st.snaps++; say('Snapshot saved on the Pi: ' + a.snap); } if (a.zoom) st.zoom = a.zoom;
    if (m.cmd === 'zero') say(a.zeroed && a.zeroed.length ? 'Step count set to 0 here: ' + a.zeroed.map((k) => k === 'y' ? 'Y' : k === 'x' ? 'X' : 'focus').join(' and ') + '. The motors did not move.' : 'Nothing to zero (a servo always counts from its middle).'); })
    .catch((e) => say(m.cmd === 'zero' && /answered 400/.test(e.message) ? 'This Pi\'s helper is older: it updates itself within 5 minutes, then Zero works.' : words(e), true)).finally(() => { busy = false; if (waiting) { const n = waiting; waiting = null; send(n); } }); }
// what is held (buttons and keys together) becomes one move; nothing held, one stop
let moveAt = 0, moving = false;
function moveNow() { const k = st.fast ? 1 : FINE, mv = { x: 0, y: 0, focus: 0 }; let any = false;
  for (const id in st.held) { const [ax, d] = st.held[id]; if (st.info && st.info[ax]) { mv[ax] += d * k; any = true; } }
  if (any) { moving = true; moveAt = performance.now(); send({ cmd: 'move', ...mv }); } else if (moving) { moving = false; send({ cmd: 'stop' }); } }
setInterval(() => { if (moving && performance.now() - moveAt >= SEND_MS) moveNow(); }, SEND_MS / 2);
const hold = (id, ax, d) => { st.held[id] = [ax, d]; moveNow(); }, free = (id) => { if (st.held[id]) { delete st.held[id]; moveNow(); } };
function stopAll() { st.held = {}; moveNow(); }
const zoom = (f) => { st.zoom = Math.max(1, Math.min(8, st.zoom * f)); send({ cmd: 'zoom', cam: st.cam, zoom: Math.round(st.zoom * 100) / 100 }); say('Zoom ' + st.zoom.toFixed(1) + 'x'); };
const light = (d) => { if (!st.info || !st.info.light) return; if (d === 0) st.lightOn = !st.lightOn; else { st.light = Math.max(0.05, Math.min(1, st.light + d)); st.lightOn = true; }
  send({ cmd: 'light', level: st.lightOn ? Math.round(st.light * 100) / 100 : 0 }); $('lOn').textContent = st.lightOn ? 'On' : 'Off'; $('lOn').classList.toggle('on', st.lightOn); say('Light ' + (st.lightOn ? Math.round(st.light * 100) + '%' : 'off')); };
const snap = () => { send({ cmd: 'snap', cam: st.cam }); $('pic').classList.add('flash'); setTimeout(() => $('pic').classList.remove('flash'), 250); };
const camera = () => { if (!st.info || st.info.cams.length < 2) return; st.cam = (st.cam + 1) % st.info.cams.length; st.seq = -1; st.zoom = 1; $('cam').textContent = 'Camera ' + (st.cam + 1); };
const speed = (on) => { st.fast = on; $('speed').textContent = on ? 'Fast' : 'Fine'; $('speed').setAttribute('aria-pressed', String(on)); $('speed').classList.toggle('on', on); if (moving) moveNow(); };
let url = '';
async function frames(my) { let wait = 0, fails = 0;
  while (my === st.gen) { if (wait) await new Promise((r) => setTimeout(r, wait));
    try { const r = await ask('/cam/' + st.cam + '/frame?after=' + st.seq); const seq = +r.headers.get('X-Seq'); const b = await r.blob(); if (my !== st.gen) return;
      if (seq > st.seq) { st.seq = seq; const u = URL.createObjectURL(b); $('img').src = u; if (url) URL.revokeObjectURL(url); url = u; st.shown++; }
      if (fails) say(st.info.name + ': the picture is back.'); wait = 0; fails = 0; }
    catch (e) { fails++; wait = Math.min(4000, 250 * fails); if (fails === 3) say(words(e) + ' Trying again.', true); } } }
async function start() {
  scopeFromHash(); const s = scopeSaved();
  if (!s) { say('No microscope set up yet: in GEO-VR, Settings, Microscope (docs/PI-MICROSCOPE.md says how).', true); return; }
  st.url = s.url; st.key = s.key || '';
  try { st.info = await (await ask('/info')).json(); } catch (e) { say(words(e), true); setTimeout(start, 4000); return; }
  try { const s2 = await (await ask('/state')).json(); if (s2.light > 0) st.light = s2.light; else if (s2.light === 0) st.lightOn = false; } catch (e) {} /* (start from the Pi's own light level) */
  if (!st.info.cams.length) { say('The Pi answered, but no camera started on it.', true); return; }
  $('gFocus').hidden = !st.info.focus; $('gY').hidden = !st.info.y; $('gX').hidden = !st.info.x; $('gLight').hidden = !st.info.light; $('cam').hidden = st.info.cams.length < 2;
  $('lOn').textContent = st.lightOn ? 'On' : 'Off'; $('lOn').classList.toggle('on', st.lightOn);
  say(st.info.name + (st.info.fake ? ' (made-up)' : '') + ': connected.'); frames(++st.gen); }
// buttons: held with a finger, a mouse or a pen
for (const b of document.querySelectorAll('[data-move]')) { const id = 'b' + b.dataset.move + b.dataset.dir;
  b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); hold(id, b.dataset.move, +b.dataset.dir); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => free(id)); }
$('zIn').onclick = () => zoom(1.25); $('zOut').onclick = () => zoom(0.8); $('lUp').onclick = () => light(0.1); $('lDown').onclick = () => light(-0.1); $('lOn').onclick = () => light(0);
$('snap').onclick = snap; $('cam').onclick = camera;
// (17 Dec) Brian: "can we reset the counter to zero": the Pi counts each motor's steps from 0 where it is now (nothing moves)
$('zero').onclick = () => { stopAll(); send({ cmd: 'zero' }); }; $('speed').onclick = () => speed(!st.fast);
// keys
const KEYS = { ArrowUp: ['focus', 1], ArrowDown: ['focus', -1], ArrowRight: ['y', 1], ArrowLeft: ['y', -1] };
addEventListener('keydown', (e) => { if (e.key === 'Shift') speed(true);
  if (KEYS[e.key]) { e.preventDefault(); if (!e.repeat) hold('k' + e.key, ...KEYS[e.key]); return; } if (e.repeat) return;
  if (e.key === '+' || e.key === '=') zoom(1.25); else if (e.key === '-') zoom(0.8); else if (e.key === 'l' || e.key === 'L') light(0); else if (e.key === ']') light(0.1); else if (e.key === '[') light(-0.1);
  else if (e.key === ' ') { e.preventDefault(); snap(); } else if (e.key === 'c' || e.key === 'C') camera(); });
addEventListener('keyup', (e) => { if (e.key === 'Shift') speed(false); if (KEYS[e.key]) free('k' + e.key); });
addEventListener('blur', stopAll); document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
addEventListener('pagehide', () => { if (st.url) fetch(st.url + '/cmd', { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: '{"cmd":"stop"}', keepalive: true }).catch(() => {}); });
// (16 Dec) the Pi's pins (Brian: "read what pins are being utlized ... and can we get voltages"): the helper's /pins, read
// with pinctrl on the Pi every 2 s while the box is open. GPIO pins are digital: high is about 3.3 V, low 0 V.
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const pinCell = (r) => { const d = document.createElement('div');
  d.className = 'pin' + (r.power ? (r.power === '5V' ? ' p5' : r.power === '3V3' ? ' p3' : ' gnd') : r.high ? ' hi' : '') + (r.used ? ' used' : '');
  const what = r.power ? r.power : 'GPIO' + r.gpio + (r.used ? ' <em>' + esc(r.used) + '</em>' : '') + (r.mode ? ' · ' + esc(r.mode) : '');
  const v = r.volts == null ? '?' : r.volts.toFixed(1) + ' V';
  d.innerHTML = '<i></i><span><b>' + r.pin + '</b> ' + what + '</span><small>' + v + '</small>'; return d; };
let pinsAt = 0;
async function pins() { if (!$('pinsBox').open || !st.info) return; pinsAt = Date.now();
  try { const j = await (await ask('/pins')).json(); $('pinGrid').replaceChildren(...j.pins.map(pinCell));
    $('pinNote').textContent = (j.source === 'made-up' ? 'Made-up pins (the test microscope)' : j.source ? 'Read with ' + j.source + ' on the Pi' : 'The Pi could not read its pins (pinctrl missing)') + '. ' + j.note + ' Outlined: used by the microscope settings.';
    st.pinsShown = j.pins.length;
  } catch (e) { $('pinNote').textContent = /404/.test(e.message) ? 'This Pi\'s helper is older: download geo_pi.py again to see its pins.' : words(e); } }
setInterval(() => { if (Date.now() - pinsAt > 1900) pins(); }, 500); $('pinsBox').addEventListener('toggle', pins);
window.geoScopePage = () => ({ connected: !!st.info, shown: st.shown, snaps: st.snaps, zoom: st.zoom, light: st.lightOn ? st.light : 0, fast: st.fast, cam: st.cam, pins: st.pinsShown || 0 });
start();
