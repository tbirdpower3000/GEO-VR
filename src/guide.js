// The guided first 30 seconds in the headset: on the first run with the controller, five short steps teach it by doing
// (look round, A to stand, the left stick to walk, B to go back, the right stick and triggers to turn and zoom). Each
// step ends when you have done it, or after 20 s by itself so nobody is ever stuck, and then a last card says where the
// buttons are. Only the logic is here (plain, no three.js, so a check can run it in Node); src/draw-worker.js draws it
// and feeds it what happened. The page keeps "done" in localStorage geoGuide, so it shows once.
export const GUIDE_STEPS = [
  { key: 'look', badge: 'head', title: 'Look around', line: 'Turn your head. The model stays on its table.' },
  { key: 'stand', badge: 'A', title: 'Press A to stand on it', line: 'Put the ring on the model, then press A.' },
  { key: 'walk', badge: 'LS', title: 'Walk with the left stick', line: 'Push it forward to walk across the ground.' },
  { key: 'back', badge: 'B', title: 'Press B to go back', line: 'Back to the table, any time.' },
  { key: 'turn', badge: 'RS', title: 'Turn and zoom the table', line: 'Right stick turns it. The triggers zoom.' },
];
export const GUIDE_END = { key: 'end', badge: 'V', title: 'You are set', line: 'The View button shows every button. Menu stops.' };
// (0.11.33) a headset's Touch controllers, and an Xbox controller again if that is what you pick up there
const PAD_WORDS = [...GUIDE_STEPS, GUIDE_END].map((s) => ({ ...s })), TOUCH_WORDS = { stand: ['RT', 'Pull the trigger to stand on it', 'Point at the model, then pull the trigger.'], turn: ['RS', 'Turn and zoom the table', 'Use the right stick, or grab it with a grip.'], end: ['L3', 'You are set', 'Press the left stick to see every button. X: Tools.'] };
export function guideWords(way) { [...GUIDE_STEPS, GUIDE_END].forEach((s, i) => { Object.assign(s, PAD_WORDS[i]); const t = way === 'touch' && TOUCH_WORDS[s.key]; if (t) [s.badge, s.title, s.line] = t; }); }
export const STEP_MS = 20000, END_MS = 5000;

// what counts as done, from what the view reports each picture
const DONE = {
  look: (s) => s.turned >= 45, // degrees turned, either way, added up
  stand: (s) => s.mode === 'stand',
  walk: (s) => s.walked >= 2, // seconds with the left stick pushed
  back: (s) => s.mode === 'table',
  turn: (s) => s.tableMoved >= 1, // any turn or zoom of the table
};

export function makeGuide() {
  let i = -1, t0 = 0, start = 0, base = null; const out = { done: 0, timedOut: 0, ms: 0, finished: false };
  const now = () => (i < 0 ? null : i < GUIDE_STEPS.length ? GUIDE_STEPS[i] : i === GUIDE_STEPS.length ? GUIDE_END : null);
  return {
    out,
    get active() { return i >= 0 && i <= GUIDE_STEPS.length; },
    get step() { return now(); },
    get index() { return i; },
    // (0.9.6) each guide counts its own steps: the view lives on between runs, and Brian's 0.9.2 report, the guide's
    // second showing in one visit, said "8 of 5 steps done"
    begin(t, s) { i = 0; t0 = start = t; base = { ...s }; Object.assign(out, { done: 0, timedOut: 0, ms: 0, finished: false }); },
    stop(t) { if (!this.active) return; i = GUIDE_STEPS.length + 1; out.ms = t - start; out.finished = true; },
    // s: { turned, mode, walked, tableMoved } as running totals; the step counts only what happened since it began.
    // Returns true when the step changed, so the view redraws the card.
    tick(t, s) {
      if (!this.active) return false; const st = now();
      if (st.key === 'end') { if (t - t0 >= END_MS) { i++; out.ms = t - start; out.finished = true; return true; } return false; }
      const since = { mode: s.mode, turned: s.turned - base.turned, walked: s.walked - base.walked, tableMoved: s.tableMoved - base.tableMoved };
      const did = DONE[st.key](since), late = t - t0 >= STEP_MS; if (!did && !late) return false;
      if (did) out.done++; else out.timedOut++;
      i++; t0 = t; base = { ...s };
      // a step already done skips itself (back to the table when you are on it already, say)
      while (i < GUIDE_STEPS.length && GUIDE_STEPS[i].key === 'back' && s.mode === 'table') i++;
      return true;
    },
    line() { return out.finished || i >= 0 ? 'Guide: ' + out.done + ' of ' + GUIDE_STEPS.length + ' steps done by doing, ' + out.timedOut + ' moved on by themselves' + (out.finished ? ', ' + Math.round(out.ms / 1000) + ' s' : ', stopped early') : 'Guide: not shown'; },
  };
}
