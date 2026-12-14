// The balloon-drop mission (src/hab/: atmosphere, winds, balloon, glider, mission), checked with no browser in under a
// second against the standard atmosphere tables and the design study's numbers (glider_calc.py in the "space"
// project). Each acceptance example Brian approved is one check here.
//   node tests/hab.test.cjs
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
let fails = 0; const ok = (c, what) => { console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails++; };
const src = (f) => import(pathToFileURL(path.join(__dirname, '..', 'src', 'hab', f)).href);
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
(async () => {
  const { isa } = await src('atmosphere.js'), { PRESETS, windAt, fromLevels } = await src('winds.js'), { size, climb } = await src('balloon.js');
  const { gliderOf, polar } = await src('glider.js'), { run } = await src('mission.js');
  const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'models', 'hab-glider.json'), 'utf8'));
  // the air (1976 standard atmosphere tables)
  ok(near(isa(0).rho, 1.2250, 0.001) && near(isa(0).p, 101325, 1e-6), 'sea level: 1.225 kg/m3, 1013.25 hPa');
  ok(near(isa(11000).T, 216.65, 1e-4) && near(isa(11000).p, 22632, 0.001), 'the tropopause at 11 km: -56.5 C, 226.3 hPa');
  ok(near(isa(28000).rho, 0.0246, 0.01), 'A: the air at 28 km is 0.0246 kg/m3 within 1% (' + isa(28000).rho.toFixed(4) + ')');
  ok(near(isa(30000).p, 1171.9, 0.005), '30 km geopotential: 11.72 hPa (the 1976 table; 11.97 hPa is 30 km geometric)');
  // the wind
  ok(windAt(PRESETS.winter, 10000).e === 45 && windAt(PRESETS.winter, 40000).e === 25 && windAt(PRESETS.summer, 25000).e === -10, 'the presets read back at their rows and hold the top row above it');
  const f = fromLevels([{ h: 0, speed: 10, from: 270 }]); ok(Math.abs(f.rows[0].e - 10) < 1e-9 && Math.abs(f.rows[0].n) < 1e-9, 'a forecast wind from the west (270 deg) blows toward the east');
  // the balloon (CUSF method)
  const b = size({ balloonG: 1200, payloadKg: 2.0, gas: 'He', climb: 5 });
  ok(near(b.fillM3, 4.54, 0.01) && near(b.neckLiftKg, 3.55, 0.01) && near(b.burstM, 28980, 0.01), '1,200 g balloon, 2.0 kg, helium: 4.54 m3, 3.55 kg neck lift, bursts near 29.0 km');
  ok(size({ balloonG: 1200, payloadKg: 2.0, gas: 'H2' }).fillM3 < b.fillM3, 'hydrogen needs less gas than helium for the same climb');
  let threw = false; try { size({ balloonG: 999 }); } catch (e) { threw = /burst size/.test(e.message); } ok(threw, 'an unknown balloon size says so in plain words');
  // the glider (design study figures at 1.8 kg, as glider_calc.py)
  const heavy = JSON.parse(JSON.stringify(spec)); heavy.figures.massTakeoff.value = 1.8; heavy.otherFigures.meanChord = { value: 0.20, unit: 'm', source: 'design', accuracy: 'as glider_calc.py' };
  const gl = gliderOf(heavy), p0 = polar(gl, 0, 0.6);
  ok(near(p0.v, 12.3, 0.01) && near(p0.sink, 1.02, 0.02) && near(p0.LD, 12, 0.01), 'D: at sea level it glides at 12.3 m/s, sinking 1.0 m/s (glide ratio 12)');
  ok(near(polar(gl, 30000, 0.6).v, 101, 0.01), 'at 30 km it must fly at 101 m/s');
  // the mission (B, C)
  const w = run({ spec: heavy, wind: PRESETS.winter, releaseM: 28000, batteryWh: 50 });
  ok(near(w.ascent.e, 129e3, 0.03) && near(w.glideEnd.e, 12e3, 0.25) && w.maxMach < 0.3, 'B: winter, 28 km: drifts ' + (w.ascent.e / 1e3).toFixed(0) + ' km east, the glide ends ' + (w.glideEnd.e / 1e3).toFixed(1) + ' km short (design: 129 and 12), under Mach 0.3');
  ok(w.finalDist < 200 && w.motorM > 10e3, 'B: the 50 Wh motor flies the last ' + (w.motorM / 1e3).toFixed(1) + ' km home');
  const s = run({ spec: heavy, wind: PRESETS.summer, releaseM: 28000 });
  ok(s.overHomeM > 20000 && s.finalDist < 200, 'C: summer, 28 km: over home still ' + (s.overHomeM / 1e3).toFixed(1) + ' km up');
  const c = run({ spec: heavy, wind: PRESETS.calm, releaseM: 25000, batteryWh: 0 });
  ok(c.ascent.e === 0 && c.finalDist === 0, 'calm air: no drift, lands home');
  const real = run({ spec, wind: PRESETS.winter, releaseM: 28000 });
  ok(Number.isFinite(real.finalDist), 'the planned 1.67 kg build (with its bays) flies the same mission (glide ends ' + (real.glideEnd.e / 1e3).toFixed(1) + ' km short)');
  // the payload bays (src/hab/bays.js); 1,318 g is the airframe, avionics, logger and batteries without the bays
  const { check, LOADOUT } = await src('bays.js'), bay = check(LOADOUT);
  ok(bay.ok && bay.busW <= 1.4 && bay.ballastG.nose === 25 && bay.ballastG.right === 30, 'the planned load-out fits: 1.15 W from the bays, 25 g nose ballast, 30 g in the right wing to match the Geiger tube');
  ok(1318 + bay.massG <= 1814, 'glider with the planned bays: ' + (1318 + bay.massG) + ' g, under the 4 lb (1,814 g) balloon-rule limit');
  const bad = check({ left: 'muonPair', right: 'geiger', centre: 'camera' });
  ok(!bad.ok && bad.problems.some((t) => /does not fit/.test(t)) && bad.problems.some((t) => /90 g at most/.test(t)), 'a module in the wrong bay is refused in plain words (size, weight, slot)');
  ok(!check({ centre: 'muonPair', left: 'geiger', right: 'air' }, { muonPair: { name: 'big', g: 160, W: 1.4, size: [1, 1, 1] }, geiger: { name: 'g', g: 60, W: 0.15, size: [1, 1, 1] }, air: { name: 'a', g: 20, W: 0.16, size: [1, 1, 1] } }).ok, 'bays drawing more than 1.4 W are refused');
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
