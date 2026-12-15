// (0.11.25) Microscope, the page's side: a Raspberry Pi microscope's live picture in the headset, and the controller
// driving it. Brian, 15 Dec 2026: "can we add a way you can remote into a raspberry pi and view its cameras and maybe
// even remote control it" ... "it's for my microscope build actually"; on a card: "Focus plus X/Y stage motors".
// The Pi runs pi/geo_pi.py (setup: docs/PI-MICROSCOPE.md). It is reached by its private Tailscale address (https) and a
// key, both kept on this phone only (localStorage geoScope), typed in Settings, Microscope, or brought by a link the Pi
// prints (#scope=address&k=key: after the #, so it never goes to a web server).
// - Pictures: one asked for at a time, each the first newer than the last (the Pi waits for it), so they come as fast
//   as the camera and the link allow and never pile up; each is made an ImageBitmap here and handed (not copied) to the
//   view (src/view/microscope.js), which draws it on a screen ahead of you.
// - The controller, while the microscope is open (Tools, Look, Microscope): left stick moves the slide (X and Y stage),
//   right stick up and down focuses (fine; press it for coarse), triggers zoom (on the Pi's camera, its own pixels),
//   D-pad up and down: light brighter or dimmer, X: light on or off, D-pad left and right: the other camera, A: a
//   snapshot (saved on the Pi, full size), B: close. LB and Menu do what they always do.
// - Motor commands go about 8 a second while a stick is held; the Pi stops every motor 0.5 s after the last one, so a
//   dropped link or a closed page stops the stage. Letting go sends a stop at once.
const KEY = 'geoScope', SEND_MS = 125, FINE = 0.3;
const st = { on: false, gen: 0, url: '', key: '', info: null, cam: 0, seq: -1, got: 0, shown: 0, fails: 0, lost: false, ms: [], err: '',
  coarse: false, zoom: 1, light: 0.6, lightOn: true, snaps: 0, cmds: 0, cmdFails: 0, moved: { x: 0, y: 0, focus: 0 }, opened: 0, size: '' };
let worker = null, moveAt = 0, moving = false, zoomAt = 0, zoomSent = 1;
export function scopeSaved() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.url ? s : null; } catch (e) { return null; } }
export function scopeSave(url, key) { url = String(url || '').trim().replace(/\/+$/, ''); key = String(key || '').trim();
  if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  try { if (url) localStorage.setItem(KEY, JSON.stringify({ url, key })); else localStorage.removeItem(KEY); } catch (e) {} return { url, key }; }
// a link the Pi printed: index.html#scope=https://name.tailnet.ts.net&k=KEY (kept, then taken out of the address bar)
export function scopeFromHash() { const h = location.hash; if (!/^#scope=/.test(h)) return false; const p = new URLSearchParams(h.slice(1));
  scopeSave(p.get('scope'), p.get('k')); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} return true; }
const hdr = () => ({ 'X-Geo-Key': st.key });
async function ask(path, body) { const r = await fetch(st.url + path, body ? { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: hdr(), cache: 'no-store' });
  if (r.status === 401) throw new Error('the key is wrong (Settings, Microscope)'); if (!r.ok) throw new Error('the microscope answered ' + r.status); return r; }
// Settings, Microscope: Test
export async function scopeTest(url, key) { const was = { url: st.url, key: st.key }; st.url = url; st.key = key;
  try { const i = await (await ask('/info')).json(); return i; } finally { st.url = was.url; st.key = was.key; } }
