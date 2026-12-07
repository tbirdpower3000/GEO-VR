// Field notes: a note dropped in the viewer where the ring is (the controller's Share button or Y, or "note ..." said with the voice on),
// with the place, the spot's latitude, longitude and height, the time, any words, a voice memo when that button is
// held, and the last strike and dip or the scan on the table. They stay on this phone: the notes in localStorage
// (geoNotes), the voice memos in IndexedDB (geoNoteMemos). Nothing is sent anywhere; Export makes a GeoJSON file you
// share yourself (QGIS, Google Earth Pro, geojson.io and most map tools open it). The run report counts notes and never
// gives a position.
const KEY = 'geoNotes';
export function listNotes() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
function save(list) { localStorage.setItem(KEY, JSON.stringify(list)); }
export function addNote(n) { const list = listNotes(), id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const note = { id, time: new Date().toISOString(), text: '', ...n }; list.unshift(note); save(list); return note; }
export function updateNote(id, patch) { const list = listNotes(), n = list.find((x) => x.id === id); if (!n) return null; Object.assign(n, patch); save(list); return n; }
export async function removeNote(id) { save(listNotes().filter((x) => x.id !== id)); try { await memoDel(id); } catch (e) {} }
// what the view needs to pin them: positions only
export const pinsOf = (list) => list.filter((n) => n.lat != null).map((n) => ({ lat: n.lat, lon: n.lon }));

// ---------- voice memos (MediaRecorder; the microphone is asked for the first time one is recorded) ----------
let db = null;
function idb() { if (db) return db; db = new Promise((ok, bad) => { const r = indexedDB.open('geoNoteMemos', 1); r.onupgradeneeded = () => r.result.createObjectStore('memos'); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); return db; }
const tx = async (mode, f) => { const d = await idb(); return new Promise((ok, bad) => { const t = d.transaction('memos', mode), q = f(t.objectStore('memos')); t.oncomplete = () => ok(q && q.result); t.onerror = () => bad(t.error); }); };
export const memoPut = (id, blob) => tx('readwrite', (s) => s.put(blob, id));
export const memoGet = (id) => tx('readonly', (s) => s.get(id));
export const memoDel = (id) => tx('readwrite', (s) => s.delete(id));
let rec = null, recStream = null, recParts = [], recT0 = 0;
export const memoOk = () => typeof MediaRecorder !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
export async function memoStart() { if (!memoOk() || rec) return false;
  try { recStream = recStream || await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return false; }
  recParts = []; rec = new MediaRecorder(recStream); rec.ondataavailable = (e) => { if (e.data && e.data.size) recParts.push(e.data); }; rec.start(); recT0 = performance.now(); return true; }
// stops and returns { blob, secs }, or null when nothing was recorded
export function memoStop() { if (!rec) return Promise.resolve(null); const r = rec; rec = null;
  return new Promise((ok) => { r.onstop = () => { const secs = Math.round((performance.now() - recT0) / 100) / 10; ok(recParts.length ? { blob: new Blob(recParts, { type: r.mimeType || 'audio/mp4' }), secs } : null); }; try { r.stop(); } catch (e) { ok(null); } }); }
export const memoBusy = () => !!rec;

// ---------- export: GeoJSON (positions only leave the phone when you share this file) ----------
export function toGeoJSON(list) {
  return { type: 'FeatureCollection', features: list.map((n) => ({ type: 'Feature',
    geometry: n.lat != null ? { type: 'Point', coordinates: [+n.lon.toFixed(6), +n.lat.toFixed(6)].concat(n.elev != null ? [n.elev] : []) } : null,
    properties: { time: n.time, place: n.place || '', note: n.text || '', strikeDip: n.dip ? n.dip.words : '', scan: n.scan || '', voiceMemo: n.memo ? n.memo + ' s (kept on the phone)' : '' } })) };
}
export async function exportNotes() {
  const list = listNotes(), name = 'geo-vr-notes-' + new Date().toISOString().slice(0, 10) + '.geojson', blob = new Blob([JSON.stringify(toGeoJSON(list), null, 1)], { type: 'application/geo+json' });
  const file = typeof File !== 'undefined' ? new File([blob], name, { type: 'application/geo+json' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'GEO-VR field notes' }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return 'downloaded';
}
// for the report: counts only, never a position
export function notesLine(run) { const all = listNotes(); return 'Field notes: ' + (run.dropped || 0) + ' dropped this run' + (run.memos ? ' (' + run.memos + ' with a voice memo)' : '') + (run.memoErr ? '; voice memo: ' + run.memoErr : '') + '; ' + all.length + ' kept on the phone'; }
