// The computer's page (pc.html, 0.7.9): shows what the GEO-VR phone sends, live; records it to a file on this
// computer; plays a recording back; sends a note to the phone. The link itself is src/link.js.
// The recording is JSON Lines (one reading a line, docs/STREAM.md), the same readings the phone sends, so a recording
// can be played back here or fed to the simulated wearer. Positions are shown only as metres from the first fix.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.module.js';
import { makeLink, newCode, cleanCode, newSecret, cleanSecret } from './link.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const RELAY = Q.get('relay') || '';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const D = Math.PI / 180;

// ---------- the code, the QR code, the link ----------
let code = cleanCode(Q.get('code')) || cleanCode(store.get('geoPcCode')); if (code.length !== 6) code = newCode();
let secret = cleanSecret(Q.get('k')) || cleanSecret(store.get('geoPcK')); if (secret.length < 22) secret = newSecret(); /* (the long secret, in the QR code only) */
let link = null;
const phoneUrl = () => new URL('./?link=' + code + '&k=' + secret + (RELAY ? '&relay=' + encodeURIComponent(RELAY) : ''), location.href).href;
function setState(text, s) { $('state').textContent = text; $('state').className = 'chip ' + (s || 'wait'); }
function startLink() {
  if (link) link.close(); store.set('geoPcCode', code); store.set('geoPcK', secret); $('code').textContent = code; $('match').textContent = ''; drawQr();
  link = makeLink({ role: 'pc', code, secret, relay: RELAY, on: {
    status: (t, s) => { if (!playing) setState(t, s); },
    open: (ch, match) => { $('match').textContent = 'Match word: ' + match + (link && link.withSecret ? ' (linked by the QR code)' : ' (linked by the typed code)') + '. The phone shows the same word in Settings.'; log('The phone is linked. Match word ' + match + '.'); resetView(); },
    close: () => log('The phone went away.'),
    message: (m) => { if (!playing) take(m, true); },
  } });
}
let qrLib = null;
function drawQr() {
  const box = $('qr'), url = phoneUrl();
  const draw = () => { try { const q = qrLib(0, 'M'); q.addData(url); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); box.title = url; } catch (e) { box.textContent = url; } };
  if (qrLib) return draw();
  const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.integrity = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k'; s.crossOrigin = 'anonymous'; /* (pinned, and checked against its known hash) */
  s.onload = () => { qrLib = window.qrcode; if (qrLib) draw(); else box.textContent = 'No QR code: type the code instead.'; };
  s.onerror = () => { box.textContent = 'No QR code (no internet?): type the code instead.'; };
  document.head.appendChild(s);
}
$('newCode').onclick = () => { code = newCode(); secret = newSecret(); startLink(); log('A new code: phones linked with the old one are cut off.'); };
// the round trip, every 2 s
setInterval(() => { if (link && link.open) link.send({ type: 'ping', ping: performance.now(), ...(S.info ? {} : { want: 'info' }) }); }, 2000); /* (asks again for the phone's details if they have not come) */
$('sendNote').onclick = () => { const t = $('note').value.trim(); if (!t) return; if (link && link.send({ type: 'note', text: t })) { log('Note sent: ' + t); $('note').value = ''; } else log('No phone linked: the note was not sent.'); };
$('note').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('sendNote').click(); });

// ---------- recording ----------
let rec = null;
$('rec').onclick = () => {
  if (!rec) { rec = { lines: [JSON.stringify({ k: 'file', format: 'geo-vr-stream', v: 1, made: new Date().toISOString(), by: 'GEO-VR pc.html 0.7.9' })], bytes: 0, t0: Date.now() };
    $('rec').textContent = 'Stop and save'; $('recChip').hidden = false; $('recChip').className = 'chip rec'; log('Recording.'); recTick(); return; }
  const blob = new Blob([rec.lines.join('\n') + '\n'], { type: 'application/x-ndjson' }); const a = document.createElement('a');
  const name = 'geo-vr-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.jsonl'; a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  log('Saved ' + name + ' (' + (rec.lines.length - 1) + ' readings, ' + kb(blob.size) + ').'); rec = null; $('rec').textContent = 'Start recording'; $('recChip').hidden = true; $('recText').textContent = 'Saved ' + name + ' to Downloads.';
};
const kb = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB');
function recTick() { if (!rec) return; $('recChip').textContent = 'Recording ' + Math.round((Date.now() - rec.t0) / 1000) + ' s · ' + (rec.lines.length - 1) + ' readings · ' + kb(rec.bytes); setTimeout(recTick, 500); }

