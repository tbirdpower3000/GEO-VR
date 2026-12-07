// The link between the phone and a computer (0.7.7), shared by the phone (src/stream.js) and the computer's page
// (pc.html, src/pc.js). Optional: GEO-VR works the same with no computer and no network, and if the link drops the
// phone carries on alone.
//
// How they find each other: the computer shows a short code, and its QR code also carries a long random secret.
// Both sides turn the code (and the secret, when the QR code was used) into a meeting name and a key, slowly (PBKDF2),
// so guessing them back from the meeting name is costly. They swap one short note each through a public message relay
// (ntfy.sh by default, or a relay of your own with ?relay=https://...), locked with the key; the relay sees when and
// how much, not what. Both screens show a 4-letter match word made from the key: the same word means the same key,
// so nobody stood in the middle. With a typed code only (no secret) the guard is weaker. After that
// the phone and the computer talk to each other directly (WebRTC, on the home network), also scrambled; nothing of
// what is sent passes through or is kept by anyone else. A STUN server (Google's) is asked only for the network's
// public address, as video calls do; it sees no data. For the checks, ?relay=local swaps notes between tabs instead.
//
//   phone                         relay                         computer
//   hello (session id)     --->           --->   makes the connection, its offer
//   answer                 <---  offer    <---
//                          --->           --->   connected: a data channel "geo", both ways

export const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; /* (no 0, 1, I, L, O: easy to read and type) */
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').split('').filter((c) => ALPHABET.includes(c)).join('').slice(0, 6);

const te = new TextEncoder(), td = new TextDecoder();
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function squeeze(text, way) { /* (the notes are made smaller so each fits in one relay message) */
  if (typeof CompressionStream === 'undefined') return way === 'in' ? te.encode(text) : td.decode(text);
  const s = new Blob([way === 'in' ? te.encode(text) : text]).stream().pipeThrough(way === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
  const b = new Uint8Array(await new Response(s).arrayBuffer()); return way === 'in' ? b : td.decode(b);
}

// the long secret for the QR code: 18 random bytes, base64url (24 characters)
export const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(18))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const cleanSecret = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
// the meeting name, the key and the match word, all from one slow derivation of the code and the secret
export async function keysFor(code, secret) {
  const base = await crypto.subtle.importKey('raw', te.encode(code + '|' + (secret || '')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: te.encode('geo-vr-link-2'), iterations: 200000, hash: 'SHA-256' }, base, 512));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  const topic = 'geovr-' + Array.from(bits.slice(32, 48), (b) => b.toString(16).padStart(2, '0')).join('');
  const match = Array.from(bits.slice(48, 52), (b) => ALPHABET[b % ALPHABET.length]).join('');
  return { topic, key, match };
}
async function lock(key, obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); const z = await squeeze(JSON.stringify(obj), 'in');
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, z)); const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return 'g1.' + b64(out); }
async function unlock(key, text) { if (typeof text !== 'string' || !text.startsWith('g1.')) return null;
  try { const u = unb64(text.slice(3)); const z = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, key, u.subarray(12))); return JSON.parse(await squeeze(z, 'out')); } catch (e) { return null; } }

// the relay: ntfy (its plain publish and its server-sent events), or between tabs for the checks
function relayFor(topic, where, onText) {
  if (where === 'local') { const bc = new BroadcastChannel(topic); bc.onmessage = (e) => onText(e.data); return { ready: Promise.resolve(), send: async (t) => bc.postMessage(t), close: () => bc.close() }; }
  const base = (where || 'https://ntfy.sh').replace(/\/+$/, '');
  const es = new EventSource(base + '/' + topic + '/sse');
  const ready = new Promise((res) => { es.onopen = () => res(); setTimeout(res, 4000); });
  es.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.event === 'message' && m.message) onText(m.message); } catch (er) {} };
  return { ready, es, send: (t) => fetch(base + '/' + topic, { method: 'POST', body: t }).then((r) => { if (!r.ok) throw new Error('the relay said ' + r.status); }), close: () => es.close() };
}

const ICE = (where) => (where === 'local' ? [] : [{ urls: 'stun:stun.l.google.com:19302' }]);
// all the connection's addresses gathered before the note is sent (one note each way, no back and forth)
const gathered = (pc) => new Promise((res) => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 3000);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });

