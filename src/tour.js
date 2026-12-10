// The phone test tour and the heat test (GEO-VR 2.0, step 1: prove what is there before adding more; Brian, 10 Dec
// 2026, chose "pause features 1-2 days").
// The tour walks the wearer through the Tools wheel's untried tools, one card at a time: it says where the tool is
// (LB, the group, A), waits until the tool is used, leaves 15 s to try it, then moves on. A tool not opened within 60 s
// is passed over and counted as not reached, so nobody is ever stuck. The report's "Tour:" line then says which tools
// ran, and each tool's own report line says how it went. The heat test holds one setting for a 5-minute run (the heat
// ladder) so runs can be set side by side. Only the logic is here (plain, no three.js, so a check runs it in Node);
// src/main.js feeds it the Tools wheel's use counts and shows its cards through the view.

// in the order the wheel's groups come, so the wearer moves through each group once (src/padmap.js TOOL_GROUPS)
export const TOUR = [
  { id: 'note', group: 'Field', name: 'Field note', line: 'Drops a note at the ring. Hold A on it for a voice memo.' },
  { id: 'sources', group: 'Field', name: 'Sources', line: 'Where each layer comes from and how good it is.' },
  { id: 'pass', group: 'Look', name: 'See-through', line: 'The camera in both eyes. Again for Walk, again for Off.' },
  { id: 'look', group: 'Look', name: 'Look', line: 'The next light: clear day, dusk, survey lines, plain.' },
  { id: 'under', group: 'Look', name: 'Under the ground', line: 'A hole at your feet with the rock column on its walls.' },
  { id: 'deeptime', group: 'Look', name: 'Deep time', line: 'This spot millions of years ago. Again goes further back.' },
  { id: 'rock', group: 'Sky and Earth', name: 'What rock', line: 'Aim the ring at the ground to see the rock there.' },
  { id: 'sextant', group: 'Sky and Earth', name: 'Sextant', line: 'Aim at a star and press A for a sight.' },
  { id: 'earth', group: 'Sky and Earth', name: 'Earth globe', line: 'Spin the Earth and pick a spot.' },
  { id: 'atlas', group: 'Sky and Earth', name: 'Gravity map', line: 'Gravity, then the geoid, laid on the ground.' },
  { id: 'rings', group: 'Fly', name: 'Ring run', line: 'Fly through the rings. B lands.' },
  { id: 'drone', group: 'Fly', name: 'Fly drone', line: 'Your drone from My drones over the place. B stops.' },
];
export const TRY_MS = 15000, WAIT_MS = 60000, NUDGE_MS = 20000, END_MS = 6000, FIRST_MS = 4000;

// the heat ladder: one change at a time against the app as it is, 5 minutes each, the phone cool between
export const HEAT_RUNGS = {
  asis: { name: 'as it is', note: 'nothing changed' },
  noar: { name: 'ARKit off', note: 'the head from the motion sensor only; no camera, no LiDAR' },
  nophotos: { name: 'photos off', note: 'no aerial photos on the ground' },
  eyes85: { name: 'eyes 85%', note: 'each eye held at 85% across' },
};
export const HEAT_MS = 5 * 60 * 1000;
export const heatRung = (v) => (Object.prototype.hasOwnProperty.call(HEAT_RUNGS, v) ? v : '');

export function makeTour(steps = TOUR) {
  let i = -1, t0 = 0, start = 0, usedAt = 0, nudged = 0, base = {};
  const res = steps.map(() => null); // 'tried' or 'not reached'
  const count = (u, id) => (u && u[id]) || 0;
  const card = (k) => { const s = steps[k]; return { kicker: 'Test tour · ' + (k + 1) + ' of ' + steps.length, title: s.name, line: 'LB, ' + s.group + ', then A on ' + s.name + '. ' + s.line, ms: 9000 }; };
  const api = {
    get active() { return i >= 0 && i <= steps.length; },
    get index() { return i; },
    // the first card comes 4 s in, once the place has shown its own card
    begin(t, used) { i = 0; t0 = start = t; usedAt = 0; nudged = t - NUDGE_MS + FIRST_MS; base = { ...(used || {}) }; res.fill(null); api.ms = 0; },
    // tools still waiting when the run stops count as not shown (stopped early), not as missed
    stop(t) { if (i >= 0 && i <= steps.length) { i = steps.length + 1; api.ms = t - start; } },
    // used: the Tools wheel's use counts so far (src/main.js tools.used). Returns a card to show, or null.
    tick(t, used) {
      if (!api.active) return null;
      if (i === steps.length) { if (t - t0 >= END_MS) { i++; api.ms = t - start; } return null; }
      const s = steps[i];
      if (!usedAt && count(used, s.id) > count(base, s.id)) { usedAt = t; res[i] = 'tried'; }
      const next = usedAt ? t - usedAt >= TRY_MS : t - t0 >= WAIT_MS;
      if (!next) { if (!usedAt && t - nudged >= NUDGE_MS) { nudged = t; return card(i); } return null; }
      if (!usedAt) res[i] = 'not reached';
      i++; t0 = nudged = t; usedAt = 0; base = { ...(used || {}) };
      if (i < steps.length) return card(i);
      const n = res.filter((r) => r === 'tried').length;
      return { kicker: 'Test tour · done', title: n + ' of ' + steps.length + ' tools tried', line: 'Press Menu to stop, then Copy report on the start page.', ms: END_MS + 3000 };
    },
    ms: 0,
    results: () => steps.map((s, k) => ({ id: s.id, name: s.name, got: res[k] })),
    line() {
      if (i < 0) return null;
      const tried = steps.filter((s, k) => res[k] === 'tried').map((s) => s.name), not = steps.filter((s, k) => res[k] === 'not reached').map((s) => s.name), left = steps.length - tried.length - not.length;
      return 'Test tour: ' + tried.length + ' of ' + steps.length + ' tools tried' + (tried.length ? ' (' + tried.join(', ') + ')' : '') + (not.length ? '; not reached: ' + not.join(', ') : '') + (left ? '; ' + left + ' not shown (stopped before them)' : '') + (api.ms ? '; ' + Math.round(api.ms / 1000) + ' s' : '');
    },
  };
  return api;
}

// the report's heat test line: which rung, and whether the run lasted the 5 minutes the ladder needs
export function heatLine(rung, secs) {
  if (!rung) return null; const r = HEAT_RUNGS[rung];
  return 'Heat test: ' + r.name + ' (' + r.note + '); ran ' + Math.round(secs) + ' s' + (secs * 1000 >= HEAT_MS ? ', the full 5 minutes' : ', short of the 5 minutes, so not a fair rung');
}
