// Brian's corrections, checked on every push (CORRECTIONS.md lists each one, with the date and his words).
// Plain Node and git, no browser: about a second. Run from the repository folder:  node tests/corrections.test.cjs
// Exits with 1 when any correction is broken again. A new correction adds a numbered block below and a row in
// CORRECTIONS.md with the same number.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const view = () => [read('src/draw-worker.js'), ...fs.readdirSync(path.join(ROOT, 'src', 'view')).filter((f) => f.endsWith('.js')).sort().map((f) => read('src/view/' + f))].join('\n'); /* (the view's thread and its parts, 0.10.x) */
const git = (a) => { try { return execSync('git ' + a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).trim(); } catch (e) { return null; } };
let failed = 0;
const ok = (c, name, why) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${!c && why ? '\n      ' + why : ''}`); if (!c) failed++; };

// ---- C1 (7 Dec 2026): no amber or yellow, in the interface or in the 3D picture. Every colour written in the pages,
// the CSS and the code (#rrggbb, 0xrrggbb, rgb()) is turned into a hue, and a strong amber or yellow (hue 34 to 65
// degrees, well saturated, not too dark or pale) fails: the old amber #f5a524 is 37. Sandstone, the accent Brian chose
// at 20:42 (#C9854A, hue 28), ember (#f08466, hue 13) and the warm, greyish surfaces are fine. Which colour is the
// accent is not checked here (the sandstone change brings its own check). (The 3D picture's markers were added on 7 Dec: "I don't like that yellow".) One exception: a line
// ending "C1: the controller's own colours" may show the Xbox buttons as they are printed (Y is yellow on the pad), as the controller help card does.
{
  const UI = (git('ls-files "*.html" "*.css" "src/*.js"') || '').split('\n').filter((f) => f && !/(^|\/)vendor\//.test(f));
  const hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, s, l]; };
  const colours = (text) => { const out = [];
    for (const m of text.matchAll(/(?:#|\b0x)([0-9a-fA-F]{6}|(?<=#)[0-9a-fA-F]{3})\b/g)) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&'); out.push([m[0], parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), m.index]); }
    for (const m of text.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) out.push([m[0], +m[1], +m[2], +m[3], m.index]);
    return out; };
  const amber = [];
  for (const f of UI) { if (!fs.existsSync(path.join(ROOT, f))) continue; const t = read(f);
    for (const [txt, r, g, b, at] of colours(t)) { const ln = t.slice(t.lastIndexOf('\n', at) + 1, (t.indexOf('\n', at) + 1 || t.length + 1) - 1); if (/C1: the controller's own colours/.test(ln)) continue; const [h, s, l] = hsl(r, g, b); if (h >= 34 && h <= 65 && s >= 0.5 && l >= 0.3 && l <= 0.85) amber.push(`${f}:${t.slice(0, at).split('\n').length} ${txt}`); } }
  ok(amber.length === 0, 'C1 no amber or yellow colour in the interface or the 3D picture', 'found: ' + amber.join(', '));
  const named = UI.filter((f) => fs.existsSync(path.join(ROOT, f)) && /--amber|--yellow|--gold/i.test(read(f)));
  ok(named.length === 0, 'C1 no colour is named amber, yellow or gold', 'in: ' + named.join(', '));
  // (7 Dec 20:42 UTC) he chose sandstone on warm surfaces over glacier blue: the action colour stays sandstone
  const acc = (/--accent:\s*(#[0-9a-f]{6})/i.exec(read('index.html')) || [])[1] || 'none';
  ok(acc.toLowerCase() === '#c9854a', 'C1 the accent is sandstone (#c9854a)', 'index.html has --accent ' + acc);
}

// ---- C2 (7 Dec 2026): controller presses are never counted as spoken commands. The real check runs in the quick
// test (since PR 28); this only makes sure that check is still there, so it cannot be dropped without notice.
{
  const q = [read('tests/quick.test.cjs'), ...fs.readdirSync(path.join(ROOT, 'tests', 'quick')).filter((f) => f.endsWith('.cjs')).sort().map((f) => read('tests/quick/' + f))].join('\n'); /* (the quick test and its parts) */
  ok(/the controller\\'s buttons are not counted as spoken commands/.test(q) && /spoken commands/.test(q), 'C2 the quick test still checks that controller presses are not spoken commands');
}

// ---- C3 (7 Dec 2026): no location in the repository: no real coordinates, no recordings or scans with positions.
// (a) no recording or scan files are tracked (a made model in assets/models is not a scan: tests/aircraft.test.cjs checks it
// holds no place, by the mesh standard); (b) no coordinate pair with 4 or more decimals, outside the public demo
// places in demo/sites/sites.json, in any tracked text file; (c) on a pull request, none in its commit messages either.
// A line that must hold a public place's coordinates can end with the words "location-scan: public place".
{
  const files = (git('ls-files') || '').split('\n').filter(Boolean);
  const rec = files.filter((f) => /\.(jsonl|gpx|kml|kmz|nmea)$/i.test(f) || /(^|\/)scan-[^/]*\.json$/i.test(f) || (/\.glb$/i.test(f) && !f.startsWith('tests/fixtures/') && !f.startsWith('assets/models/')));
  ok(rec.length === 0, 'C3 no recordings or scans are in the repository', 'tracked: ' + rec.join(', '));
  const sites = Object.values(JSON.parse(read('demo/sites/sites.json')));
  const pad = 0.5, isPublic = (lat, lon) => sites.some((s) => lat >= s.south - pad && lat <= s.north + pad && lon >= s.west - pad && lon <= s.east + pad);
  const PAIR = /(-?\d{1,3}\.\d{4,})\s*[,;\s]\s*(-?\d{1,3}\.\d{4,})/g;
  const scan = (text) => { const hits = [];
    text.split('\n').forEach((line, i) => { if (/location-scan: public place/.test(line)) return;
      for (const m of line.matchAll(PAIR)) { const a = +m[1], b = +m[2];
        // either order, latitude first (text) or longitude first (GeoJSON); numbers under 1 are sizes, not places
        const place = (lat, lon) => Math.abs(lat) >= 1 && Math.abs(lat) <= 90 && Math.abs(lon) >= 1 && Math.abs(lon) <= 180;
        if ((place(a, b) && !isPublic(a, b) && !(place(b, a) && isPublic(b, a))) || (!place(a, b) && place(b, a) && !isPublic(b, a))) hits.push(`line ${i + 1}`); } });
    return hits; };
  const BIN = /\.(png|jpe?g|gif|webp|ico|wasm|woff2?|glb|tiff?|bin|mp4|mov|pdf|ipa|zip)$/i, hits = [];
  // src/vendor/ holds third-party libraries copied as they are (Astronomy Engine): their number pairs are orbit
  // constants, not places. Brian agreed to skip it (8 Dec). Nothing of ours goes there.
  const VENDOR = /^src\/vendor\//;
  for (const f of files) { if (BIN.test(f) || VENDOR.test(f)) continue; const p = path.join(ROOT, f); if (!fs.existsSync(p) || fs.statSync(p).size > 4e6) continue;
    for (const h of scan(fs.readFileSync(p, 'utf8'))) hits.push(`${f} ${h}`); }
  ok(hits.length === 0, 'C3 no coordinates outside the public demo places', 'found (the numbers are not shown here): ' + hits.join(', '));
  const base = git('merge-base HEAD origin/main'), head = git('rev-parse HEAD');
  if (base && head && base !== head) { const msgs = git(`log --format=%B ${base}..HEAD`) || '', mh = scan(msgs);
    ok(mh.length === 0, 'C3 no coordinates in this branch\'s commit messages', 'found in the messages since main: ' + mh.join(', ')); }
}

// ---- C4 (7 Dec 2026): reports must not say a web change reaches the installed iPhone app without saying it only
// does after a new build. A rule for how we write, logged in CORRECTIONS.md; no automatic check.

// ---- C5 (7 Dec 2026): version numbers go up in order. The VERSION in src/main.js must not be lower than main's,
// and along this branch's history (first parents: main's own line) it never goes down.
{
  const ver = (src) => { const m = /const VERSION = '(\d+)\.(\d+)\.(\d+)'/.exec(src || ''); return m ? m.slice(1).map(Number) : null; };
  const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2], show = (v) => v ? v.join('.') : '?';
  const now = ver(read('src/main.js'));
  ok(!!now, 'C5 src/main.js has a VERSION', 'no line like const VERSION = \'1.2.3\';');
  // on GitHub a pull request is checked as its merge with main, whose first parent is the main it was merged with
  // (origin/main may have moved on since); elsewhere, origin/main
  const baseRef = process.env.GITHUB_EVENT_NAME === 'pull_request' && git('rev-parse --verify -q HEAD^2') ? 'HEAD^1' : 'origin/main';
  const main = ver(git(`show ${baseRef}:src/main.js`));
  if (now && main) ok(cmp(now, main) >= 0, `C5 this version (${show(now)}) is not lower than main's (${show(main)})`, 'raise VERSION above main\'s');
  else console.log('note  C5 main\'s version could not be read (no origin/main here): only the history is checked');
  const shas = (git('rev-list --first-parent --max-count=300 HEAD -- src/main.js') || '').split('\n').filter(Boolean).reverse();
  let prev = null, back = [];
  for (const s of shas) { const v = ver(git(`show ${s}:src/main.js`)); if (!v) continue; if (prev && cmp(v, prev) < 0) back.push(`${s.slice(0, 7)} went from ${show(prev)} to ${show(v)}`); prev = v; }
  if (git('rev-parse --is-shallow-repository') === 'true') console.log('note  C5 a shallow copy: only the history it has is checked');
  ok(back.length === 0, `C5 the version never goes down along main's history (${shas.length} changes looked at)`, back.join('; '));
}