const say = (title, line, tone) => worker && worker.postMessage({ scopeHint: [title, line, tone || ''] });
// Tools, Microscope: open (or close)
export async function scopeToggle(w) { worker = w; if (st.on) { scopeClose('closed'); return; }
  const s = scopeSaved(); if (!s) { say('Microscope', 'No microscope set up yet. On the phone: Settings, Microscope (docs/PI-MICROSCOPE.md says how).', 'alert'); return; }
  st.url = s.url; st.key = s.key || ''; st.on = true; st.opened++; const my = ++st.gen; st.seq = -1; st.err = ''; st.lost = false;
  w.postMessage({ scopeOn: { name: 'Microscope', loading: true } });
  try { st.info = await (await ask('/info')).json(); } catch (e) { if (my !== st.gen) return; st.err = netWords(e); st.on = false; w.postMessage({ scopeOn: false }); say('Microscope not reached', st.err, 'alert'); return; }
  if (my !== st.gen) return; st.cam = Math.min(st.cam, Math.max(0, st.info.cams.length - 1));
  if (!st.info.cams.length) { st.on = false; w.postMessage({ scopeOn: false }); say('Microscope', 'The Pi answered, but no camera started on it. On the Pi: check the camera ribbon, then restart geo_pi.py.', 'alert'); return; }
  w.postMessage({ scopeOn: { name: st.info.name, cam: st.cam, cams: st.info.cams.length } }); say(st.info.name, helpLine());
  frames(my); }
const helpLine = () => [st.info.x || st.info.y ? 'Left stick: slide' : '', st.info.focus ? 'right stick: focus (press: coarse)' : '', 'triggers: zoom', st.info.light ? 'D-pad up/down, X: light' : '',
  st.info.cams.length > 1 ? 'D-pad left/right: camera' : '', 'A: snapshot', 'B: close'].filter(Boolean).join(' · ');
function netWords(e) { const m = (e && e.message) || String(e); return /key/.test(m) ? m : /Failed to fetch|NetworkError|Load failed/i.test(m)
  ? 'No answer from ' + st.url + '. Is the Pi on, geo_pi.py running, and Tailscale on in this phone?' : m; }
async function frames(my) { let wait = 0;
  while (my === st.gen) { if (wait) await new Promise((r) => setTimeout(r, wait)); if (my !== st.gen) return; const t0 = performance.now();
    try { const r = await ask('/cam/' + st.cam + '/frame?after=' + st.seq); const seq = +r.headers.get('X-Seq'); st.size = r.headers.get('X-Size') || st.size; const b = await createImageBitmap(await r.blob());
      if (my !== st.gen) { b.close(); return; } st.got++; if (seq <= st.seq) { b.close(); continue; } st.seq = seq; st.ms.push(performance.now() - t0); if (st.ms.length > 300) st.ms.shift();
      worker.postMessage({ scopeFrame: b }, [b]); st.shown++; wait = 0; st.err = ''; if (st.lost) { st.lost = false; say(st.info.name, 'Back: the picture is coming again.'); } st.fails = 0; }
    catch (e) { if (my !== st.gen) return; st.fails++; st.err = netWords(e); wait = Math.min(4000, 250 * st.fails);
      if (st.fails === 3 && !st.lost) { st.lost = true; moving = false; say('Microscope: no picture', st.err + ' Trying again.', 'alert'); } } } }
// one command; a move sent while another is on its way replaces the one waiting (the newest stick wins)
let busy = false, waiting = null;
function send(m) { if (!st.on) return; if (busy) { waiting = m; return; } busy = true; st.cmds++;
  ask('/cmd', m).then((r) => r.json()).then((a) => { if (m.cmd === 'snap' && a.snap) { st.snaps++; say('Snapshot saved', 'On the Pi: ' + a.snap + ' (' + st.snaps + ' this run).'); }
    if (m.cmd === 'zoom' && a.zoom) st.zoom = a.zoom; }).catch((e) => { st.cmdFails++; if (m.cmd === 'snap') say('Snapshot not saved', netWords(e), 'alert'); })
    .finally(() => { busy = false; if (waiting) { const n = waiting; waiting = null; send(n); } }); }