// ---------- playing a recording back ----------
let playing = null;
$('openRec').onclick = () => $('file').click();
$('file').onchange = async () => { const f = $('file').files[0]; if (!f) return; $('file').value = '';
  const rows = []; for (const line of (await f.text()).split('\n')) { if (!line.trim()) continue; try { const m = JSON.parse(line); if (m && m.k && m.k !== 'file' && typeof m.t === 'number') rows.push(m); } catch (e) {} }
  if (!rows.length) { $('playText').textContent = 'That file has no GEO-VR readings.'; return; }
  play(rows, f.name); };
function play(rows, name) {
  stopPlay(); resetView(); const t0 = rows[0].t, w0 = performance.now(); let i = 0; const total = (rows[rows.length - 1].t - t0) / 1000;
  playing = { stop: false }; const me = playing; $('stopPlay').hidden = false; setState('Playing ' + name, 'on');
  const step = () => { if (me.stop) return; const at = t0 + (performance.now() - w0); while (i < rows.length && rows[i].t <= at) take(rows[i++], false);
    $('playText').textContent = name + ': ' + Math.round((at - t0) / 1000) + ' of ' + Math.round(total) + ' s';
    if (i < rows.length) requestAnimationFrame(step); else { $('playText').textContent = name + ': played to the end (' + Math.round(total) + ' s).'; stopPlay(); } };
  step(); log('Playing ' + name + ' (' + rows.length + ' readings, ' + Math.round(total) + ' s).');
}
function stopPlay() { if (playing) playing.stop = true; playing = null; $('stopPlay').hidden = true; setState(link && link.open ? 'Linked' : 'Waiting for the phone', link && link.open ? 'on' : 'wait'); }
$('stopPlay').onclick = stopPlay;
window.geoPC = { play: (rows) => play(rows, 'test'), state: () => S, code: () => code, secret: () => secret, url: () => phoneUrl(), rec: () => rec && rec.lines.slice(), link: () => link, sendNote: (t) => link && link.send({ type: 'note', text: t }) };

// ---------- what the readings mean ----------
const S = { n: 0, kinds: {}, head: null, north: null, northAcc: -1, origin: null, pos: null, path: [], fps: [], worst: [], gpsH: [], baroH: [], last: {}, rtt: null, rateN: 0, rate: 0, info: null };
function resetView() { Object.assign(S, { head: null, north: null, origin: null, pos: null, path: [], fps: [], worst: [], gpsH: [], baroH: [], last: {} }); trail.geometry.setDrawRange(0, 0); }
function take(m, live) {
  if (m.k === 'pong' && live) { const ms = performance.now() - m.ping; S.rtt = ms; link.send({ type: 'rtt', ms: Math.round(ms) }); return; }
  if (rec && live) { const line = JSON.stringify(m); rec.lines.push(line); rec.bytes += line.length + 1; }
  S.n++; S.rateN++; S.kinds[m.k] = (S.kinds[m.k] || 0) + 1; S.last[m.k] = m;
  if (m.k === 'head' && Array.isArray(m.q)) S.head = m.q;
  else if (m.k === 'north') { S.north = m.rad; S.northAcc = m.acc; }
  else if (m.k === 'geo' && m.lat != null) { geo(m); }
  else if (m.k === 'stats') { push(S.fps, m.pictures); push(S.worst, m.worst); }
  else if (m.k === 'baro' && m.rise != null) push(S.baroH, m.rise);
  else if (m.k === 'info') { S.info = m; log('Phone: GEO-VR ' + (m.version || '?') + (m.app ? ' (iPhone app)' : ' (in the browser)') + ', screen ' + (m.screen || []).slice(0, 2).join('x') + '.'); }
  else if (m.k === 'run') { if (m.on) log('The phone started the viewer.'); else { log('The phone stopped; its report is below.'); if (m.report) { $('report').textContent = m.report; $('reportBox').hidden = false; } } }
}
const push = (a, v, n = 240) => { a.push(v); if (a.length > n) a.shift(); };
// a GPS fix in metres east and north of the first fix (the page shows nothing finer than that)
function geo(m) {
  if (!S.origin) S.origin = { lat: m.lat, lon: m.lon, alt: m.alt };
  const R = 6371008.8, e = (m.lon - S.origin.lon) * D * R * Math.cos(S.origin.lat * D), n = (m.lat - S.origin.lat) * D * R;
  S.pos = { e, n, acc: m.acc, alt: m.alt, altAcc: m.altAcc, speed: m.speed };
  if (m.alt != null) push(S.gpsH, m.alt - (S.origin.alt || 0));
  const last = S.path[S.path.length - 1]; if (!last || Math.hypot(last[0] - e, last[1] - n) > 0.5) { S.path.push([e, n, (m.alt != null && S.origin.alt != null) ? m.alt - S.origin.alt : 0]); if (S.path.length > 20000) S.path.shift(); trailSet(); }
}

