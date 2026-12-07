// Send to a computer (0.7.9): the phone's side of the link (src/link.js). Optional. With a code from the computer's
// page (pc.html), the phone sends what its sensors and the viewer see, as it happens: the head's turn, the GPS, the
// compass, the barometer (in the app), the hand finder, picks and the pictures-a-second figures. The computer shows
// them live and can record them to a file on that computer. The computer can send back too (a note now; later, a
// better-built model: see docs/STREAM.md). Nothing here ever holds up the viewer: if the link is slow, head readings
// are dropped; if it drops, the phone carries on alone and tries again.
import { makeLink, cleanCode, cleanSecret } from './link.js';
import { baro } from './barometer.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const RELAY = Q.get('relay') || '';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} } };
const now = () => performance.timeOrigin + performance.now();

let link = null, code = '', state = 'idle', statusText = 'Not linked';
const sent = { n: 0, dropped: 0, bytes: 0, since: 0 }, got = { notes: 0, lastNote: '', patches: 0, rtt: [] };
const last = {}; /* (when each kind was last sent: the head goes at most 30 times a second) */
const EVERY = { head: 33, heading: 200, stats: 0, hand: 0 };
let baroIv = 0, onNote = null;

const KEEP = { geo: 1, north: 1, run: 1 }; const pending = {}; /* (the latest of these, sent as soon as the link opens) */
export function streamPut(k, data, droppable) {
  if (!link || !link.open) { if (KEEP[k]) pending[k] = { k, data, t: now() }; return; }
  const t = now(); if (EVERY[k] && t - (last[k] || 0) < EVERY[k]) return; last[k] = t;
  const o = { ...data }; if ('t' in o) { o.tSensor = o.t; } if ('k' in o) { o.kind = o.k; } o.t = Math.round(t * 10) / 10; o.k = k; /* (a reading's own time is kept as tSensor) */
  const ok = link.send(o, droppable);
  if (ok) sent.n++; else sent.dropped++;
}
export const streamOn = () => !!(link && link.open);
export function streamOnNote(f) { onNote = f; }

function show(text, s) { state = s; statusText = text;
  const st = $('linkState'); if (st) st.textContent = text;
  const chip = $('linkChip'); if (chip) { chip.hidden = s === 'idle'; chip.className = 'status ' + (s === 'off' ? 'wait' : s); (chip.querySelector('span') || chip).textContent = s === 'on' ? 'Sending to computer' + (code ? ' ' + code : '') : s === 'off' ? 'Computer link: a problem' : 'Looking for computer'; }
  const b = $('linkGo'); if (b) b.textContent = link ? 'Stop sending' : 'Link'; }

/* the phone's details, once a link opens (sent again if the computer asks for them) */
let infoSent = false;
const sendInfo = () => { infoSent = !!link && link.send({ t: now(), k: 'info', version: (window.geoVR && window.geoVR.version) || '', app: !!(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'ios'), screen: [innerWidth, innerHeight, devicePixelRatio || 1], agent: navigator.userAgent.replace(/\(.*?\)/g, '').slice(0, 80) }); };
export function streamStart(c, secret) {
  c = cleanCode(c); if (c.length !== 6) { show('The code is 6 letters and numbers, shown on the computer\'s page.', 'off'); return false; }
  if (secret == null) secret = store.get('geoLink') === c ? store.get('geoLinkK') || '' : ''; /* (the QR code's secret, kept for the same code) */
  streamStop(true); code = c; store.set('geoLink', c); store.set('geoLinkK', secret || null);
  link = makeLink({ role: 'phone', code: c, secret, relay: RELAY, on: {
    status: show,
    open: () => { sent.since = now(); infoSent = false; sendInfo();
      for (const p of Object.values(pending).sort((x, y) => x.t - y.t)) streamPut(p.k, p.data); for (const k of Object.keys(pending)) delete pending[k]; },
    message: (m) => {
      if (m.type === 'ping') { link.send({ t: now(), k: 'pong', ping: m.ping }); if (!infoSent || m.want === 'info') sendInfo(); }
      else if (m.type === 'rtt' && m.ms >= 0) { got.rtt.push(m.ms); if (got.rtt.length > 60) got.rtt.shift(); }
      else if (m.type === 'note') { got.notes++; got.lastNote = String(m.text || '').slice(0, 120); if (onNote) onNote(got.lastNote); }
      else if (m.type === 'patch') got.patches++; /* (phase 2, the computer's graphics card: a better model of a patch. Not used yet.) */
    } } });
  clearInterval(baroIv); baroIv = setInterval(() => { if (baro.on && baro.reads) streamPut('baro', { rise: baro.rise, kPa: baro.kPa, sea: baro.sea, seaAcc: baro.seaAcc }); }, 1000);
  show('Starting the link...', 'wait'); return true;
}
export function streamStop(keep) { clearInterval(baroIv); if (link) link.close(); link = null; if (!keep) { store.set('geoLink', null); store.set('geoLinkK', null); code = ''; } show('Not linked', 'idle'); }

// the report's line, only when the link was used
export function streamLine() {
  if (!link && !sent.n) return null;
  const rtt = got.rtt.slice().sort((a, b) => a - b), mid = rtt.length ? rtt[rtt.length >> 1] : null;
  return 'Computer link: ' + (link && link.open ? 'linked' : state === 'idle' ? 'off' : 'not linked now (' + statusText + ')') + '; ' + sent.n + ' readings sent' + (sent.dropped ? ', ' + sent.dropped + ' dropped so the viewer would not wait' : '') +
    (mid != null ? '; round trip ' + Math.round(mid) + ' ms (middle value)' : '') + (got.notes ? '; ' + got.notes + ' notes from the computer' : '') + (got.patches ? '; ' + got.patches + ' models from the computer (not used yet)' : '');
}

// the Settings sheet's box, and a code in the address (?link=ABC123, from the QR code on the computer's page)
function wireUI() {
  const inp = $('linkCode'), b = $('linkGo'); if (!inp || !b) return;
  b.onclick = () => { if (link) streamStop(); else streamStart(inp.value); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') b.click(); });
  const fromUrl = cleanCode(Q.get('link')); const saved = store.get('geoLink');
  // (after a security review) a code that came in the address is never used without asking: a link from someone else
  // must not start sending this phone's position to their computer, or through their relay
  if (fromUrl.length === 6) { inp.value = fromUrl; const k = cleanSecret(Q.get('k'));
    const q = 'Send this phone\'s position and sensors to the computer showing code ' + fromUrl + '?' + (RELAY && RELAY !== 'local' ? '\n\nThe two will meet through ' + RELAY + ', not the usual relay.' : '') + '\n\nOnly say yes if that is your own computer\'s page.';
    setTimeout(() => { if (window.confirm(q)) streamStart(fromUrl, k); else show('Not linked. To link, press Link.', 'idle'); }, 300); }
  else if (saved) inp.value = saved;
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireUI); else wireUI();
