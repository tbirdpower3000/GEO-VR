// TOURS: the virtual wearer plays back a list of moves inside GEO-VR's 3D map on a computer, checks what the app did
// after each one, and writes down the view's own figures. A tour is a plain text file in tests/tours/ (name.tour), one
// move a line. It runs on the fake phone (tests/sim/fake-phone.js), so the head is ARKit's and the controller is an
// Xbox pad, both made up. It shows only the page's side: nothing here was tried on a phone.
//   node scripts/sim.cjs --tour=stand-and-walk              a window you can watch, then a table of the steps
//   node scripts/sim.cjs --tour=stand-and-walk --headless   the same with no window (exits 1 when a step fails)
// The quick check plays tests/tours/stand-and-walk.tour too (tests/quick/35-tours.cjs).
//
// THE MOVES (# starts a note; numbers are degrees, metres and seconds)
//   wait 2                       wait two seconds
//   wait picture                 wait (up to 60 s) until the view has drawn a picture
//   look 0 -40 over 1            turn the head to 0 degrees round and 40 down, in 1 second (round: + is to the left)
//   turn 90 over 2               turn the head 90 degrees to the left (-90: right), in 2 seconds
//   walk 3 over 4                walk 3 m the way you face, in 4 seconds; walk 0 -2 over 2 steps 2 m to the left
//   press A                      press a controller button and let go once the page has read it (two drawn frames) (A B X Y LB LT RT View Menu Up Down Left Right); never RB
//   hold LT 1.5                  hold a button down for 1.5 seconds
//   stick lx 0.6 for 2           hold a stick over (lx ly: left stick; rx ry: right stick; -1 to 1) for 2 seconds
//   send {"scanStart":true}      a message straight to the view, as the page sends it (for things with no button yet)
//   expect mode has standing within 15     wait up to 15 s until the view's report (geoVR.last()) says so, else a fail
//   expect scan.pieces >= 4 within 8       numbers: >= <= > < =; text: has (contains) or is
//   mark                         remember where you stand now (from a fresh report), for "expect moved"
//   expect moved >= 2 within 3   how far you have walked on the map since the last mark, in whole metres (the view
//                                reports where you stand to the metre)
//   shot standing                save a picture of the page as standing.png
// RB is refused: Brian's right bumper is broken and nothing may rely on it (src/padmap.js).
//
// THE FIGURES each row shows come from the view's own report, which it sends once a second: pictures a second (the
// fewest seen while the move ran), late pictures (added up) and the worst gap (the longest, with its cause). A move
// shorter than a second may see no new report: its figures are then the last report's, marked * in the table. A worst
// gap over 1 s is named in the row but does not fail the tour: on a computer with no graphics chip (GitHub's machines)
// every picture is slow. Speed marks belong to the PC bench (the installed Chrome, WebGPU), and are PC figures, never
// the phone's. A tour fails on: a move that could not be done, an expect that did not hold, a page error, or RB.
const fs = require('fs'), path = require('path');
const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'LT', 'RT', 'View', 'Menu', 'Start', 'Up', 'Down', 'Left', 'Right'];
const STICKS = ['lx', 'ly', 'rx', 'ry'];
const TOURS = path.join(__dirname, '..', 'tours');

// a tour's name (tests/tours/name.tour) or a file's path, to its text
function tourFile(name) { const f = fs.existsSync(name) ? name : path.join(TOURS, name.replace(/\.tour$/, '') + '.tour'); return { file: f, text: fs.readFileSync(f, 'utf8') }; }
const list = () => fs.readdirSync(TOURS).filter((f) => f.endsWith('.tour')).map((f) => f.replace(/\.tour$/, ''));