// the controller, while open: called by src/main.js padRead each picture. g: { lx, ly, rx, ry, lt, rt, dt }, press(i)
export function scopePad(g, press, hit) { if (!st.on || !st.info) return;
  const k = st.coarse ? 1 : FINE, mv = { x: st.info.x ? g.lx * k : 0, y: st.info.y ? g.ly * k : 0, focus: st.info.focus ? -g.ry * k : 0 }, any = mv.x || mv.y || mv.focus, now = performance.now();
  if (any && (now - moveAt > SEND_MS || !moving)) { moveAt = now; moving = true; send({ cmd: 'move', ...mv }); for (const a in mv) if (mv[a]) st.moved[a]++; }
  else if (!any && moving) { moving = false; send({ cmd: 'stop' }); }
  if (g.rt > 0.1 || g.lt > 0.1) { st.zoom = Math.max(1, Math.min(8, st.zoom * Math.pow(2, (g.rt - g.lt) * g.dt))); if (now - zoomAt > 200 && Math.abs(st.zoom - zoomSent) > 0.02) { zoomAt = now; zoomSent = st.zoom; send({ cmd: 'zoom', cam: st.cam, zoom: Math.round(st.zoom * 100) / 100 }); } }
  else if (Math.abs(st.zoom - zoomSent) > 0.02) { zoomSent = st.zoom; send({ cmd: 'zoom', cam: st.cam, zoom: Math.round(st.zoom * 100) / 100 }); say('Zoom', st.zoom.toFixed(1) + 'x'); }
  if (press(11)) { hit(11); st.coarse = !st.coarse; say('Focus and stage', st.coarse ? 'Coarse: fast moves.' : 'Fine: slow moves.'); }
  if (press(0)) { hit(0); send({ cmd: 'snap', cam: st.cam }); worker.postMessage({ scopeFlash: true }); }
  if (st.info.light && (press(12) || press(13) || press(2))) { const b = press(12) ? 12 : press(13) ? 13 : 2; hit(b);
    if (b === 2) st.lightOn = !st.lightOn; else { st.light = Math.max(0.05, Math.min(1, st.light + (b === 12 ? 0.1 : -0.1))); st.lightOn = true; }
    send({ cmd: 'light', level: st.lightOn ? Math.round(st.light * 100) / 100 : 0 }); say('Light', st.lightOn ? Math.round(st.light * 100) + '%' : 'Off'); }
  if (st.info.cams.length > 1 && (press(14) || press(15))) { const b = press(14) ? 14 : 15; hit(b); const n = st.info.cams.length; st.cam = (st.cam + (b === 15 ? 1 : n - 1)) % n; st.seq = -1; st.zoom = zoomSent = 1;
    worker.postMessage({ scopeOn: { name: st.info.name, cam: st.cam, cams: n } }); say(st.info.cams[st.cam].name, 'Camera ' + (st.cam + 1) + ' of ' + n + '.'); } }
export function scopeClose(why) { if (!st.on && !st.gen) return; const was = st.on; st.on = false; st.gen++; if (was && st.url) fetch(st.url + '/cmd', { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: '{"cmd":"stop"}', keepalive: true }).catch(() => {});
  moving = false; if (worker) worker.postMessage({ scopeOn: false }); if (why === 'closed') say('Microscope', 'Closed. The motors are stopped.'); }
export const scopeActive = () => st.on;
// the report's line
export function scopeLine() { if (!st.opened) return 'Microscope: not used (Tools, Look, Microscope)' + (scopeSaved() ? '' : '; none set up');
  const ms = st.ms.slice().sort((a, b) => a - b), med = ms.length ? Math.round(ms[ms.length >> 1]) : 0;
  return 'Microscope: opened ' + st.opened + ' time' + (st.opened === 1 ? '' : 's') + (st.info ? ' (' + st.info.name + (st.info.fake ? ', made-up' : '') + ', ' + st.info.cams.length + ' camera' + (st.info.cams.length === 1 ? '' : 's') + ')' : '') + '; ' + st.shown + ' pictures shown'
    + (st.size ? ' at ' + st.size.replace('x', ' x ') : '') + (med ? ', ' + med + ' ms each to fetch (middle)' : '') + '; ' + st.cmds + ' commands (' + st.cmdFails + ' failed); stage moves x ' + st.moved.x + ', y ' + st.moved.y + ', focus ' + st.moved.focus + '; '
    + st.snaps + ' snapshot' + (st.snaps === 1 ? '' : 's') + '; zoom ' + st.zoom.toFixed(1) + 'x' + (st.err ? '; last problem: ' + st.err : ''); }
export const scopeState = () => ({ on: st.on, shown: st.shown, cmds: st.cmds, snaps: st.snaps, cam: st.cam, zoom: st.zoom, light: st.lightOn ? st.light : 0, coarse: st.coarse, lost: st.lost, err: st.err, info: st.info });
