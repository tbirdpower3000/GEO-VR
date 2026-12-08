// (0.8.16) changing place holds the dark until the new place is ready, with a card saying what is coming: the old
// place never shows again and the new one never pops in half made
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  let s;
  {
    const pm = await b.newPage({ viewport: { width: 844, height: 390 } }); pm.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pm.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pm.route(/demo\/sites\/yosemite/, async (rt) => { await new Promise((r) => setTimeout(r, 2200)); rt.continue(); }); /* (a slow network: the new place takes 2.2 s) */
    await pm.addInitScript(() => { try { localStorage.setItem('geoSite', 'st-helens'); } catch (e) {} });
    await pm.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
    await pm.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
    await pm.evaluate(() => { window.__held = 0; window.__heldPoll = setInterval(() => { const m = window.geoVR.last(); if (m && m.moving && m.moving.held && /Helens/.test(m.site)) window.__held++; }, 50); window.geoVR.send({ cmd: 'site', arg: 'yosemite' }); });
    await pm.waitForFunction(() => window.geoVR.last().siteKey === 'yosemite' && !window.geoVR.last().moving.held, null, { timeout: 30000 }).catch(() => {});
    s = await pm.evaluate(() => { clearInterval(window.__heldPoll); return Object.assign(window.geoVR.last(), { heldSeen: window.__held }); });
    ok(s.siteKey === 'yosemite' && s.moving.holds === 1 && s.moving.holdMs >= 1800 && s.heldSeen > 0 && s.mode === 'on the table', 'changing place stays dark until the new place is built, then fades in (' + JSON.stringify(s.moving) + ', ' + s.site + ', ' + s.mode + ')');
    await pm.close();
  }
  ok(errs.length === 0, 'nothing threw with the easier controls' + (errs.length ? ': ' + errs.join('; ') : ''));
};
