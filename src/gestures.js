// Hand moves (0.7.7): what the hand does, read from the hand finder's 21 points, for the moves that ranked easiest in
// the hand control training games (see README, "Hand moves"):
// - a short pinch: a pick, made when the fingers open, so a pinch that turns into a drag does not also pick
// - pinch, hold and move: a drag; side to side turns the table, up and down zooms it
// - an open hand, fingers spread, held still for 0.6 s: back
// A hand lost for under a quarter of a second does not end a pinch or a drag (most slips in the carry game were that).
// Points come as 21 x (x, y, z) in the view's own frame: x to the right, y up, in any unit (parts of the camera's
// picture, or metres); every test is a share of the hand's size (wrist to the middle finger's knuckle), so it holds
// at any distance. No three.js here, so the checks can run it in Node.

const TIPS = [8, 12, 16, 20], KNUCKLES = [5, 9, 13, 17];
const d2 = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1]);

// the hand's shape: its size, and whether it is open (all four fingers out) or a fist (all four curled)
export function handShape(p) {
  const size = Math.max(1e-6, d2(p, 0, 9)); let out = 0, curled = 0;
  for (let f = 0; f < 4; f++) { const r = d2(p, 0, TIPS[f]) / Math.max(1e-6, d2(p, 0, KNUCKLES[f])); if (r > 1.5) out++; else if (r < 1.2) curled++; }
  const thumbOff = d2(p, 4, 8) / size, spread = d2(p, 8, 20) / size;
  return { size, open: out === 4 && thumbOff > 0.6 && spread > 0.5, fist: curled === 4, thumbOff };
}

export const GRACE_MS = 250, DRAG_START = 0.35, PALM_MS = 600, PALM_STILL = 0.25, PALM_LOOKS = 6; /* (an open hand must be seen still in 6 hand pictures, not one picture held over) */

export function makeHandMoves() {
  const s = { down: false, t0: 0, ax: 0, ay: 0, lx: 0, ly: 0, dragging: false, seen: -1e9,
    palmT: 0, palmX: 0, palmY: 0, palmN: 0, palmArmed: true, notOpenT: 0 };
  const counts = { taps: 0, drags: 0, palms: 0, saves: 0 };
  function endPinch(ev, released) { if (s.dragging) ev.push({ type: 'dragEnd' }); else if (released) { ev.push({ type: 'tap' }); counts.taps++; } s.down = false; s.dragging = false; }
  // now: ms; p: the points in the view's frame, or null when no hand is seen; pinch: the hand finder's pinch.
  // Call it once for each new hand picture (and with null while there is none), not once a frame.
  // Returns the moves that happened: tap, dragStart, drag (dx, dy in hand sizes), dragEnd, palm.
  function update(now, p, pinch) {
    const ev = [];
    if (!p) { // no hand: wait a quarter of a second before letting go of a pinch, then drop it (a lost hand is not a release)
      if (now - s.seen > GRACE_MS) { if (s.down) endPinch(ev, false); s.palmT = 0; s.palmArmed = true; }
      return ev; }
    if (s.down && now - s.seen > 60) counts.saves++; /* (the hand came back inside the grace, and the pinch held) */
    s.seen = now;
    const sh = handShape(p), cx = p[27], cy = p[28];
    if (pinch) {
      if (!s.down) { s.down = true; s.t0 = now; s.ax = s.lx = cx; s.ay = s.ly = cy; s.dragging = false; }
      else if (!s.dragging && Math.hypot(cx - s.ax, cy - s.ay) / sh.size > DRAG_START) { s.dragging = true; counts.drags++; ev.push({ type: 'dragStart' }, { type: 'drag', dx: (cx - s.ax) / sh.size, dy: (cy - s.ay) / sh.size }); s.lx = cx; s.ly = cy; } /* (the move that started the drag counts too) */
      else if (s.dragging) { ev.push({ type: 'drag', dx: (cx - s.lx) / sh.size, dy: (cy - s.ly) / sh.size }); s.lx = cx; s.ly = cy; }
      s.palmT = 0; return ev;
    }
    if (s.down) endPinch(ev, true);
    // the open hand: held still, it says back once; it is ready again once the hand has not been open for 0.3 s
    if (sh.open) { s.notOpenT = 0;
      if (!s.palmT || Math.hypot(cx - s.palmX, cy - s.palmY) / sh.size > PALM_STILL) { s.palmT = now; s.palmX = cx; s.palmY = cy; s.palmN = 1; }
      else if (++s.palmN >= PALM_LOOKS && s.palmArmed && now - s.palmT >= PALM_MS) { ev.push({ type: 'palm' }); counts.palms++; s.palmArmed = false; } }
    else { s.palmT = 0; if (!s.notOpenT) s.notOpenT = now; if (now - s.notOpenT > 300) s.palmArmed = true; }
    return ev;
  }
  return { update, counts, get dragging() { return s.dragging; } };
}
