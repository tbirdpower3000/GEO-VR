// The Apollo 11 landing, step 1 (src/lander.js): the lunar module flown by its autopilot from the start of powered
// descent to the ground, with no pictures, and checked against what Eagle did in 1969 (assets/models/lm5.json,
// events1969). Under a second, no browser:  node tests/lander.test.cjs
// What it shows is the sums only: nothing here was flown in the headset or tried on a phone.
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const root = path.join(__dirname, '..');
(async () => {
  const L = await import(pathToFileURL(path.join(root, 'src', 'lander.js')).href);
  const spec = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'models', 'lm5.json'), 'utf8'));

  // the spec follows the aircraft standard, and every figure says where it came from and how sure it is (rule C8)
  ok(spec.standard === 'geo-vr-aircraft' && spec.v === 1 && spec.kind === 'lander', 'lm5.json is a geo-vr-aircraft v1 spec of kind lander');
  const ids = new Set(spec.sources.map((s) => s.id)), bad = [];
  for (const [k, f] of Object.entries(spec.figures)) {
    if (f.value === null) { if (!f.why) bad.push(k + ' (null with no reason)'); continue; }
    if (!f.unit || !f.accuracy) bad.push(k + ' (no unit or accuracy)');
    if (f.source !== null && !ids.has(f.source)) bad.push(k + ' (unknown source ' + f.source + ')');
  }
  ok(!bad.length, 'every figure has a unit, an accuracy and a known source, or is null with a reason' + (bad.length ? ': ' + bad.join(', ') : ''));
  ok(spec.sources.every((s) => /^https:\/\//.test(s.url || '') && s.fix && (s.fix.url || s.fix.none)), 'every source has a link and a way to correct it, or says why there is none');

  // the autopilot's curve: from rest at 0, it reaches 100 m at 2 m/s in 20 s
  { let p = 0, v = 0; for (let t = 0; t < 20 - 1e-9; t += 0.01) { const a = L.aimAccel(p, v, 100, 2, 0, 20 - t); v += a * 0.01; p += v * 0.01; }
    ok(Math.abs(p - 100) < 1 && Math.abs(v - 2) < 0.2, 'the guidance curve reaches its target place and speed (' + p.toFixed(1) + ' m, ' + v.toFixed(2) + ' m/s)'); }

  // the descent, from the start of the burn
  const lm = L.lander(spec).startPdi(), dt = 0.1, start = { m: lm.mass, f: lm.fuel };
  ok(Math.abs(lm.vx - 1695) < 10 && Math.abs(lm.h - 15240) < 1, 'it starts as Eagle did: about 15 km up at ' + lm.vx.toFixed(0) + ' m/s (1969: about 1,695 m/s)');
  let badThrottle = 0, fullAfterP63 = 0, maxTilt = 0;
  while (!lm.landed && !lm.crashed && lm.t < 1200) {
    lm.step(dt);
    const th = lm.throttle;
    if (lm.t > L.IGNITION_LOW + dt && lm.phase !== 'down' && lm.fuel > 0 && !(th === 1 || (th >= 0.1 - 1e-9 && th <= 0.6 + 1e-9))) badThrottle++;
    if (lm.phase !== 'P63' && th === 1) fullAfterP63++;
    if (lm.phase === 'P66') maxTilt = Math.max(maxTilt, Math.abs(lm.pitch));
  }
  const ev = (w) => (lm.events.find((e) => e.what === w) || {}).t, r = spec.events1969;
  console.log('     autopilot vs 1969 (seconds after the start of the burn):');
  for (const [k, w] of [['throttleDown', 'throttle down'], ['p64', 'P64'], ['p66', 'P66'], ['contact', 'contact']]) console.log('       ' + w.padEnd(14) + String(ev(w)).padStart(7) + '   1969: ' + r[k].value);
  console.log('       fuel left      ' + lm.fuel.toFixed(0).padStart(7) + ' kg of ' + start.f + ' kg at the start; landed ' + lm.x.toFixed(0) + ' m from the aim point');
  ok(lm.landed && !lm.crashed, 'it lands gently (' + lm.vh.toFixed(2) + ' m/s down, ' + Math.abs(lm.vx).toFixed(2) + ' m/s sideways)');
  ok(Math.abs(ev('throttle down') - r.throttleDown.value) <= 45, 'the engine throttles down within 45 s of when it did in 1969');
  ok(Math.abs(ev('P64') - r.p64.value) <= 30, 'the approach (P64) starts within 30 s of 1969');
  ok(Math.abs(ev('P66') - r.p66.value) <= 40, 'the last part (P66) starts within 40 s of 1969');
  ok(ev('contact') >= 640 && ev('contact') <= r.contact.value, 'the autopilot touches down before 1969\'s 755 s (Armstrong flew on past West crater), but not more than 2 minutes before');
  ok(lm.fuel > 0 && lm.fuel < 0.2 * start.f, 'fuel is left, but not much: under a fifth of what it started with');
  ok(Math.abs(lm.x) < 300, 'it lands within 300 m of where it was aimed');
  ok(Math.abs(start.m - lm.mass - lm.used) < 1e-6 && Math.abs(start.f - lm.fuel - lm.used) < 1e-6, 'the mass falls by exactly the fuel burnt');
  ok(!badThrottle, 'the throttle stays in the real engine\'s range: 10% to 60%, or the fixed full setting' + (badThrottle ? ' (' + badThrottle + ' steps outside)' : ''));
  ok(!fullAfterP63, 'the fixed full setting is only used in the braking phase (P63)');
  ok(maxTilt < 30 * Math.PI / 180, 'in the last part it never leans more than 30 degrees (' + (maxTilt * 180 / Math.PI).toFixed(0) + ')');
  // easy mode: the sums run to P64 at once, then a pilot holding a way down of 1 m/s and no lean flies P66 and lands gently
  { const e = L.lander(spec); e.startApproach(); const t64 = e.t; let used66 = null;
    for (let i = 0; i < 40000 && !e.landed && !e.crashed; i++) { if (e.phase === 'P66' && !e.pilot) { e.pilot = { rate: -1, tilt: 0 }; used66 = e.t; } e.step(0.1); }
    ok(t64 > 450 && t64 < 560 && used66 > t64 && e.landed && !e.crashed && e.fuel > 0, 'easy mode: from P64 (' + t64.toFixed(0) + ' s), a pilot holding -1 m/s and no lean from P66 lands gently (' + e.vh.toFixed(2) + ' m/s down, ' + Math.abs(e.vx).toFixed(2) + ' m/s sideways, ' + e.fuel.toFixed(0) + ' kg left, ' + (e.t - t64).toFixed(0) + ' s from P64)'); }
  // with a missing spec the defaults still fly
  const plain = L.lander().startPdi(); while (!plain.landed && !plain.crashed && plain.t < 1200) plain.step(dt);
  ok(plain.landed, 'with no spec the built-in figures still land');
  process.exit(fails ? 1 : 0);
})();
