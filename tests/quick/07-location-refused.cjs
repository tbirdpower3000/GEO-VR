// location refused: the page says how to allow it
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok }) => {
  const p3 = await b.newPage({ viewport: { width: 844, height: 390 } });
  await p3.addInitScript(() => { try { localStorage.setItem('geoSite', 'here'); } catch (e) {} navigator.geolocation.watchPosition = (ok, bad) => { setTimeout(() => bad({ code: 1, message: 'User denied Geolocation' }), 30); return 7; }; navigator.geolocation.clearWatch = () => {}; });
  await p3.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1');
  await p3.waitForFunction(() => /Website Settings/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(() => {});
  ok(/Website Settings/.test(await p3.evaluate(() => document.getElementById('msg').textContent)), 'location refused: the page says how to allow it');
  const look = await p3.evaluate(() => ({ cards: document.querySelectorAll('#hero .place, #places .place').length, title: document.getElementById('problemTitle').textContent, acts: document.querySelectorAll('#problemActs button').length }));
  ok(look.cards === 5 && /* (0.10.0: Earth is a card too) */ look.title === 'Location is off' && look.acts >= 1, 'the start page shows a card for each place, and the refusal as a titled box with a way on (' + look.cards + ' cards, "' + look.title + '")');
};
