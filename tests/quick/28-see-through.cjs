// (0.11.11) See-through: Tools, See-through puts the back camera's picture in the view (Room: behind the place; Walk: over
// the terrain, faint terrain behind it; Off). The camera is made up here: a picture drawn on the page (green along the
// top, red on the left, blue on the right), handed out in place of the real camera. It shows the picture reaches the view
// the right way up and the right way round, that Walk lets the terrain show through it, that Off brings the sky back and
// closes the camera, and the report's line; not how it looks through a viewer, nor that a phone's camera keeps up.
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ b, port, ok, errs, path }) => {
  const pg = await b.newPage({ viewport: { width: 844, height: 390 } }); pg.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await pg.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  const fakeCam = (() => { try { localStorage.setItem('geoSite', 'st-helens'); localStorage.removeItem('geoPass'); } catch (e) {}
    window.__cam = { asked: 0, open: 0 };
    const fake = async (c) => { if (!c || !c.video) throw new Error('no audio here'); window.__cam.asked++;
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const g = cv.getContext('2d');
      const paint = () => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 320, 360); g.fillStyle = '#0000ff'; g.fillRect(320, 0, 320, 360); g.fillStyle = '#00ff00'; g.fillRect(0, 0, 640, 90); };
      paint(); const iv = setInterval(paint, 40); const s = cv.captureStream(30); window.__cam.open++;
      s.getTracks().forEach((t) => { const st = t.stop.bind(t); t.stop = () => { clearInterval(iv); window.__cam.open--; st(); }; const dev = c.video.deviceId ? c.video.deviceId.exact : 'wide'; window.__cam.dev = dev; t.getSettings = () => ({ deviceId: dev }); }); return s; };
    if (window.__ultra && navigator.mediaDevices) navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', label: 'Front Camera', deviceId: 'front' }, { kind: 'videoinput', label: 'Back Camera', deviceId: 'wide' }, { kind: 'videoinput', label: 'Back Ultra Wide Camera', deviceId: 'uw' }]; /* (as an iPhone with an ultra-wide camera lists them, once the camera is allowed) */
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = fake; else Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: fake } }); });
  await pg.addInitScript(fakeCam);
  await pg.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0');
  await pg.waitForFunction(() => window.geoVR && window.geoVR.last() && window.geoVR.last().pictures > 0, null, { timeout: 30000 });
  const tools = await pg.evaluate(async () => (await import('./src/padmap.js')).TOOLS.map((t) => t.id));
  ok(tools.includes('pass') && tools.includes('jet'), 'See-through is in the Tools ring (' + tools.join(', ') + ')');
  const passIs = async (on) => { await pg.waitForFunction((w) => { const p = window.geoVR.last().pass; return p && p.on === w && (w === 'off' || p.shown > 3); }, on, { timeout: 10000 }).catch(() => {}); return (await pg.evaluate(() => window.geoVR.last().pass)) || {}; };
  // the colour at a spot of the screen (the view is one picture here, ?mono=1)
  const px = async (x, y) => { const buf = await pg.screenshot({ clip: { x, y, width: 1, height: 1 } }); return await pg.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]; }, buf.toString('base64')); };
  const near = (c, want) => c.every((v, i) => Math.abs(v - want[i]) < 40);
  // Room, looking up over the table: the camera's picture straight ahead, the right way up and round
  await pg.evaluate(() => window.geoVR.look(0, 32)); await pg.evaluate(() => window.geoVR.send({ cmd: 'pass', arg: 'room', by: 'pad' }));
  let p = await passIs('room'); await pg.evaluate(() => window.geoVR.send({ hudDemo: 'off' })); await pg.waitForTimeout(700);
  ok(p.on === 'room' && p.shown > 3 && p.w === 960 && p.h === 540, 'Room: the camera opened and its pictures reach the view, 960 x 540 (' + JSON.stringify(p) + ')');
  const top = await px(422, 125), left = await px(340, 250), right = await px(505, 250), out = await px(60, 200);
  ok(near(top, [0, 255, 0]) && near(left, [255, 0, 0]) && near(right, [0, 0, 255]), 'Room: the picture is the right way up and round: green top, red left, blue right (' + JSON.stringify({ top, left, right }) + ')');
  ok(out[0] + out[1] + out[2] < 60, 'Room: outside the camera\'s field of view is dark, not sky (' + out + ')');
  await pg.screenshot({ path: path.join(process.env.SHOTS || require('os').tmpdir(), 'see-through-room.png') }).catch(() => {});
  // Walk, looking down at the table: the camera's picture over it, the terrain faint behind
  await pg.evaluate(() => window.geoVR.look(0, -28)); await pg.evaluate(() => window.geoVR.send({ cmd: 'pass', by: 'pad' }));
  p = await passIs('walk'); await pg.evaluate(() => { window.geoVR.send({ hudDemo: 'off' }); window.geoVR.send({ padCard: 'hide' }); }); await pg.waitForTimeout(900);
  const wAll = []; for (const [x, y] of [[250, 160], [250, 200], [300, 260], [380, 170], [395, 280]]) wAll.push(await px(x, y)); /* (spots in the red half: a card may cover one) */
  const w1 = wAll.find((c) => c[0] > 150 && c[0] < 245 && c[0] > c[1] + 60 && c[0] > c[2] + 60) || wAll[1];
  ok(p.on === 'walk' && w1[0] > 150 && w1[0] < 245 && w1[0] > w1[1] + 60 && w1[0] > w1[2] + 60, 'Walk: the camera over the table, mostly red with the terrain showing through (' + JSON.stringify(wAll) + ')');
  await pg.screenshot({ path: path.join(process.env.SHOTS || require('os').tmpdir(), 'see-through-walk.png') }).catch(() => {});
  // Off: the camera closed, the sky back
  await pg.evaluate(() => window.geoVR.look(0, 32)); await pg.evaluate(() => window.geoVR.send({ cmd: 'pass', by: 'pad' }));
  p = await passIs('off'); await pg.waitForTimeout(600); const sky = await px(422, 125), cam = await pg.evaluate(() => window.__cam);
  ok(p.on === 'off' && !near(sky, [0, 255, 0]) && cam.open === 0, 'Off: the camera is closed and the picture gone (' + JSON.stringify({ sky, cam }) + ')');
  const kept = await pg.evaluate(() => localStorage.getItem('geoPass'));
  const rep = await pg.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  const line = (/See-through \(camera\): [^\n]*/.exec(rep) || [''])[0];
  ok(kept === 'off' && /ended off; \d+ camera pictures sent, \d+ drawn at 960 x 540, 68 degrees across \(main camera\); stepped 3 times/.test(line), 'the step is kept for the next Start, and the report has a See-through line (' + line + ')');
  ok(errs.length === 0, 'nothing threw in see-through' + (errs.length ? ': ' + errs.join('; ') : ''));
  await pg.close();
  // (0.11.11) the start page's See-through tile: the viewer starts at once, with the camera in front (Walk)
  const p2 = await b.newPage({ viewport: { width: 844, height: 390 } }); p2.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await p2.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await p2.addInitScript(fakeCam); await p2.addInitScript(() => { try { localStorage.setItem('geoIntro', '1'); } catch (e) {} if (window.DeviceOrientationEvent) DeviceOrientationEvent.requestPermission = async () => 'granted'; /* (as an iPhone answers Allow) */ });
  await p2.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&webgl=1&mono=1&ahead=0');
  await p2.waitForSelector('#passGo', { timeout: 10000 }); await p2.waitForFunction(() => document.getElementById('site').options.length > 0, null, { timeout: 10000 });
  await p2.click('#passGo');
  await p2.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.pass && l.pass.on === 'walk' && l.pass.shown > 3; }, null, { timeout: 40000 }).catch(() => {});
  const p2s = await p2.evaluate(() => ({ msg: document.getElementById('msg').textContent, pass: window.geoVR && window.geoVR.last() && window.geoVR.last().pass, panel: document.getElementById('panel').hidden }));
  ok(p2s.panel && p2s.pass && p2s.pass.on === 'walk' && p2s.pass.shown > 3, 'the start page\'s See-through tile starts the viewer with the camera in front, Walk (' + JSON.stringify(p2s) + ')');
  await p2.evaluate(() => window.geoVR.stop()); await p2.close();
  // (0.11.12) where the phone has an ultra-wide back camera, See-through uses it: the room fills the eye at true size
  const p3 = await b.newPage({ viewport: { width: 844, height: 390 } }); p3.on('pageerror', (e) => errs.push(e.message));
  if (process.env.THREE_DIR) await p3.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
  await p3.addInitScript(() => { window.__ultra = true; }); await p3.addInitScript(fakeCam);
  await p3.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0&pass=walk');
  await p3.waitForFunction(() => { const l = window.geoVR && window.geoVR.last(); return l && l.pass && l.pass.on === 'walk' && l.pass.shown > 3; }, null, { timeout: 40000 }).catch(() => {});
  const u = await p3.evaluate(() => ({ pass: window.geoVR.last().pass, dev: window.__cam.dev, open: window.__cam.open }));
  const rep3 = await p3.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; });
  ok(u.pass && u.pass.across === 104 && u.dev === 'uw' && /104 degrees across \(ultra-wide camera\)/.test(rep3), 'with an ultra-wide back camera, See-through opens it and draws its picture 104 degrees across (' + JSON.stringify(u) + '; ' + ((/See-through \(camera\): [^\n]*/.exec(rep3) || [''])[0]) + ')');
  await p3.close();
  // (0.11.18, Brian's 0.11.12 run in app 8: "not opened: ARKit has the camera") in the app with ARKit on, See-through takes
  // ARKit's own picture, one at a time (ARTracking.photo; app 9's own sending, ARTracking.camera, is not offered here), and
  // never asks for the web camera. Then an app that gives no picture: a plain card, and See-through goes off.
  for (const give of [true, false, 'push']) {
    const pa = await b.newPage({ viewport: { width: 844, height: 390 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GEO-VR-app/8' }); pa.on('pageerror', (e) => errs.push(e.message));
    if (process.env.THREE_DIR) await pa.context().route(/cdn\.jsdelivr\.net\/npm\/three@0\.178\.0\/(.*)/, (rt) => rt.fulfill({ path: path.join(process.env.THREE_DIR, rt.request().url().split('three@0.178.0/')[1]), contentType: 'text/javascript' }));
    await pa.addInitScript(fakeCam);
    await pa.addInitScript((give) => { const L = {}; let iv = 0; window.__arcam = { photos: 0, asked: [] };
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const g = cv.getContext('2d');
      g.fillStyle = '#ff0000'; g.fillRect(0, 0, 320, 360); g.fillStyle = '#0000ff'; g.fillRect(320, 0, 320, 360); g.fillStyle = '#00ff00'; g.fillRect(0, 0, 640, 90);
      const jpeg = cv.toDataURL('image/jpeg', 0.8).split(',')[1];
      window.Capacitor = { getPlatform: () => 'ios', addListener: (pl, ev, cb) => { L[ev] = cb; return { remove() { delete L[ev]; } }; },
        nativePromise: async (pl, m, o) => { if (pl !== 'ARTracking') return pl === 'Altimeter' ? { available: false } : {}; window.__arcam.asked.push(m);
          if (m === 'available') return { supported: true, lidar: false, depth: false, camera: give === 'push' };
          if (m === 'camera') { clearInterval(window.__camIv); if (o.on) window.__camIv = setInterval(() => { window.__arcam.photos++; if (L.camera) L.camera({ jpeg, w: 640, h: 360, fx: 1000, w0: 1920, h0: 1080 }); }, 1000 / Math.min(o.fps, 30)); return { on: o.on }; }
          if (m === 'start') { clearInterval(iv); const t0 = performance.now(); iv = setInterval(() => { if (L.pose) L.pose({ q: [0, 0, 0, 1], p: [0, 0, 0], t: (performance.now() - t0) / 1000, s: 'normal', w: Date.now() }); }, 16); return { started: true, video: '1280x720' }; }
          if (m === 'stop') { clearInterval(iv); return {}; }
          if (m === 'photo') { if (!give) throw new Error('"ARTracking.photo()" is not implemented on ios'); window.__arcam.photos++; await new Promise((r) => setTimeout(r, 20)); return { jpeg, w: 640, h: 360 }; }
          throw new Error('"ARTracking.' + m + '()" is not implemented on ios'); } }; }, give);
    await pa.goto('http://localhost:' + port + '/index.html?nosw=1&autodetail=0&photos=0&auto=1&webgl=1&mono=1&ahead=0&pass=room');
    await pa.waitForFunction((give) => { const l = window.geoVR && window.geoVR.last(); return l && l.pass && (give ? l.pass.shown > 10 : !!l.pass.why); }, give, { timeout: 40000 }).catch(() => {});
    const n0 = await pa.evaluate(() => window.__arcam.photos); await pa.waitForTimeout(2000); const rate = ((await pa.evaluate(() => window.__arcam.photos)) - n0) / 2;
    const a = await pa.evaluate(() => ({ pass: window.geoVR.last().pass, gum: window.__cam.asked, photos: window.__arcam.photos, asked: [...new Set(window.__arcam.asked)].join(',') }));
    const repA = await pa.evaluate(() => { window.geoVR.stop(); return document.getElementById('txt').value; }), lineA = (/See-through \(camera\): [^\n]*/.exec(repA) || [''])[0];
    if (give === 'push') ok(a.pass && a.pass.on === 'room' && a.pass.shown > 10 && a.pass.across === 88 && a.gum === 0 && !/photo/.test(a.asked) && /ARKit's camera, sent by the app/.test(lineA),
      'in app 9, See-through takes the pictures the app sends, at the width its lens gives (88 degrees here) (' + rate + ' a second; ' + JSON.stringify(a) + '; ' + lineA + ')');
    else if (give) ok(a.pass && a.pass.on === 'room' && a.pass.shown > 10 && a.pass.w === 640 && rate > 5 && rate <= 16 && a.gum === 0 && /ARKit's camera, a picture at a time/.test(lineA),
      'in the app with ARKit on, See-through shows ARKit\'s own camera picture, at most 15 a second, and never opens the web camera (' + rate + ' a second; ' + JSON.stringify(a) + '; ' + lineA + ')');
    else ok(a.pass && a.pass.on === 'off' && /untick Use ARKit/.test(a.pass.why) && a.gum === 0 && /not opened: ARKit's camera picture did not come/.test(lineA),
      'in an app that gives no ARKit picture, See-through goes off with a plain card saying how to get the camera (' + JSON.stringify(a) + '; ' + lineA + ')');
    await pa.close(); }
};
