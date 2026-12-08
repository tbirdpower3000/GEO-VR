// (field notes, src/notes.js) the Tools ring's note at the ring spot, a spoken "note ...", the last strike and dip
// carried with it, the list on the start page, the GeoJSON export, and a report line with counts only, no position
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path, fs, nws }) => {
  const pn = await b.newPage({ viewport: { width: 844, height: 390 }, acceptDownloads: true }); pn.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pn.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await pn.addInitScript(() => { try { localStorage.setItem('geoControlWith', 'pad'); localStorage.setItem('geoGuide', 'done'); localStorage.removeItem('geoNotes'); } catch (e) {} }); await nws(pn, 'down');
  await pn.goto('http://localhost:' + port + '/index.html?nosw=1&auto=1&webgl=1&mono=1');
  await pn.waitForFunction(() => window.geoVR && window.geoVR.last(), null, { timeout: 30000 });
  await pn.evaluate(() => window.geoVR.look(0, -35)); await pn.waitForTimeout(1200);
  await pn.evaluate(() => { window.geoVR.ar.scan.dips.push({ words: 'Strike 30, dip 20 SE', rough: false, time: new Date().toISOString() }); window.geoVR.send({ cmd: 'note', by: 'pad' }); });
  const said = await pn.evaluate(() => window.geoVR.voiceCommand('note the layers dip west here'));
  await pn.evaluate((c) => window.geoVR.send({ cmd: c[0], arg: c[1], by: 'voice' }), said);
  await pn.waitForFunction(() => JSON.parse(localStorage.getItem('geoNotes') || '[]').length >= 2, null, { timeout: 8000 }).catch(() => {});
  const nn = await pn.evaluate(() => JSON.parse(localStorage.getItem('geoNotes') || '[]'));
  ok(nn.length === 2 && nn.every((n) => typeof n.lat === 'number' && typeof n.lon === 'number' && typeof n.elev === 'number') && nn[0].text === 'the layers dip west here' && nn[1].dip && /Strike 30/.test(nn[1].dip.words),
    'field notes: the Tools ring and a spoken "note ..." each keep a note at the ring spot, with the words and the last strike and dip (' + nn.length + ' notes)');
  const rep = await pn.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; }), fl = (rep.match(/Field notes:.*/) || [''])[0];
  ok(/^Field notes: 2 dropped this run; 2 kept on the phone$/.test(fl) && !/\d+\.\d{4,}/.test(fl), 'the report counts the notes and gives no position (' + fl + ')');
  const cards = await pn.evaluate(() => ({ shown: !document.getElementById('notes').hidden, n: document.querySelectorAll('#noteList .fnote').length, tag: document.querySelector('#noteList .fnTags span') ? document.querySelector('#noteList .fnote:last-child .fnTags span').textContent : '' }));
  ok(cards.shown && cards.n === 2 && /Strike and dip/.test(cards.tag), 'the start page lists the notes, with the strike and dip as a tag');
  const [dl] = await Promise.all([pn.waitForEvent('download', { timeout: 8000 }).catch(() => null), pn.click('#noteExport')]);
  const gj = dl ? JSON.parse(fs.readFileSync(await dl.path(), 'utf8')) : null;
  ok(gj && gj.type === 'FeatureCollection' && gj.features.length === 2 && gj.features[0].geometry.type === 'Point' && gj.features[0].geometry.coordinates.length === 3, 'Export gives a GeoJSON file with a point (and height) for each note');
  await pn.close();
};
