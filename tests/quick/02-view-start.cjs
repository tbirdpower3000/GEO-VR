// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ p, port, ok, pace, firstPart }) => {
  await p.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&fakehand=1&ahead=0'); /* (0.10.10: nothing fetched ahead, so the detail checks count only the tiles a patch asks for) */
  await p.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
  await p.evaluate(() => window.geoVR.look(-10, -32)); await p.waitForTimeout(1500);
  /* (0.11.6: on GitHub's software stand-in the start can pass a whole second with no picture (8 Dec, PR 109); wait up to 10 s for a second that has some) */
  await p.waitForFunction(() => window.geoVR.last().pictures > 0, null, { timeout: 10000 }).catch(() => {});
  let s = await p.evaluate(() => window.geoVR.last());
  pace(s.pictures > 0, 'pictures are drawn (' + s.pictures + ' in the last second, ' + s.backend + ')');
  ok(/St\. Helens|Canyon|Yosemite/.test(s.site) && s.buildMs > 0, 'the terrain is built (' + s.site + ', ' + Math.round(s.buildMs) + ' ms)');
  ok(s.lens && s.lens.ew > 0, 'each eye is fitted to the lenses');
  // (8 Dec 2026) the hand-moves pinch runs once a check, in the first of GitHub's three parts, as it did before the split:
  // this part runs in all three, and three goes at a slow pinch turned a rare miss into a common one
  if (firstPart) {
  // (0.7.7) hand moves, on by default: the made-up hand pinches while it circles, so each pinch is a drag that turns
  // and zooms the table and moves nobody; with hand moves off, the same pinch stands you at full size
  // (0.8.5) the made-up hand's pinch can end before it has moved far enough to be a drag, on a slow machine most of
  // all: then it is a short pinch, which picks and stands you at full size, and drags no longer turn a table. That is
  // right, so the check goes back to the table each time it happens and waits (up to 40 s) for a drag that turns or
  // zooms it; no move may come from anything but a short pinch.
  await p.waitForFunction(() => { const l = window.geoVR.last(); if (!l || !l.handMoves) return false;
    if (l.mode !== 'on the table' && window.__lastBack !== l.handMoves.taps) { window.__lastBack = l.handMoves.taps; window.geoVR.send({ cmd: 'table' }); }
    return l.mode === 'on the table' && l.handMoves.drags >= 1 && (l.handMoves.turned !== 0 || l.handMoves.zoomed !== 1); }, null, { timeout: 40000, polling: 250 }).catch(() => {}); s = await p.evaluate(() => window.geoVR.last());
  ok(s.mode === 'on the table' && s.handMoves && s.handMoves.drags >= 1 && (s.handMoves.turned !== 0 || s.handMoves.zoomed !== 1) && (s.moves || 0) <= s.handMoves.taps, 'hand moves: a pinch that moves turns or zooms the table and does not move you (' + (s.handMoves && s.handMoves.drags) + ' drags, ' + (s.handMoves && s.handMoves.palms) + ' open-hand backs, hand turned ' + (s.handMoves && s.handMoves.turned) + ', turned ' + s.tableView.yaw + ' degrees, zoom ' + s.tableView.zoom.toFixed(2) + ')');
  }
  await p.evaluate(() => window.geoVR.send({ cmd: 'reset' })); await p.evaluate(() => window.geoVR.send({ ctl: { hand: false } }));
  await p.waitForFunction(() => { const l = window.geoVR.last(); return l && l.mode === 'standing at full size'; }, null, { timeout: 12000 }).catch(() => {}); s = await p.evaluate(() => window.geoVR.last());
  ok(s.mode === 'standing at full size' && s.moves >= 1, 'a pinch on the model stands you at full size (hand moves off)');
};