// ---- C6 (7 Dec 2026): "my rb doesn't work lets do y and lt", "make sure we map the button out"; then (8 Dec) "maybe
// add a menu for the different functions so we can avoid conflicts". Every controller button's action is in
// src/padmap.js: no button may have two actions, and none may use the right bumper (RB, the standard gamepad's button
// 5). src/main.js reads no press of it, and the button card is drawn from the map.
// ---- C7 (8 Dec 2026): "lets not have field notes mapped to y". Field notes are a tool in the Tools ring, never a
// button of their own, and Y is Where I am.
{
  const src = read('src/padmap.js'), m = read('src/main.js'), d = view(); /* (the view: src/draw-worker.js and its parts in src/view/) */
  let map = [], tools = []; try { [map, tools] = new Function(src.replace(/export const /g, 'const ') + '; return [PAD_MAP, typeof TOOLS === "undefined" ? [] : TOOLS];')(); } catch (e) { ok(false, 'C6 src/padmap.js can be read', e.message); }
  const owner = {}, twice = [];
  for (const p of map) for (const b of p.buttons || []) { if (owner[b]) twice.push(`button ${b}: ${owner[b]} and ${p.act}`); owner[b] = p.act; }
  ok(map.length > 0 && twice.length === 0, 'C6 no controller button has two actions (' + map.length + ' actions)', twice.join('; '));
  ok(!owner[5], 'C6 nothing is on the right bumper (button 5)', 'button 5: ' + owner[5]);
  ok(!/\b(press|down)\(\s*5\s*\)/.test(m), 'C6 src/main.js reads no press of the right bumper', 'found press(5) or down(5)');
  // (0.11.20, the PC controller test: D-pad down while flying went to the next place, and A picked the ground, each ending the flight)
  ok(/if \(fl\.on && !sxOn\(\)\) \{ flyBlocked\+\+; return; \}/.test(d) && /FLY_BLOCK = \{[^}]*site[^}]*detail[^}]*here[^}]*turnLeft[^}]*turnRight[^}]*go[^}]*\}/.test(d) && /if \(fl\.on && FLY_BLOCK\[c\]\)/.test(d), 'C6 while flying, only flight\'s own controls act: A, X, Y and the D-pad\'s places and turns are ignored');
  ok(/from '\.\.?\/padmap\.js'/.test(d) && /PAD_MAP\.slice/.test(d) && !/\[\s*'RB'\s*,/.test(d), 'C6 the button card is drawn from src/padmap.js, with no right bumper row');
  ok(owner[3] === 'here' && !map.some((p) => p.act === 'note') && tools.some((t) => t.id === 'note'), 'C7 field notes are in the Tools ring, not on a button; Y is Where I am', 'Y: ' + owner[3]);
}

