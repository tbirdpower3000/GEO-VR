// (0.11.12) My drones: the drones you added, kept in this browser's own storage (IndexedDB 'geoDrones') on this phone or
// computer only. Nothing is uploaded. Each drone keeps its file exactly as it came, plus how to stand it up and size it,
// so nothing is lost and the same file can be fixed later.
//   { id, name, file: { format, bytes: ArrayBuffer, fileName }, up: 0|1|2, quarter: 0..3, scale (metres a file unit),
//     size: [x, y, z] metres once stood up and scaled, tris, source, licence, added (ISO time) }
// source and licence are what you typed: where the model came from (a link where there is one) and its licence, shown
// with the drone (C8: what is shown names where it came from).
const DB = 'geoDrones', STORE = 'drones';
let db = null;
function idb() {
  if (db) return db;
  db = new Promise((ok, bad) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  return db;
}
async function tx(mode, fn) { const d = await idb(); return new Promise((ok, bad) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE), r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error || new Error('The drone could not be kept (storage full?).')); }); }

export const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export async function listDrones() { const all = ((await tx('readonly', (s) => s.getAll())) || []).filter((d) => d.id[0] !== '_'); return all.map(({ file, mesh, ...d }) => ({ ...d, format: file && file.format, bytes: file && file.bytes ? file.bytes.byteLength : 0 })).sort((a, b) => (a.added < b.added ? 1 : -1)); }
export async function getDrone(id) { return tx('readonly', (s) => s.get(id)); }
export async function saveDrone(d) { if (!d.id) d.id = newId(); if (!d.added) d.added = new Date().toISOString(); await tx('readwrite', (s) => s.put(d)); return d; }
export async function removeDrone(id) { await tx('readwrite', (s) => s.delete(id)); }
// (0.11.12) the one to fly: picked with "Fly this one", else the newest. The view's own thread reads it (src/view/drone.js),
// with its mesh: the model baked into one coloured mesh in metres, nose to -z, standing on y = 0 (src/drone-page.js bake).
export async function setChosen(id) { await tx('readwrite', (s) => s.put({ id: '_chosen', pick: id })); }
export async function chosenId() { const c = await tx('readonly', (s) => s.get('_chosen')); if (c && c.pick && await getDrone(c.pick)) return c.pick; const l = await listDrones(); return l.length ? l[0].id : null; }
// (0.11.12) a flight's figures added to the drone's own record: { flights, flownM, airS, crashes, landings, top, last }
export async function logFlight(id, f) { const d = await getDrone(id); if (!d) return; const l = d.log || { flights: 0, flownM: 0, airS: 0, crashes: 0, landings: 0, top: 0 };
  d.log = { flights: l.flights + 1, flownM: l.flownM + f.flownM, airS: l.airS + f.airS, crashes: l.crashes + f.crashes, landings: l.landings + f.landings, top: Math.max(l.top, f.top), last: { ...f, at: new Date().toISOString() } }; await saveDrone(d); }
export async function droneToFly() { const id = await chosenId(); return id ? getDrone(id) : null; }
