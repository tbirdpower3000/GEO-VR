// (0.7.1) the looks: each one chosen (waited for: the view reports once a second, slower on GitHub's machines) while standing, the view keeps drawing, and none throws
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ p, ok, errs, path, testsDir, window_v }) => {
  const lk = []; for (const L of ['survey', 'dusk', 'plain', 'clear']) { await p.evaluate((l) => window.geoVR.setLook(l), L); await p.waitForFunction((l) => window.geoVR.last().look === l && window.geoVR.last().pictures > 0, L, { timeout: 10000 }).catch(() => {}); const q = await p.evaluate(() => window.geoVR.last()); lk.push(q.look + ':' + q.pictures); }
  ok(lk.every((x, i) => x.startsWith(['survey', 'dusk', 'plain', 'clear'][i] + ':') && +x.split(':')[1] > 0), 'every look can be chosen and the view keeps drawing (' + lk.join(', ') + ')');
  // (0.8.7) the hand finder's pace: every picture while a hand is seen, ten looks a second at most while none is
  const rate = async (ms) => { const a = await p.evaluate(() => [window.geoVR.handSent(), performance.now()]); await p.waitForTimeout(ms); const b2 = await p.evaluate(() => [window.geoVR.handSent(), performance.now()]); return (b2[0] - a[0]) / ((b2[1] - a[1]) / 1000); }; /* (pictures handed to the finder, counted on the page) */
  const withHand = await rate(2500); await p.evaluate(() => window.geoVR.hand({ fakeOff: true }));
  /* (waited for, not timed: on a slow machine the finder's last answers, hand still seen, come back after the made-up hand is gone; the slow pace starts 2 s after the last one) */
  await p.waitForFunction(() => window.geoVR.handSeenAgo() > 2200, null, { timeout: 20000 }).catch(() => {}); const noHand = await rate(3000); await p.evaluate(() => window.geoVR.hand({ fakeOn: true }));
  ok(withHand >= 15 && noHand >= 4 && noHand <= 12, 'the hand finder looks at every picture while a hand is seen, ten times a second at most while none is (' + withHand.toFixed(1) + ' and ' + noHand.toFixed(1) + ' looks a second)');
  // (0.8.7) smooth before sharp: late pictures two seconds running make each eye's picture smaller; 20 clean seconds give it back
  const ew0 = (await p.evaluate(() => window.geoVR.last().lens.ew));
  await p.evaluate(() => window.geoVR.send({ eyesFeed: [[60, 10], [60, 10]] }));
  await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.eyes && l.eyes.scale < 1 && l.lens.ew < e0; }, ew0, { timeout: 10000 }).catch(() => {}); let ey = await p.evaluate(() => window.geoVR.last());
  const repEased = (await p.evaluate(() => window.geoVR.report())).match(/Graphics chip: .*/) || [''];
  ok(/eased to 85% across (just now|for \d+ s of this run) when pictures came late \(still eased at the end\)/.test(repEased[0]), 'a report made just after the eyes are made smaller says so (' + repEased[0] + ')');
  const ewLow = ey.lens.ew; ok(ey.eyes.scale === 0.85 && ewLow < ew0 && Math.abs(ewLow / ew0 - 0.85) < 0.02, 'with pictures late two seconds running, each eye\'s picture is made smaller (' + ew0 + ' to ' + ewLow + ' across)');
  // (0.9.5) a new run that starts with the smaller size kept from the run before says so, and counts only its own seconds
  await p.evaluate(() => window.geoVR.send({ go: true })); await p.waitForFunction(() => { const l = window.geoVR.last(); return l.eyes && l.eyes.from < 1; }, null, { timeout: 10000 }).catch(() => {});
  const repKept = (await p.evaluate(() => window.geoVR.report())).match(/Graphics chip: .*/) || [''];
  ok(/eased to 85% across (just now|for \d+ s of this run) \(kept from the run before, when pictures came late then\)/.test(repKept[0]), 'a run that starts with the eyes still smaller says it kept them from the run before (' + repKept[0] + ')');
  await p.evaluate(() => window.geoVR.send({ eyesFeed: Array.from({ length: 20 }, () => [60, 0]) }));
  await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.eyes && l.eyes.scale === 1 && l.lens.ew === e0; }, ew0, { timeout: 10000 }).catch(() => {}); ey = await p.evaluate(() => window.geoVR.last());
  ok(ey.eyes.scale === 1 && ey.lens.ew === ew0, 'after 20 s with none late, the eyes get their size back (' + ey.lens.ew + ' across)');
  // (0.9.6) a hot phone (iOS's thermal state, from the app) draws less: serious holds the eyes at 85% across at most;
  // nominal gives them back
  await p.evaluate(() => window.geoVR.send({ heat: 'serious' }));
  await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.heat && l.heat.now === 2 && l.lens.ew < e0; }, ew0, { timeout: 8000 }).catch(() => {}); ey = await p.evaluate(() => window.geoVR.last());
  ok(ey.heat && ey.heat.now === 2 && Math.abs(ey.lens.ew / ew0 - 0.85) < 0.02 && ey.eyes.scale === 1, 'a phone grown hot ("serious") has each eye\'s picture at 85% across, without counting it as late pictures (' + ew0 + ' to ' + ey.lens.ew + ')');
  const repHot = (await p.evaluate(() => window.geoVR.report())).match(/Graphics chip: .*/) || [''];
  ok(/less drawn while the phone was hot: .*serious \d+ s/.test(repHot[0]), 'the report says what was left undrawn while the phone was hot (' + repHot[0] + ')');
  await p.evaluate(() => window.geoVR.send({ heat: 'nominal' }));
  await p.waitForFunction((e0) => { const l = window.geoVR.last(); return l.heat && l.heat.now === 0 && l.lens.ew === e0; }, ew0, { timeout: 8000 }).catch(() => {}); ey = await p.evaluate(() => window.geoVR.last());
  ok(ey.heat.now === 0 && ey.lens.ew === ew0, 'cooled again ("nominal"), the eyes get their size back (' + ey.lens.ew + ' across)');
  // (0.9.5) a jump in the head's direction (90 degrees in 16 ms) is not guessed ahead across: the guess starts again
  await p.evaluate(() => { const t = performance.timeOrigin + performance.now() + 5000, q = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)]; window.geoVR.send({ head: q(0), t }); window.geoVR.send({ head: q(Math.PI / 2), t: t + 16 }); });
  await p.waitForFunction(() => { const l = window.geoVR.last(); return l.predict && l.predict.jumps > 0; }, null, { timeout: 5000 }).catch(() => {});
  ok(await p.evaluate(() => window.geoVR.last().predict.jumps > 0), 'a jump in the head\'s direction faster than a head turns is not guessed across (' + JSON.stringify(await p.evaluate(() => window.geoVR.last().predict)) + ')');
  await p.evaluate(() => window.geoVR.look(0, -70)); await p.waitForTimeout(800);
  ok(errs.length === 0, 'nothing threw' + (errs.length ? ': ' + errs.join('; ') : ''));
  const rep = await p.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/Pictures a second/.test(rep) && /Picks: \d+/.test(rep), 'Stop makes a report');
  ok(!/Under the ground: not opened/.test(rep) || /Under the ground: not opened \(Tools ring: LB/.test(rep), 'the report says Under the ground is in the Tools ring (LB), not only the spoken word (' + ((/Under the ground: .*/.exec(rep) || [''])[0]) + ')');
  { const ln = rep.split('\n'), lg = (/^For the log: (\{.*\})$/m.exec(rep) || [])[1]; let j = null; try { j = JSON.parse(lg); } catch (e) {}
    ok(/^In short: (smooth|mostly smooth|not smooth) \(\d+\.\d pictures a second, \d+% late, worst gap \d+ ms\)/.test(ln[1]) && ['SPEED', 'VIEW', 'PLACE AND MAP LAYERS', 'CONTROLS', 'SENSORS'].every((h) => ln.includes(h)) && ln.indexOf('SPEED') < ln.indexOf('CONTROLS'), 'the report opens with a short summary, then its lines under headings (' + ln[1] + ')');
    ok(j && j.v === window_v(rep) && typeof j.fps === 'number' && typeof j.late === 'number' && typeof j.gap === 'number' && Array.isArray(j.worked) && !/\d+\.\d{3,}\s*,/.test(lg), 'the report ends with one line for the log that a script can read, with no position (' + (lg || 'none').slice(0, 80) + ')');
    { const row = require('child_process').execFileSync(process.execPath, [path.join(testsDir, '..', 'scripts', 'report-row.cjs')], { input: rep }).toString().trim();
      ok(/^\| \d+ \w{3} \d{4} \| \d+\.\d+\.\d+ \| [^|]+ \| [^|]+ \| \d+\.\d \| \d+% \| \d+ ms \| \d+ \(\d+\) \| [^|]+ \| [^|]* \|$/.test(row) && !/\d+\.\d{3,}\s*,/.test(row), 'scripts/report-row.cjs turns the report into a REPORTS.md row (' + row.slice(0, 90) + ')'); }
    ok(/To look at: [^\n]*detail on demand: fell back, /.test(ln[1]) || !/last fallback/.test(rep), 'a fallback or a failure further down is named in the summary'); }
  ok(/Graphics chip: \d+ draws and \d+ thousand triangles a picture(; ground at the end \d+ of \d+ thousand triangles)?; each eye \d+x\d+, eased to 85% across for \d+ s/.test(rep) && /\d+\.\d looks a second/.test(rep), 'the report gives the graphics chip\'s share, the eyes\' size and the hand finder\'s looks a second (' + (rep.match(/Graphics chip: .*/) || [''])[0] + ')');
  const man = await p.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); if (!l) return null; const r = await fetch(l.href); return r.ok ? (await r.json()).display : null; });
  ok(man === 'fullscreen' && await p.evaluate(() => document.getElementById('homeTip').hidden), 'the page can be added to the Home Screen for the whole screen (the tip shows only on an iPhone in Safari)');
  ok(/Detail on demand: \d+ patches built \(\d+ from USGS lidar map, [1-9]\d* from standard tiles\)/.test(rep), 'the report says which source built each patch');
  ok(/Weather: not available for the middle of the place/.test(rep), 'with the weather service down, the report says so (' + (rep.match(/Weather: .*/) || [''])[0] + ')');
  ok(/guessed 25 ms ahead by the Rust part in [1-9]\d*% of pictures/.test(rep), 'the head is guessed ahead by the Rust part (' + (/Head: [^\n]*/.exec(rep) || [''])[0] + ')');
};