// ---- C8 (8 Dec 2026): "When adding data to any interactive tool, include a disclaimer that says where the data came
// from and how accurate it is, and add an edit link so the user can correct it against the primary source." Every map
// layer (src/layers.js), every Map layers switch in Settings and every data readout has an entry in src/sources.js with
// where it is from, its licence, its accuracy and a correction route (a link, or a plain "no public edit route"); the
// headset reaches it from the Tools ring and the phone from Settings, Data sources. (Whether each link answers is
// scripts/check-sources.cjs, run by GitHub's checks: this one needs no network.)
{
  let SOURCES = [], LAYERS = {}, TOOLS = [];
  try { SOURCES = new Function(read('src/sources.js').replace(/export (const|function) /g, '$1 ') + '; return SOURCES;')(); } catch (e) { ok(false, 'C8 src/sources.js can be read', e.message); }
  try { LAYERS = new Function(read('src/layers.js').replace(/export (const|function) /g, '$1 ') + '; return LAYERS;')(); } catch (e) { ok(false, 'C8 src/layers.js can be read', e.message); }
  try { TOOLS = new Function(read('src/padmap.js').replace(/export const /g, 'const ') + '; return TOOLS;')(); } catch (e) {}
  const html = read('index.html'), byLayer = (k) => SOURCES.filter((s) => s.layer === k), byId = (k) => SOURCES.find((s) => s.id === k);
  // the layers: those draped on the ground, and every switch under Map layers in Settings (quakes, buildings and city 3D)
  const switches = { layImagery: 'imagery', layGeology: 'geology', layGravity: 'gravity', layGeoid: 'geoid', lQuakes: 'quakes', layCity: 'city' }, want = new Set(Object.keys(LAYERS));
  for (const [id, k] of Object.entries(switches)) if (html.includes('id="' + id + '"')) want.add(k);
  const box = (/<div class="glassrow list" id="layerBox">([\s\S]*?)<\/div>/.exec(html) || [])[1] || '', unknown = [...box.matchAll(/<input[^>]*id="([^"]+)"/g)].map((m) => m[1]).filter((id) => !switches[id]);
  ok(unknown.length === 0, 'C8 every Map layers switch is known to this check', 'add these to the check and to src/sources.js: ' + unknown.join(', '));
  const missing = [...want].filter((k) => !byLayer(k).length);
  ok(missing.length === 0, `C8 every map layer has a source entry (${want.size} layers)`, 'no entry for: ' + missing.join(', '));
  const READOUTS = ['terrain', 'detail', 'column', 'weather', 'peaks', 'north', 'notes', 'scans', 'compare', 'deep-rock', 'deep-plates', 'sky', 'microscope'], noRead = READOUTS.filter((k) => !byId(k));
  // (the Earth globe, 0.10.0) every map in its pack and its named places
  let pack = null; try { pack = JSON.parse(read('assets/earth/earth.json')); } catch (e) {}
  if (pack) { const gl = (pack.layers || []).map((l) => l.id).filter((id) => !SOURCES.some((s) => s.globe && s.globe.includes(id)));
    ok(gl.length === 0 && SOURCES.some((s) => s.globe && s.globe.includes('*')), `C8 every globe map and its named places have a source entry (${(pack.layers || []).length} maps)`, 'no entry for: ' + gl.join(', ')); }
  ok(noRead.length === 0, `C8 every data readout has a source entry (${READOUTS.length})`, 'no entry for: ' + noRead.join(', '));
  const bad = [];
  for (const s of SOURCES) { const f = s.fix || {}, u = typeof f.url === 'function' ? f.url(1, 2) : f.url;
    for (const k of ['name', 'shows', 'from', 'licence', 'accuracy', 'short']) if (!s[k] || String(s[k]).trim().length < 3) bad.push(s.id + ' has no ' + k);
    if (!/\d|\b(tens|hundreds|few|half|within)\b|official|as good as/i.test(s.accuracy || '')) bad.push(s.id + "'s accuracy gives no figure");
    if (u) { if (!/^https:\/\//.test(u) || !f.label) bad.push(s.id + "'s fix link is not https or has no label"); }
    else if (!(f.none && f.none.length > 10) && !(f.own && f.own.length > 10)) bad.push(s.id + ' has no way to correct it');
    if (s.about && !/^https:\/\//.test(s.about)) bad.push(s.id + "'s about link is not https"); }
  ok(SOURCES.length > 0 && bad.length === 0, `C8 each source has where from, licence, accuracy and a correction route (${SOURCES.length} sources)`, bad.join('; '));
  ok(TOOLS.some((t) => t.id === 'sources' && t.cmd === 'sources') && /c === 'sources'/.test(view()), 'C8 the headset shows the sources (Tools ring: Sources)');
  ok(/Macrostrat geologic map \(CC BY 4\.0\)/.test(read('src/view/rock-lens.js')) && /edgeOff/.test(read('src/view/rock-lens.js')) && /To correct it: Tools, Sources/.test(read('src/view/rock-lens.js')) && /now\.rock/.test(read('src/sources.js')), 'C8 the What rock card names its source, how far off it can be and where to correct it, and Sources lists it');
  ok(/id="srcList"/.test(html) && /src="src\/sources-ui\.js"/.test(html) && /id="srcLink"/.test(html), 'C8 Settings has the Data sources list, linked from the start page');
}
// ---- C9 (8 Dec 2026): "the zoom and movement seem to be messed up". The sticks and triggers go by the time between
// pictures, never a fixed step per picture (a 120 or 144 Hz screen turned and zoomed twice as fast); zoomed in on the
// table, the model is cut at the table's edges and its heights stop growing, so it never reaches round you.
{
  const m = read('src/main.js'), d = view(); /* (the view: src/draw-worker.js and its parts in src/view/) */
  ok(/zoomBy: Math\.pow\(2, \(rt - lt\) \* [\d.]+ \* dt\)/.test(m) && /turnBy: -rx \* \d+ \* D \* dt/.test(m) && !/zoomBy: 1 \+ \(rt - lt\)/.test(m), 'C9 the triggers and the right stick go by time, not by picture');
  ok(/new THREE\.ClippingGroup\(\)[^\n]*tableClip\.add\(world\)/.test(d) && /Math\.min\(tv\.zoom, 2\)/.test(d), 'C9 the table model is cut at the table\'s edges, and its heights stop growing past twice');
}

// ---- C10 (8 Dec 2026): "it doesn't need a cockpit or sound effects just the movement of the camera". Jet flight moves
// the camera only: src/flight.js is sums, and the view's jet flight section draws nothing and plays nothing.
{
  const f = read('src/flight.js'), d = read('src/draw-worker.js'), i = d.indexOf('// ---------- (0.10.11) jet flight'), sec = i < 0 ? '' : d.slice(i, d.indexOf('// ----------', i + 20));
  ok(f.length > 0 && !/three|Audio|sfx|sound\.js|Mesh|Canvas/i.test(f.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), 'C10 src/flight.js is sums only: no three.js, no drawing, no sound');
  ok(sec.length > 0 && !/new THREE\.(Mesh|Group|Line|Points|Sprite)|scene\.add|\.add\(|Audio|sfx\(|Canvas/.test(sec), 'C10 the view\'s jet flight section adds nothing round you and plays no sound');
  // (updated 8 Dec, Brian: "can we add a model in for the plane", "1st and 3rd person view", "add the jet exhaust"): the plane is
  // drawn by src/view/jet-plane.js only; it adds the plane, its lights, flame and trail, and nothing else: no card, no cockpit, no sound
  const jp = read('src/view/jet-plane.js').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(jp.length > 0 && !/hud\.js|hint\(|sfx|Audio|sound|cockpit|Canvas|Sprite|scene\.add/i.test(jp) && (jp.match(/world\.add\([^)]*\)/g) || []).every((a) => /^world\.add\((plane, trail\)|rig\)|rigMake\(\))$/.test(a)) /* (0.11.14: the lights, rig, are added once at the start, apart) */, 'C10 jet flight\'s plane draws only the plane, its exhaust and trail: no card, cockpit or sound');
}

// ---- C11 (8 Dec 2026): "I want it to bleed in turns, stall and have cockpit warnings". Jet flight has lift and drag
// (the induced drag bleeds speed in a hard turn), stalls, and shows its warnings in the headset, without a sound.
{
  const f = read('src/flight.js'), w = read('src/view/flight-warn.js'), d = read('src/draw-worker.js');
  ok(/stalled/.test(f) && /induced|ind = G \* P\.inducedK/.test(f) && ['STALL', 'SPEED', 'PULL UP', 'OVER G', 'OVERSPEED'].every((k) => f.includes("'" + k + "'")), 'C11 jet flight bleeds speed in turns, stalls and has its five warnings');
  ok(/warnStep\(/.test(d) && /warnMake\(/.test(d) && !/sfx|Audio/.test(w), 'C11 the warnings are shown in the headset, and make no sound');
}

// ---- C12 (8 Dec 2026): "the see through mode suck", "Too small, black around it". See-through opens the widest back
// camera (ultra-wide, or zoomed out below 1x) and draws its picture as wide as that camera sees.
{
  const c = read('src/pass-cam.js'), v = read('src/view/pass-through.js');
  ok(/ultra/i.test(c) && /zoom/.test(c) && /ULTRA = \d+/.test(c) && /passAcross/.test(c), 'C12 See-through opens the ultra-wide back camera (or zooms out) and sends its width');
  ok(/pass\.across \|\| V\.camAcross/.test(v), 'C12 the see-through picture is sized from the camera it opened');
}

// ---- C13 (8 Dec 2026): the Tools ring of 15 was too crowded; Brian picked "Category pages", and "the wheel allows move
// with the controller". A few groups, each its own small wheel; every tool on exactly one page; the D-pad and sticks aim.
{
  const src = read('src/padmap.js'), m = read('src/main.js');
  let G = [], T = []; try { [G, T] = new Function(src.replace(/export const /g, 'const ') + '; return [typeof TOOL_GROUPS === "undefined" ? [] : TOOL_GROUPS, TOOLS];')(); } catch (e) { ok(false, 'C13 src/padmap.js can be read', e.message); }
  const named = G.flatMap((g) => g.tools || []), lost = T.filter((t) => named.filter((x) => x === t.id).length !== 1).map((t) => t.id);
  ok(G.length >= 3 && G.length <= 6 && G.every((g) => g.name && (g.tools || []).filter((id) => T.some((t) => t.id === id)).length >= 1 && g.tools.length <= 6), 'C13 the Tools wheel has three to six groups of at most six tools (' + G.map((g) => g.name + ' ' + (g.tools || []).length).join(', ') + ')');
  ok(T.length > 0 && lost.length === 0, 'C13 every tool is in exactly one group', 'not in exactly one: ' + lost.join(', '));
  ok(/toolsList\(\)/.test(m) && /tools\.level === 'groups'/.test(m) && /toolsNearest\(/.test(m) && /press\(12\)/.test(m), 'C13 the page sends the wheel one page at a time and aims it with the D-pad and the sticks');
}

// ---- C14 (15 Dec 2026): Brian's Y motor is a NEMA 17 (a photo: StepperOnline 17HS19-2004S1, "I over sized it"), not the
// 28BYJ-48 on a ULN2003 board the guide had planned, and his focus is an SG90 servo ("mb this for the focus"). The guide
// wires the NEMA 17 to a step/dir board and the servo to one pin; the helper drives both and switches the enable pin on.
{
  const d = read('docs/PI-MICROSCOPE.md'), h = read('pi/geo_pi.py');
  const ex = (d.match(/```json\n([\s\S]*?)```/) || [])[1] || '';
  ok(/17HS19-2004S1/.test(d) && /SG90/.test(d) && /TMC2209/.test(d) && /"focus":\s*\{\s*"driver":\s*"servo"/.test(ex) && /"y":\s*\{\s*"driver":\s*"stepdir"/.test(ex), 'C14 the microscope guide drives the Y NEMA 17 with a step/dir board and the focus with the SG90 servo');
  ok(/driver', 'uln2003'\) == 'servo'/.test(h) && /AngularServo/.test(h), 'C14 the helper can drive a servo');
  ok(/OutputDevice\(conf\['enable'\][^\n]*initial_value=True/.test(h), 'C14 the helper switches the driver board on (enable pin)');
}

// ---- C15 (24 Dec 2026): "have some sense in code so it knows what device it is running on and switch to its main
// controls". A Quest gets its Touch controllers' own layout, bare hands get theirs, the Xbox controller keeps its map.
{
  const run = (p, out) => { try { return new Function(read(p).replace(/^export /gm, '') + '; return ' + out)(); } catch (e) { ok(false, 'C15 ' + p + ' can be read', e.message); return null; } };
  const deviceOf = run('src/device.js', 'deviceOf') || (() => ({})), P = run('src/padmap.js', '{ PAD_MAP, setScheme, schemeWords, pickGlyph, toolsGlyph }');
  ok(deviceOf({ ua: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/41.0' }).main === 'touch' && deviceOf({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' }).main === 'pad', 'C15 the app knows a Quest from a phone, each with its main controls');
  if (P) { const now = () => JSON.stringify(P.PAD_MAP), by = (act) => (P.PAD_MAP.find((x) => x.act === act) || {}).name, xbox = now();
    P.setScheme('touch'); ok(by('pick') === 'Triggers' && by('grab') === 'Grips' && !/\bLB\b|D-pad|"View"/.test(now()) && P.toolsGlyph() === 'X' && !/\bLB\b|under the ring/.test(P.schemeWords('Press LB, or Press A on what is under the ring')), 'C15 on Touch controllers the triggers pick and the grips grab, and nothing names an Xbox button');
    P.setScheme('hands'); ok(by('pick') === 'Pinch' && /Pinch/.test(P.schemeWords('Press A to start')), 'C15 with bare hands a pinch picks');
    P.setScheme('pad'); ok(now() === xbox && P.schemeWords('Press A, or LB') === 'Press A, or LB', 'C15 the Xbox controller keeps its own map and words'); }
  ok(/return t\.length \? 'touch' : T\.length \? 'hands'/.test(read('src/xr.js')) && /setScheme\(s\)/.test(read('src/main.js')) && /m\.scheme/.test(read('src/draw-worker.js')), 'C15 what is in your hands is watched, and the controls and words follow it');
}

console.log(failed ? `${failed} correction check(s) failed` : 'every correction holds');
process.exit(failed ? 1 : 0);