// One side of the link. role 'phone' or 'pc'. on: { status(text, state), open(channel), message(obj), close() }.
// state is one of 'wait' (looking), 'on' (linked), 'off' (a problem).
// The computer listens both with the secret (a phone that scanned the QR code) and without (a typed code).
export function makeLink({ role, code, secret, relay, on }) {
  let closed = false, chans = [], cur = null, pc = null, dc = null, sid = '', helloT = 0, tries = 0;
  const say = (t, s) => on.status && on.status(t, s);
  const post = async (obj) => { try { await cur.rl.send(await lock(cur.keys.key, { ...obj, from: role })); } catch (e) { say('Cannot reach the relay (' + ((e && e.message) || e) + '). Check the network.', 'off'); } };
  function hangUp() { if (dc) { dc.onclose = null; try { dc.close(); } catch (e) {} } if (pc) { try { pc.close(); } catch (e) {} } dc = null; pc = null; }
  function wire(ch) { dc = ch; ch.binaryType = 'arraybuffer';
    ch.onopen = () => { tries = 0; clearInterval(helloT); say('Linked · match word ' + (cur ? cur.keys.match : '?'), 'on'); on.open && on.open(ch, cur ? cur.keys.match : ''); };
    ch.onmessage = (e) => { if (typeof e.data !== 'string') return; for (const line of e.data.split('\n')) { if (!line) continue; try { on.message && on.message(JSON.parse(line)); } catch (er) {} } };
    ch.onclose = () => { if (closed) return; on.close && on.close(); say(role === 'phone' ? 'Link lost. Trying again; the viewer carries on.' : 'The phone went away. Waiting for it to come back.', 'wait'); hangUp(); if (role === 'phone') hello(); }; }
  function newPeer() { hangUp(); pc = new RTCPeerConnection({ iceServers: ICE(relay) });
    pc.onconnectionstatechange = () => { if (pc && pc.connectionState === 'failed') { say(role === 'phone' ? 'Could not reach the computer directly. Is it on the same Wi-Fi? Trying again.' : 'Could not reach the phone directly. Is it on the same Wi-Fi?', 'off'); if (role === 'phone') { hangUp(); setTimeout(hello, 2000); } } };
    return pc; }
  // the phone: says hello (again every 5 s until an offer comes), answers the offer
  function hello() { if (closed || role !== 'phone') return; clearInterval(helloT); sid = Math.random().toString(36).slice(2, 10); tries++;
    const send = () => post({ type: 'hello', sid }); send(); say('Looking for the computer...', 'wait');
    helloT = setInterval(() => { if (dc && dc.readyState === 'open') return clearInterval(helloT); send(); }, 5000); }
  async function onNote(c, text) { const m = await unlock(c.keys.key, text); if (!m || m.from === role || closed) return;
    if (role === 'pc' && m.type === 'hello') { /* a phone: a new connection (any older one is closed) */
      if (m.sid === sid && pc && pc.connectionState !== 'failed') return; sid = m.sid; cur = c; const p = newPeer(); wire(p.createDataChannel('geo'));
      await p.setLocalDescription(await p.createOffer()); await gathered(p); if (p !== pc) return;
      say('A phone is joining...', 'wait'); post({ type: 'offer', sid, sdp: p.localDescription.sdp }); }
    else if (role === 'phone' && m.type === 'offer' && m.sid === sid) { clearInterval(helloT); const p = newPeer(); p.ondatachannel = (e) => wire(e.channel);
      await p.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await p.setLocalDescription(await p.createAnswer()); await gathered(p); if (p !== pc) return;
      say('Joining the computer...', 'wait'); post({ type: 'answer', sid, sdp: p.localDescription.sdp });
      setTimeout(() => { if (!closed && p === pc && !(dc && dc.readyState === 'open')) { say('No answer from the computer yet. Trying again.', 'wait'); hello(); } }, 12000); }
    else if (role === 'pc' && m.type === 'answer' && c === cur && m.sid === sid && pc && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); }
  const ready = (async () => { const secrets = role === 'pc' && secret ? [secret, ''] : [secret || ''];
    for (const sc of secrets) { const keys = await keysFor(code, sc); if (closed) return; const c = { keys }; c.rl = relayFor(keys.topic, relay, (t) => onNote(c, t).catch(() => {})); chans.push(c); }
    cur = chans[0]; await Promise.all(chans.map((c) => c.rl.ready));
    if (role === 'phone') hello(); else say('Waiting for the phone', 'wait'); })().catch((e) => say('The link could not start: ' + ((e && e.message) || e), 'off'));
  return {
    ready,
    get open() { return !!(dc && dc.readyState === 'open'); },
    get match() { return cur ? cur.keys.match : ''; },
    get withSecret() { return !!(cur && chans.indexOf(cur) === 0 && secret); },
    // send one object; anything that would pile up is dropped (the phone's picture never waits for the link)
    send(obj, droppable) { if (!dc || dc.readyState !== 'open') return false; if (droppable && dc.bufferedAmount > 256 * 1024) return false; try { dc.send(JSON.stringify(obj)); return true; } catch (e) { return false; } },
    close() { closed = true; clearInterval(helloT); hangUp(); for (const c of chans) c.rl.close(); say('Not linked', 'idle'); },
  };
}