// the text to a list of moves; a line it cannot read is an error that names the line
function parse(text) {
  const out = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#.*/, '').trim(); if (!line) return; /* (a note starts with # at the start or after a space, so a # inside send's JSON stays) */
    const bad = (why) => { throw new Error('tour line ' + (i + 1) + ' "' + line + '": ' + why); };
    const w = line.split(/\s+/), num = (x, what) => { const v = +x; if (x == null || !isFinite(v)) bad(what + ' should be a number'); return v; };
    const over = (k) => { const j = w.indexOf(k); return j < 0 ? 0 : num(w[j + 1], 'the seconds after "' + k + '"'); };
    const st = { line, n: i + 1, do: w[0] };
    switch (w[0]) {
      case 'wait': if (w[1] === 'picture') st.picture = true; else st.s = num(w[1], 'the seconds'); break;
      case 'look': st.yaw = num(w[1], 'the turn'); st.pitch = num(w[2], 'the tilt'); st.s = over('over'); break;
      case 'turn': st.by = num(w[1], 'the turn'); st.s = over('over'); break;
      case 'walk': st.ahead = num(w[1], 'the metres'); st.right = w[2] && w[2] !== 'over' ? num(w[2], 'the metres to the right') : 0; st.s = over('over'); break;
      case 'press': case 'hold':
        if (/^(RB|5|Share|17)$/i.test(w[1] || '')) bad('RB (and Share) are never used: Brian\'s right bumper is broken (src/padmap.js)');
        st.button = BUTTONS.find((b) => b.toLowerCase() === String(w[1]).toLowerCase()) || bad('no such button (' + BUTTONS.join(' ') + ')');
        if (w[0] === 'hold') st.s = num(w[2], 'the seconds'); break;
      case 'stick': st.stick = STICKS.includes(w[1]) ? w[1] : bad('no such stick (' + STICKS.join(' ') + ')'); st.value = Math.max(-1, Math.min(1, num(w[2], 'the push'))); st.s = over('for'); break;
      case 'send': try { st.msg = JSON.parse(line.slice(4).trim()); } catch (e) { bad('the message is not JSON'); } break;
      case 'expect': { st.path = w[1] || bad('what to expect'); st.op = w[2]; if (!['has', 'is', '>=', '<=', '>', '<', '='].includes(st.op)) bad('the test should be has, is, >=, <=, >, < or =');
        const j = w.indexOf('within'); st.want = w.slice(3, j < 0 ? undefined : j).join(' '); if (!st.want) bad('what it should be'); st.s = j < 0 ? 0 : num(w[j + 1], 'the seconds after "within"'); break; }
      case 'mark': break;
      case 'shot': st.name = (w[1] || 'shot').replace(/[^\w-]/g, '_'); break;
      default: bad('no such move (wait look turn walk press hold stick send mark expect shot)');
    }
    out.push(st);
  });
  return out;
}

// does the view's report meet an expect line? (run in the page)
const meets = ([p, op, want]) => { const l = window.geoVR && window.geoVR.last(); if (!l) return { ok: false, got: 'no report yet' };
  let v = l; if (p === 'moved') { const m = window.__tourMark || l.spot; v = Math.round(Math.hypot(l.spot.x - m.x, l.spot.z - m.z)); } else for (const k of p.split('.')) v = v == null ? v : v[k];
  const n = +want, ok = op === 'has' ? String(v).includes(want) : op === 'is' ? String(v) === want : op === '>=' ? v >= n : op === '<=' ? v <= n : op === '>' ? v > n : op === '<' ? v < n : +v === n;
  return { ok: !!ok, got: typeof v === 'object' ? JSON.stringify(v) : String(v) }; };