// ---------- the 3D view: the phone's head (an arrow where it looks) on a 10 m grid, north up the screen at first ----------
const canvas = $('view3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b1013); scene.fog = new THREE.Fog(0x0b1013, 120, 420);
const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x1b252c, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(30, 60, 20); scene.add(sun);
// the ground: a 10 m grid drawn as a picture on a plane (drawn lines are one pixel wide, and some computers draw none)
const gridPic = document.createElement('canvas'); gridPic.width = gridPic.height = 128; { const g = gridPic.getContext('2d'); g.fillStyle = '#10171b'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#2a3842'; g.fillRect(0, 0, 128, 2); g.fillRect(0, 0, 2, 128); }
const gridTex = new THREE.CanvasTexture(gridPic); gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping; gridTex.repeat.set(80, 80); gridTex.anisotropy = renderer.capabilities.getMaxAnisotropy(); gridTex.colorSpace = THREE.SRGBColorSpace;
const grid = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshBasicMaterial({ map: gridTex })); grid.rotation.x = -Math.PI / 2; scene.add(grid);
const northMark = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4, 3), new THREE.MeshBasicMaterial({ color: 0xf08466 })); northMark.rotation.x = -Math.PI / 2; northMark.position.set(0, 0.1, -24); scene.add(northMark);
const me = new THREE.Group(); scene.add(me);
const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.5, 20), new THREE.MeshStandardMaterial({ color: 0x2e3b44, roughness: 0.8 })); body.position.y = 0.75; me.add(body);
const headG = new THREE.Group(); headG.position.y = 1.65; me.add(headG);
const headM = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.16), new THREE.MeshStandardMaterial({ color: 0xe8edf0, roughness: 0.5 })); headG.add(headM);
const look = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.2, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xe8edf0, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
look.rotation.x = Math.PI / 2; look.position.z = -1.7; headG.add(look);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64), new THREE.MeshBasicMaterial({ color: 0x5cb8e0, transparent: true, opacity: 0.5, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; me.add(ring);
// the path walked: a flat blue ribbon, 0.6 m wide, along the GPS fixes
const MAXP = 20000, trailPos = new Float32Array(MAXP * 2 * 3), trailIdx = new Uint32Array((MAXP - 1) * 6), trailGeo = new THREE.BufferGeometry();
for (let i = 0; i < MAXP - 1; i++) trailIdx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2], i * 6);
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setIndex(new THREE.BufferAttribute(trailIdx, 1)); trailGeo.setDrawRange(0, 0);
const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color: 0x5cb8e0, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })); trail.frustumCulled = false; scene.add(trail);
function trailSet() { const n = Math.min(S.path.length, MAXP), P = (k) => S.path[S.path.length - n + k];
  for (let i = 0; i < n; i++) { const a = P(Math.max(0, i - 1)), b = P(Math.min(n - 1, i + 1)); let dx = b[0] - a[0], dz = -(b[1] - a[1]); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const p = P(i), x = p[0], z = -p[1]; trailPos.set([x - dz * 0.3, 0.03, z + dx * 0.3, x + dz * 0.3, 0.03, z - dx * 0.3], i * 6); }
  trailGeo.attributes.position.needsUpdate = true; trailGeo.setDrawRange(0, Math.max(0, n - 1) * 6); }
// looking round with the mouse
const orbit = { yaw: -30 * D, pitch: 28 * D, dist: 14 }; let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!drag) return; orbit.yaw -= (e.clientX - drag[0]) * 0.006; orbit.pitch = Math.max(5 * D, Math.min(85 * D, orbit.pitch + (e.clientY - drag[1]) * 0.006)); drag = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.max(3, Math.min(400, orbit.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
const qv = new THREE.Quaternion(), qn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
function frame() {
  requestAnimationFrame(frame);
  const w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); }
  if (S.pos) me.position.set(S.pos.e, 0, -S.pos.n);
  // the phone's head is in the viewer's own frame (straight ahead at Start); the compass says where north lies in it
  if (S.head) { qv.fromArray(S.head); qn.setFromAxisAngle(UP, -(S.north || 0)); headG.quaternion.copy(qn.multiply(qv)); }
  ring.material.opacity = S.pos ? 0.5 : 0.15; ring.scale.setScalar(S.pos ? Math.max(0.5, Math.min(30, S.pos.acc || 1)) : 1);
  const t = me.position; cam.position.set(t.x + orbit.dist * Math.cos(orbit.pitch) * Math.sin(orbit.yaw), 1.5 + orbit.dist * Math.sin(orbit.pitch), t.z + orbit.dist * Math.cos(orbit.pitch) * Math.cos(orbit.yaw)); cam.lookAt(t.x, 1.2, t.z);
  grid.position.set(Math.round(t.x / 10) * 10, 0, Math.round(t.z / 10) * 10);
  $('needle').setAttribute('transform', 'rotate(' + (-orbit.yaw / D).toFixed(1) + ' 27 27)'); $('nLetter').setAttribute('transform', 'rotate(' + (-orbit.yaw / D).toFixed(1) + ' 27 27)');
  renderer.render(scene, cam);
}
frame();

