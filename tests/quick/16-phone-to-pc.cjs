// (0.7.9) send to a computer: the phone and pc.html in two tabs, linked by a code (notes swapped between the tabs, not a relay)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  if (process.env.THREE_DIR) await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await ctx.route(/qrcode-generator/, (rt) => rt.abort());
  const pc = await ctx.newPage(); pc.on('pageerror', (e) => errs.push('pc.html: ' + e.message));
  await pc.goto('http://localhost:' + port + '/pc.html?relay=local&code=TEST23');
  // (after a security review) a code in the address asks first; saying no sends nothing
  const no = await ctx.newPage(); let asked = ''; no.on('dialog', (d) => { asked = d.message(); d.dismiss(); });
  await no.goto('http://localhost:' + port + '/index.html?relay=https://relay.example&link=TEST23'); await no.waitForTimeout(1500);
  ok(/code TEST23/.test(asked) && /relay\.example/.test(asked) && await no.evaluate(() => !/Linked|Looking/.test(document.getElementById('linkState').textContent)), 'a code in the address asks before sending, names an unusual relay, and sends nothing on No');
  await no.close();
  const k = new URL(await pc.evaluate(() => window.geoPC.url())).searchParams.get('k');
  ok(k && k.length >= 22, 'the QR code carries a long secret beside the code (' + (k || '').length + ' characters)');
  const ph = await ctx.newPage(); ph.on('pageerror', (e) => errs.push(e.message)); await ph.setViewportSize({ width: 844, height: 390 });
  let askedYes = ''; ph.on('dialog', (d) => { askedYes = d.message(); d.accept(); });
  await ph.goto('http://localhost:' + port + '/index.html?auto=1&webgl=1&fakehand=1&relay=local&link=TEST23&k=' + k + '&geo=46.2,-122.2,1500');
  await pc.waitForFunction(() => window.geoPC.state().kinds.stats >= 2 && window.geoPC.state().kinds.head > 20, null, { timeout: 30000 }).catch(() => {});
  let S7 = await pc.evaluate(() => window.geoPC.state());
  ok(S7.kinds.head > 20 && S7.kinds.stats >= 2 && S7.kinds.info >= 1, 'the computer\'s page gets the phone\'s head, figures and details (' + JSON.stringify(S7.kinds) + ')');
  ok(S7.path.length >= 1 && S7.pos && Math.abs(S7.pos.e) < 1, 'the GPS shows as metres from the first fix');
  const mPc = await pc.evaluate(() => document.getElementById('match').textContent), mPh = await ph.evaluate(() => document.getElementById('linkState').textContent);
  const mw = (/Match word: (\w{4})/.exec(mPc) || [])[1];
  ok(/code TEST23/.test(askedYes) && mw && mPh.includes(mw) && /QR code/.test(mPc), 'after Yes, both screens show the same match word, linked with the secret (' + mw + ')');
  await pc.evaluate(() => document.getElementById('rec').click()); await pc.waitForTimeout(1500);
  const recLines = await pc.evaluate(() => window.geoPC.rec()); await pc.evaluate(() => { window.__dl = 0; });
  ok(recLines.length > 20 && JSON.parse(recLines[0]).format === 'geo-vr-stream' && recLines.slice(1).every((l) => { const m = JSON.parse(l); return typeof m.t === 'number' && typeof m.k === 'string'; }), 'a recording is one reading a line, each with its time and kind (' + recLines.length + ' lines)');
  const [dl] = await Promise.all([pc.waitForEvent('download', { timeout: 5000 }).catch(() => null), pc.evaluate(() => document.getElementById('rec').click())]);
  ok(dl && /^geo-vr-.*\.jsonl$/.test(dl.suggestedFilename()), 'Stop and save gives a .jsonl file (' + (dl && dl.suggestedFilename()) + ')');
  await pc.evaluate(() => window.geoPC.sendNote('hello from the computer')); await ph.waitForTimeout(2500);
  const live7 = await ph.evaluate(() => document.getElementById('live').textContent);
  await pc.waitForFunction(() => document.getElementById('tRtt').textContent !== '-', null, { timeout: 6000 }).catch(() => {});
  const rep7 = await ph.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/From the computer: hello from the computer/.test(live7) || /1 notes from the computer/.test(rep7), 'the computer can send to the phone (a note)');
  ok(/Computer link: linked; \d+ readings sent/.test(rep7) && /round trip \d+ ms/.test(rep7), 'the report has the link line (' + (/Computer link: [^\n]*/.exec(rep7) || [''])[0] + ')');
  await pc.waitForFunction(() => !document.getElementById('reportBox').hidden, null, { timeout: 5000 }).catch(() => {});
  ok(await pc.evaluate(() => /Pictures a second/.test(document.getElementById('report').textContent)), 'the phone\'s report arrives on the computer at Stop');
  const pcText = await pc.evaluate(() => document.body.innerText);
  ok(!/46\.\d{3}|122\.\d{3}/.test(pcText), 'the computer\'s page shows no latitude or longitude');
  const rows = recLines.slice(1).map((l) => JSON.parse(l)); await pc.evaluate((rows) => window.geoPC.play(rows), rows); await pc.waitForTimeout(2500);
  ok(/played to the end|of \d+ s/.test(await pc.evaluate(() => document.getElementById('playText').textContent)), 'a recording plays back on the computer\'s page');
  await ph.close(); await pc.waitForTimeout(1500);
  ok(errs.length === 0, 'nothing threw with the computer linked, or when the phone went away' + (errs.length ? ': ' + errs.join('; ') : ''));
  const ph2 = await ctx.newPage(); ph2.on('dialog', (d) => d.accept()); ph2.on('pageerror', (e) => errs.push(e.message));
  await ph2.goto('http://localhost:' + port + '/index.html?relay=local&link=TEST23'); /* (no secret: as with a typed code) */
  await pc.waitForFunction(() => /typed code/.test(document.getElementById('match').textContent), null, { timeout: 20000 }).catch(() => {});
  ok(/typed code/.test(await pc.evaluate(() => document.getElementById('match').textContent)), 'a phone with the code only (typed, no secret) links too');
  await ph2.close();
  await ctx.close();
};
