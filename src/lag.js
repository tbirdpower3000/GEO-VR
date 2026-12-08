// (0.11.11) How quickly the app answers you (Brian, 8 Dec: "add in code to measure reaction time"). Two delays, each kept
// as a count in 1 ms steps (no list that grows through a long run), so the report can give the middle and the worst:
//   press  a controller button pressed (the time the controller says it was read) to the next picture drawn after it
//   head   the head reading a picture was drawn from (the time it was taken on the page) to that picture drawn
// "Drawn" is when the view has handed the picture to the graphics chip: the screen shows it a little after that (on a
// 60 Hz screen up to about 17 ms more), and that last part cannot be seen from a web page. No three.js: the checks run
// it in Node.
//
//   const l = lagCount()   l.add(ms)   l.sum() -> { n, mid, worst, over }   l.reset()
//   over: how many were more than 100 ms (a delay you would feel)
export const LAG_TOP = 2000, LAG_FELT = 100;
export function lagCount() {
  const bins = new Uint32Array(LAG_TOP + 1); let n = 0, over = 0;
  return {
    add(ms) { if (!(ms >= 0) || ms > LAG_TOP * 5) return false; /* (a clock that went wrong, not a delay) */ bins[Math.min(LAG_TOP, Math.round(ms))]++; n++; if (ms > LAG_FELT) over++; return true; },
    sum() { if (!n) return { n: 0, mid: 0, worst: 0, over: 0 }; let seen = 0, mid = 0, worst = 0;
      for (let i = 0; i <= LAG_TOP; i++) { if (!bins[i]) continue; if (seen < (n + 1) / 2 && seen + bins[i] >= (n + 1) / 2) mid = i; seen += bins[i]; worst = i; }
      return { n, mid, worst, over }; },
    reset() { bins.fill(0); n = 0; over = 0; },
  };
}
// one line of the run report for the two delays (src/main.js, reportText)
export function lagLine(l) {
  if (!l || (!l.press.n && !l.head.n)) return 'How fast the app answers: not measured (no picture drawn after a press or a head reading)';
  const one = (s, what) => s.n ? what + ' ' + s.mid + ' ms (middle), worst ' + s.worst + ' ms' + (s.worst >= LAG_TOP ? ' or more' : '') + ' over ' + s.n + (s.over ? ', ' + s.over + ' over ' + LAG_FELT + ' ms' : '') : null;
  return 'How fast the app answers: ' + [one(l.press, 'controller press to the next picture drawn'), one(l.head, 'head reading to its picture drawn')].filter(Boolean).join('; ') + ' (the screen shows a picture a little after it is drawn)';
}