// ---------- the figures and the two charts, four times a second ----------
const f0 = (v, d = 0) => (v == null || Number.isNaN(v) ? '-' : Number(v).toFixed(d));
setInterval(() => {
  const st = S.last.stats, hand = S.last.hand, hd = S.last.heading, b = S.last.baro, p = S.pos;
  $('tFps').textContent = st ? f0(st.pictures) : '-'; $('tLate').textContent = st ? 'late ' + Math.round((100 * st.late) / Math.max(1, st.pictures)) + '%' : 'late -';
  $('tWorst').textContent = st ? f0(st.worst) + ' ms' : '-'; $('tMode').textContent = st ? (st.mode || '-') : '-';
  $('tGps').textContent = p ? f0(p.acc) + ' m' : '-'; $('tGpsMore').textContent = p ? 'across' + (p.alt != null ? '; height ' + f0(p.alt) + ' m ±' + f0(p.altAcc) : '; no height') : 'no fix yet';
  $('tDist').textContent = p ? f0(Math.hypot(p.e, p.n)) + ' m' : '-'; $('tSpeed').textContent = p && p.speed != null ? f0(p.speed, 1) + ' m/s, from the first fix' : 'from the first fix';
  $('tHeading').textContent = hd ? f0(hd.deg) + '°' : '-'; $('tCompass').textContent = hd ? '±' + f0(hd.acc) + '°' + (hd.decl != null ? ', true north' : ', magnetic') : S.north != null ? 'lined up' : 'no heading';
  $('tBaro').textContent = b ? f0(b.rise, 2) + ' m' : '-'; $('tBaroMore').textContent = b ? f0(b.kPa, 2) + ' kPa' : 'in the iPhone app only';
  $('tHand').textContent = hand ? (hand.looks ? Math.round((100 * hand.found) / hand.looks) + '%' : '0%') : '-'; $('tHandMore').textContent = hand ? 'seen; ' + hand.pinches + ' pinches' : '-';
  $('tRtt').textContent = S.rtt != null ? Math.round(S.rtt) + ' ms' : '-'; $('tRate').textContent = S.rate + ' readings a second';
  chart($('cFps'), [[S.fps, '#6cc4e6', 1], [S.worst, '#f08466', 0.1]], 0, 70); chart($('cHeight'), [[S.gpsH, '#e8edf0', 1], [S.baroH, '#6cc4e6', 1]]);
}, 250);
setInterval(() => { S.rate = S.rateN; S.rateN = 0; }, 1000);
function chart(c, series, lo, hi) {
  const w = c.clientWidth, h = c.clientHeight, r = Math.min(devicePixelRatio || 1, 2); if (c.width !== w * r) { c.width = w * r; c.height = h * r; }
  const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
  let a = lo, z = hi; if (a == null) { const all = series.flatMap(([s, , k]) => s.map((v) => v * k)).filter((v) => v != null && !Number.isNaN(v)); if (!all.length) return; a = Math.min(...all); z = Math.max(...all); if (z - a < 2) { const m = (a + z) / 2; a = m - 1; z = m + 1; } }
  g.strokeStyle = '#24313a'; g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const y = 4 + ((h - 18) * i) / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.fillStyle = '#8695a0'; g.font = '11px system-ui'; g.fillText(f0(z, z - a < 10 ? 1 : 0), 2, 12); g.fillText(f0(a, z - a < 10 ? 1 : 0), 2, h - 2);
  for (const [s, col, k] of series) { if (s.length < 2) continue; g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    s.forEach((v, i) => { const x = (w * i) / 239, y = 4 + (h - 18) * (1 - (Math.max(a, Math.min(z, v * k)) - a) / (z - a)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); }
}
function log(t) { const el = $('log'); el.textContent += new Date().toLocaleTimeString() + '  ' + t + '\n'; if (el.textContent.length > 20000) el.textContent = el.textContent.slice(-15000); el.scrollTop = el.scrollHeight; }
log('This page shows what the GEO-VR phone sends. Nothing is kept unless you record.');
startLink();
