// (0.5.0) the easier controls, on a plain screen (?mono=1) with no hand: zoom, turn, voice, rest, the stick, tilt
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, pace, errs, path, nws }) => {
  let s;
  const p4 = await b.newPage({ viewport: { width: 844, height: 390 } }); p4.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await p4.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await p4.addInitScript(() => { window.__pad = { id: 'Xbox Wireless Controller (test)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (t, o) => { (window.__rumbles = window.__rumbles || []).push([t, o.strongMagnitude, o.weakMagnitude]); return Promise.resolve('complete'); } } }; navigator.getGamepads = () => [window.__pad]; try { localStorage.setItem('geoSite', 'st-helens'); localStorage.setItem('geoControls', JSON.stringify({ rest: true, restGround: false, tilt: true, voice: false, touch: true })); } catch (e) {} });
  await nws(p4, 'outside'); await p4.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1');
  await p4.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  // waits are for the state, not a fixed time: GitHub's machines draw only about 10 pictures a second
  const until = (f, ms) => p4.waitForFunction(f, null, { timeout: ms || 10000 }).catch(() => {});
  // (0.8.4) the controller is the default: the hand finder never starts, and the button card shows at Start
  const cw = await p4.evaluate(() => ({ pressed: document.querySelector('.dock [data-cw="pad"]').getAttribute('aria-pressed'), hand: window.geoVR.handStats.delegate, ready: window.geoVR.handStats.ready }));
  ok(cw.pressed === 'true' && cw.hand === 'not started' && !cw.ready, 'Control with: the controller is chosen by default, and the hand finder is not started (' + JSON.stringify(cw) + ')');
  await until(() => window.geoVR.last().padCard && window.geoVR.last().padCard.on); s = await p4.evaluate(() => window.geoVR.last());
  ok(s.padCard && s.padCard.on, 'the controller\'s button card shows in the viewer at Start');
  // (0.8.9) the words in front of you are one column: a weather alert, a hint and the Listening sign, with the button
  // card up as well, all show and none covers another; calm weather goes to your feet, not in front of you
  await p4.evaluate(() => window.geoVR.send({ hudDemo: true }));
  await until(() => { const h = window.geoVR.last().hud; return h && h.on.length === 3 && h.overlaps === 0 && window.geoVR.last().padCard.on; });
  s = await p4.evaluate(() => window.geoVR.last());
  ok(s.hud && s.hud.on.length === 3 && s.hud.overlaps === 0 && s.padCard.on, 'the cards in front of you stack without covering each other or the button card (' + JSON.stringify(s.hud) + ')');
  await p4.evaluate(() => window.geoVR.send({ weather: { title: 'No weather alerts', line: '39 °F (4 °C), light rain', short: '39 °F light rain', alert: false } }));
  await until(() => window.geoVR.last().hud.weatherAtFeet); s = await p4.evaluate(() => window.geoVR.last());
  ok(s.hud.weatherAtFeet && !s.hud.on.includes('weather'), 'calm weather waits at your feet and is not put in front of you (' + JSON.stringify(s.hud) + ')');
  await p4.evaluate(() => window.geoVR.send({ hudDemo: 'off' })); await until(() => !window.geoVR.last().listening);
  await p4.evaluate(() => window.geoVR.look(0, -32)); await until(() => window.geoVR.last().mode === 'on the table');
  await p4.evaluate(() => window.geoVR.send({ zoomBy: 2 })); await until(() => Math.abs(window.geoVR.last().tableView.zoom - 2) < 0.01);
  s = await p4.evaluate(() => window.geoVR.last());
  ok(s.mode === 'on the table' && Math.abs(s.tableView.zoom - 2) < 0.01, 'two fingers zoom the table model (' + s.tableView.zoom + 'x)');
  await p4.evaluate(() => window.geoVR.look(0, -32, 25)); await until(() => Math.abs(window.geoVR.last().tableView.yaw) > 10); await p4.evaluate(() => window.geoVR.look(0, -32)); await p4.waitForTimeout(1100);
  s = await p4.evaluate(() => window.geoVR.last());
  ok(Math.abs(s.tableView.yaw) > 10, 'tipping the head turns the table model (' + s.tableView.yaw + ' degrees)');
  const cmd = await p4.evaluate(() => [window.geoVR.voiceCommand('zoom in please'), window.geoVR.voiceCommand('take me to the Grand Canyon'), window.geoVR.voiceCommand('go there'), window.geoVR.voiceCommand('left'), window.geoVR.voiceCommand('ok back')]);
  ok(cmd[0][0] === 'zoomIn' && cmd[1][0] === 'site' && /canyon/.test(cmd[1][1]) && cmd[2][0] === 'go' && cmd[3] === null && cmd[4] === null, 'spoken words are understood (' + JSON.stringify(cmd) + ')');
  // (0.8.1) the wake word: talk without it does nothing; "Geo" alone shows the Listening sign and takes the next command
  const z0 = (await p4.evaluate(() => window.geoVR.last())).tableView.zoom;
  await p4.evaluate(() => window.geoVR.voiceHeard('zoom in')); await p4.waitForTimeout(600); s = await p4.evaluate(() => window.geoVR.last());
  const ignored = s.tableView.zoom === z0;
  const wk = await p4.evaluate(() => [window.geoVR.wakeIn('Geo, zoom in'), window.geoVR.wakeIn('Gio show table'), window.geoVR.wakeIn('I said zoom in'), window.geoVR.wakeIn('geography lesson')]);
  await p4.evaluate(() => window.geoVR.voiceHeard('Geo')); await until(() => window.geoVR.last().listening); const cue = (await p4.evaluate(() => window.geoVR.last())).listening;
  await p4.evaluate(() => window.geoVR.voiceHeard('zoom in')); await p4.waitForFunction((z) => window.geoVR.last().tableView.zoom > z + 0.01, z0, { timeout: 10000 }).catch(() => {}); s = await p4.evaluate(() => window.geoVR.last());
  ok(ignored && cue && s.tableView.zoom > z0 + 0.01 && !s.listening && wk[0].after === 'zoom in' && wk[1].after === 'show table' && wk[2] === null && wk[3] === null, 'voice runs only after the wake word "Geo", with the Listening sign in the viewer (' + JSON.stringify({ ignored, cue, zoom: s.tableView.zoom, wk }) + ')');
  await p4.evaluate(() => window.geoVR.voiceHeard('Geo, go there')); await until(() => window.geoVR.last().mode === 'standing at full size');
  s = await p4.evaluate(() => window.geoVR.last());
  ok(s.mode === 'standing at full size' && s.pickedBy.voice === 1, 'saying "go" stands you where the ring is');
  const at = s.spot; await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 1 } })); await p4.waitForTimeout(700); await p4.evaluate(() => window.geoVR.send({ walk: { x: 0, y: 0 } })); await p4.waitForTimeout(1100);
  s = await p4.evaluate(() => window.geoVR.last());
  ok(Math.hypot(s.spot.x - at.x, s.spot.z - at.z) > 10, 'the stick walks you along (' + Math.round(Math.hypot(s.spot.x - at.x, s.spot.z - at.z)) + ' m)');
  ok(await p4.evaluate(() => !document.getElementById('stick').hidden), 'the stick shows on a plain screen');
  await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(0, -51)); await p4.waitForTimeout(2600); /* (0.5.1: the panels are in rows of three, the first 51 degrees down) */
  s = await p4.evaluate(() => window.geoVR.last());
  ok(s.pickedBy.rest >= 1 && s.pickedBy.rest <= 2, 'resting the ring on a panel picks it, once (' + s.pickedBy.rest + ')');
  // (0.8.12) every pick, by any means, is seen: the ring pulses (Safari cannot rumble a controller)
  ok(s.picks >= 1 && s.pulses >= s.picks, 'every pick shows a pulse of the ring (' + s.pulses + ' pulses for ' + s.picks + ' picks)');
  // a tile download that never answers: rest still picks panels while it waits, and it gives up after 10 s
  await p4.route(/elevation-tiles-prod\/terrarium\/15\//, () => {}); await p4.route(/3DEPElevation\/ImageServer\/exportImage/, (rt) => rt.abort()); /* (no lidar here, so the hanging standard tiles are what it waits for) */ const rest0 = s.pickedBy.rest;
  await p4.evaluate(() => { window.geoVR.send({ forgetTiles: true }); /* (0.10.10: tiles kept from earlier, or fetched ahead while the ring rested, would build it without asking) */ window.geoVR.send({ pinchBuilds: true }); window.geoVR.look(0, -40); }); await p4.waitForTimeout(600); await p4.evaluate(() => window.geoVR.tap()); await p4.waitForTimeout(400);
  await p4.evaluate(() => window.geoVR.look(0, -70)); await p4.waitForTimeout(500); await p4.evaluate(() => window.geoVR.look(10, -58)); await p4.waitForTimeout(2600); /* (0.10.0: the second row holds two panels now, Earth beside the last place: the ring goes to the left one) */
  s = await p4.evaluate(() => window.geoVR.last());
  ok(s.pickedBy.rest > rest0, 'while a download hangs, resting on a panel still picks');
  await p4.evaluate(() => window.geoVR.look(0, -40)); await p4.waitForFunction(() => /No signal/.test(window.geoVR.last().detail.err), null, { timeout: 16000 }).catch(() => {});
  s = await p4.evaluate(() => window.geoVR.last());
  ok(/No signal/.test(s.detail.err), 'a download that never answers gives up with "No signal" (' + s.detail.err + ')');
  await p4.evaluate(() => window.geoVR.send({ pinchBuilds: false }));
  // the game controller: B back to the table, A picks, the left stick walks
  const btn = async (i) => { await p4.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await p4.waitForTimeout(150); await p4.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await p4.waitForTimeout(150); };
  await btn(1); await p4.waitForTimeout(1200); s = await p4.evaluate(() => window.geoVR.last()); const padTable = s.mode === 'on the table';
  await p4.evaluate(() => window.geoVR.look(0, -32)); await p4.waitForTimeout(500); await btn(0); await p4.waitForTimeout(1500); s = await p4.evaluate(() => window.geoVR.last());
  ok(padTable && s.mode === 'standing at full size' && s.pickedBy.pad === 1, 'a game controller: B goes back to the table, A picks');
  const rum = await p4.evaluate(() => window.__rumbles || []);
  ok(rum.some((r) => r[0] === 'dual-rumble' && r[1] > 0.3) && rum.some((r) => r[1] === 0 && r[2] > 0), 'the controller rumbles: firmly when A moves you, lightly for B (' + JSON.stringify(rum) + ')');
  // (its 12 s at Start may be over by now: each press of View turns it the other way)
  const card0 = await p4.evaluate(() => window.geoVR.last().padCard.on); await btn(8); await p4.waitForFunction((c) => window.geoVR.last().padCard.on !== c, card0, { timeout: 10000 }).catch(() => {}); const card1 = await p4.evaluate(() => window.geoVR.last().padCard.on);
  await btn(8); await p4.waitForFunction((c) => window.geoVR.last().padCard.on !== c, card1, { timeout: 10000 }).catch(() => {}); s = await p4.evaluate(() => window.geoVR.last());
  ok(card1 !== card0 && s.padCard.on === card0, 'the View button hides and shows the button card (' + JSON.stringify([card0, card1, s.padCard]) + ')');
  if (s.padCard.on) { await btn(8); await until(() => !window.geoVR.last().padCard.on); }
  const at4 = s.spot; await p4.evaluate(() => { window.__pad.axes = [0, -1, 0, 0]; }); await p4.waitForTimeout(700);
  /* (0.11.6: held until it has walked, up to 8 s: the view moves at most 0.1 s a picture, so on GitHub's machine at under 2 pictures a second 0.7 s of stick walked only 8 m) */
  await p4.waitForFunction((a) => { const l = window.geoVR.last(); return l && Math.hypot(l.spot.x - a.x, l.spot.z - a.z) > 10; }, at4, { timeout: 8000 }).catch(() => {});
  await p4.evaluate(() => { window.__pad.axes = [0, 0, 0, 0]; }); await p4.waitForTimeout(1100);
  s = await p4.evaluate(() => window.geoVR.last());
  pace(Math.hypot(s.spot.x - at4.x, s.spot.z - at4.z) > 10, 'the controller\'s left stick walks you (' + Math.round(Math.hypot(s.spot.x - at4.x, s.spot.z - at4.z)) + ' m)');
  await btn(4); await btn(15); await btn(0); await btn(0); /* (0.9.8, Brian 8 Dec: LB opens the Tools wheel; 0.11.19: its groups first, Fly at the top and Field on the right: right, A opens Field, A uses its first tool, the field note; C6, C7) */
  const rep4 = await p4.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(/LB 1/.test(rep4) && !/RB \d/.test(rep4) && /Tools opened 1 times \(Field note 1\), groups opened: Field 1/.test(rep4) && /Field notes: [01] dropped/.test(rep4), 'LB opens the Tools wheel; Field, then A, drops a field note (' + ((/Tools opened[^;)]*\)?/.exec(rep4) || [''])[0]) + '; ' + (/controller on \([^)]*\)/.exec(rep4) || ['none'])[0] + ')');
  ok(/Control with: the controller \(the hand finder and hand moves off\); button card shown \d+ times, \d+ rumbles/.test(rep4) && !/^Hand moves: /m.test(rep4) && !/^Hand: /m.test(rep4), 'the report says the controller was used, with its card and rumbles (' + (/Control with: [^\n]*/.exec(rep4) || ['none'])[0] + ')');
  // choosing Hands on the start page starts the hand finder; choosing the controller again ends it, and it is kept
  await p4.click('.dock [data-cw="hands"]'); await until(() => window.geoVR.handStats.delegate !== 'not started', 30000); /* (the finder says it has started once its model has loaded: 5 s was too short on GitHub's machines) */ const hd = await p4.evaluate(() => window.geoVR.handStats.delegate);
  await p4.click('.dock [data-cw="pad"]'); const back = await p4.evaluate(() => [window.geoVR.handStats.delegate, localStorage.getItem('geoControlWith'), document.querySelector('#ctlBox [data-cw="pad"]').getAttribute('aria-pressed')]);
  ok(hd !== 'not started' && /^off/.test(back[0]) && back[1] === 'pad' && back[2] === 'true', 'Hands starts the hand finder; Controller ends it, and the choice is kept (' + JSON.stringify([hd, back]) + ')');
  ok(/Weather: outside the US for the middle of the place/.test(rep4), 'outside the US the weather says US only, with no error');
  ok(/Controls: rest \(panels\), tilt on/.test(rep4) && /voice 1/.test(rep4) && /controller on \(Xbox Wireless Controller/.test(rep4), 'the report says which controls were on and what picked');
  ok(/presses: B 1, A 3/.test(rep4) && /controller A 1/.test(rep4), 'the report counts each controller button, and A\'s picks apart from touches (A three times: once a pick, twice in the Tools wheel; ' + (/controller on \([^)]*\)/.exec(rep4) || [''])[0] + ')');
  ok(/; 2 spoken commands/.test(rep4), /* (0.8.1: "Geo" ... "zoom in", then "Geo, go there"; "Geo" alone and talk without it are not commands) */ 'the controller\'s buttons are not counted as spoken commands (' + (/\d+ spoken commands/.exec(rep4) || ['none'])[0] + ')');
};