// play the moves on a page that runs the fake phone; returns one row a move, and whether all held
async function play(page, steps, opts = {}) {
  const shots = opts.shots, rows = [], log = opts.log || (() => {}), errs0 = opts.errs ? opts.errs.length : 0;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  for (const st of steps) {
    const t0 = Date.now(); let ok = true, note = '';
    await page.evaluate(() => { const S = window.__tourS = { seen: [], was: window.geoVR && window.geoVR.last() }; /* (every report the view sends while this move runs) */
      S.iv = setInterval(() => { const l = window.geoVR && window.geoVR.last(); if (l && l !== S.was) { S.was = l; S.seen.push({ pictures: l.pictures, late: l.late, worst: l.worst || 0, why: l.worstWhy || '', mode: l.mode }); } }, 100); }).catch(() => {});
    try {
      if (st.do === 'wait' && st.picture) { ok = await page.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 60000 }).then(() => true, () => false); if (!ok) note = 'no picture in 60 s'; }
      else if (st.do === 'wait') await page.waitForTimeout(st.s * 1000);
      else if (st.do === 'look') await page.evaluate((a) => window.__sim.glide({ yaw: a.yaw, pitch: a.pitch }, a.s), st);
      else if (st.do === 'turn') await page.evaluate((a) => window.__sim.glide({ yaw: window.__sim.pose.yaw + a.by }, a.s), st);
      else if (st.do === 'walk') await page.evaluate((a) => { const P = window.__sim.pose, y = P.yaw * Math.PI / 180;
        return window.__sim.glide({ x: P.x - Math.sin(y) * a.ahead + Math.cos(y) * a.right, z: P.z - Math.cos(y) * a.ahead - Math.sin(y) * a.right }, a.s); }, st);
      else if (st.do === 'press') await page.evaluate(async (b) => { const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); /* (the page reads the pad once a drawn frame: held for two, and 120 ms at least) */
        window.__sim.set(b, true); await Promise.all([two(), new Promise((r) => setTimeout(r, 120))]); window.__sim.set(b, false); await two(); }, st.button);
      else if (st.do === 'hold') { await page.evaluate((b) => window.__sim.set(b, true), st.button); await page.waitForTimeout(st.s * 1000); await page.evaluate((b) => window.__sim.set(b, false), st.button); }
      else if (st.do === 'stick') { await page.evaluate((a) => window.__sim.set(a.stick, a.value), st); await page.waitForTimeout(st.s * 1000); await page.evaluate((a) => window.__sim.set(a, 0), st.stick); }
      else if (st.do === 'mark') { const was = await page.evaluate(() => (window.__tourWas = window.geoVR && window.geoVR.last(), true)); /* (wait for a report sent after this line, up to 3 s) */
        ok = was && await page.waitForFunction(() => { const l = window.geoVR.last(); return l && l !== window.__tourWas && l.spot; }, null, { timeout: 3000 }).then(() => true, () => false);
        if (ok) await page.evaluate(() => { window.__tourMark = { ...window.geoVR.last().spot }; }); else note = 'no fresh report in 3 s'; }
      else if (st.do === 'send') await page.evaluate((m) => window.geoVR.send(m), st.msg);
      else if (st.do === 'expect') { const end = Date.now() + st.s * 1000; let r;
        for (;;) { r = await page.evaluate(meets, [st.path, st.op, st.want]); if (r.ok || Date.now() >= end) break; await page.waitForTimeout(250); }
        ok = r.ok; note = st.path + ' was ' + r.got.slice(0, 80); }
      else if (st.do === 'shot' && shots) { const f = path.join(shots, st.name + '.png'); await page.screenshot({ path: f }); note = 'saved ' + path.basename(f); }
    } catch (e) { ok = false; note = String(e.message).split('\n')[0];
      await page.evaluate(() => { for (const k of ['A', 'B', 'X', 'Y', 'LB', 'LT', 'RT', 'View', 'Menu', 'Up', 'Down', 'Left', 'Right']) window.__sim.set(k, false); for (const k of ['lx', 'ly', 'rx', 'ry']) window.__sim.set(k, 0); }).catch(() => {}); /* (nothing left held for the next move) */ }
    const l = await page.evaluate(() => { const S = window.__tourS; clearInterval(S.iv); let seen = S.seen, fresh = true;
      if (!seen.length) { const s = window.geoVR && window.geoVR.last(); if (!s) return {}; fresh = false; seen = [{ pictures: s.pictures, late: s.late, worst: s.worst || 0, why: s.worstWhy || '', mode: s.mode }]; }
      const w = seen.reduce((a, b) => (b.worst > a.worst ? b : a));
      return { pictures: Math.min(...seen.map((x) => x.pictures)), late: seen.reduce((a, x) => a + x.late, 0), worst: Math.round(w.worst), why: w.why, mode: seen[seen.length - 1].mode, fresh }; }).catch(() => ({}));
    const row = { n: st.n, line: st.line, ok, note, ms: Date.now() - t0, ...l }; rows.push(row); log(row);
  }
  const end = await page.evaluate(() => ({ presses: { ...window.__sim.pad.presses }, poses: window.__sim.poses, glides: window.__sim.glides, camera: window.__sim.gum })).catch(() => ({ presses: {}, closed: true }));
  const pageErrs = opts.errs ? opts.errs.slice(errs0) : [];
  const allOk = rows.every((r) => r.ok) && !pageErrs.length && !end.presses.RB && !end.closed;
  return { ok: allOk, rows, end, pageErrs };
}

// the rows as a short table for a person
function table(res, name) {
  const pad = (s, n) => (String(s) + ' '.repeat(n)).slice(0, n), out = ['Tour ' + name + ': ' + (res.ok ? 'PASS' : 'FAIL'), pad('line', 5) + pad('move', 34) + pad('ok', 5) + pad('pics/s', 7) + pad('late', 6) + pad('worst ms', 9) + 'what'];
  for (const r of res.rows) out.push(pad(r.n, 5) + pad(r.line, 34) + pad(r.ok ? 'ok' : 'FAIL', 5) + pad((r.pictures ?? '') + (r.fresh === false ? '*' : ''), 7) + pad(r.late ?? '', 6) + pad(r.worst ?? '', 9) + [r.note, r.worst > 1000 ? 'worst gap over 1 s (' + r.why + ')' : ''].filter(Boolean).join('; '));
  out.push('(* no new report while that move ran: the last one is shown. Figures are this computer\'s, not the phone\'s.)');
  out.push('Buttons pressed: ' + JSON.stringify(res.end.presses) + ' (RB ' + (res.end.presses.RB || 0) + '); head poses sent: ' + res.end.poses + '; web camera asked: ' + res.end.camera + '; page errors: ' + res.pageErrs.length + (res.pageErrs.length ? ' (' + res.pageErrs.slice(0, 3).join(' | ') + ')' : ''));
  return out.join('\n');
}

module.exports = { parse, play, table, tourFile, list, BUTTONS };
