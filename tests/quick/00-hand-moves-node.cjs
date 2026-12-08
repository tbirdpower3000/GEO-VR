// (0.7.7) the hand moves on their own, in Node: made-up hands in the view's frame (x right, y up, hand size 0.1)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ ok, path, root }) => {
  const { makeHandMoves, handShape } = await import(require('url').pathToFileURL(path.join(root, 'src', 'gestures.js')).href);
  const hand = (x, y, how) => { const p = new Float32Array(63), set = (i, dx, dy) => { p[i * 3] = x + dx; p[i * 3 + 1] = y + dy; };
    set(0, 0, -0.1); set(9, 0, 0); // wrist below, the middle knuckle at (x, y)
    const fx = [-0.035, 0, 0.025, 0.05];
    for (let f = 0; f < 4; f++) { const k = 5 + f * 4, len = how === 'fist' ? 0.0 : 0.09; set(k, fx[f], 0); set(k + 1, fx[f] * 1.1, how === 'fist' ? -0.02 : len * 0.4); set(k + 2, fx[f] * 1.2, how === 'fist' ? -0.04 : len * 0.7); set(k + 3, fx[f] * (how === 'open' ? 1.8 : 1.2), how === 'fist' ? -0.03 : len); }
    set(1, -0.04, -0.07); set(2, -0.06, -0.05); set(3, -0.08, -0.03); set(4, how === 'pinch' ? -0.035 : -0.11, how === 'pinch' ? 0.085 : -0.01);
    return p; };
  ok(handShape(hand(0, 0, 'open')).open && !handShape(hand(0, 0, 'open')).fist, 'hand moves: an open hand reads as open');
  ok(handShape(hand(0, 0, 'fist')).fist && !handShape(hand(0, 0, 'fist')).open, 'hand moves: a fist reads as a fist, not open');
  let m = makeHandMoves(), ev = [], t = 0; const run = (p, pinch, ms) => { for (let e = 0; e < ms; e += 33) { t += 33; ev.push(...m.update(t, p, pinch)); } };
  run(hand(0, 0, 'pinch'), false, 200); run(hand(0, 0, 'pinch'), true, 200); run(hand(0, 0, 'pinch'), false, 100);
  ok(ev.filter((e) => e.type === 'tap').length === 1 && !ev.some((e) => e.type === 'dragStart'), 'hand moves: a short still pinch is one pick, made as the fingers open');
  ev = []; run(hand(0, 0, 'pinch'), true, 100); for (let q = 1; q <= 10; q++) run(hand(0.01 * q, 0, 'pinch'), true, 33); run(hand(0.1, 0, 'pinch'), false, 100);
  const dx = ev.filter((e) => e.type === 'drag').reduce((a, e) => a + e.dx, 0);
  ok(!ev.some((e) => e.type === 'tap') && ev.some((e) => e.type === 'dragStart') && dx > 0.5, 'hand moves: a pinch moved a hand-length to the right is a drag to the right, not a pick (' + dx.toFixed(2) + ' hand sizes)');
  ev = []; run(hand(0, 0, 'pinch'), true, 100); for (let q = 1; q <= 5; q++) run(hand(0.01 * q, 0, 'pinch'), true, 33); run(null, false, 165); for (let q = 6; q <= 10; q++) run(hand(0.01 * q, 0, 'pinch'), true, 33); run(hand(0.1, 0, 'pinch'), false, 100);
  ok(ev.filter((e) => e.type === 'dragStart').length === 1 && ev.filter((e) => e.type === 'dragEnd').length === 1 && m.counts.saves >= 1, 'hand moves: a hand lost for 0.17 s mid-drag keeps the drag going');
  ev = []; run(hand(0, 0, 'pinch'), true, 100); run(null, false, 400); run(hand(0, 0, 'open'), false, 100);
  ok(!ev.some((e) => e.type === 'tap'), 'hand moves: a pinch whose hand is lost for 0.4 s is dropped, not picked');
  ev = []; run(hand(0, 0, 'open'), false, 700);
  ok(ev.filter((e) => e.type === 'palm').length === 1, 'hand moves: an open hand held still 0.6 s says back, once');
  ev = []; run(hand(0, 0, 'open'), false, 1500);
  ok(!ev.some((e) => e.type === 'palm'), 'hand moves: holding it open longer does not say back again');
  m = makeHandMoves(); ev = []; for (let q = 0; q < 25; q++) { t += 33; ev.push(...m.update(t, hand(0.03 * q, 0, 'open'), false)); }
  ok(!ev.some((e) => e.type === 'palm'), 'hand moves: an open hand sweeping past does not say back');
  m = makeHandMoves(); ev = []; for (let q = 0; q < 5; q++) { t += 330; ev.push(...m.update(t, hand(0, 0, 'open'), false)); }
  ok(!ev.some((e) => e.type === 'palm'), 'hand moves: an open hand seen in only a few hand pictures (3 a second) does not say back');
  ev = []; run(hand(0, 0, 'fist'), false, 1000);
  ok(!ev.length, 'hand moves: a fist does nothing yet');
};
