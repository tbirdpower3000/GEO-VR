// Draws the app's pictures from assets/icon.svg, in a desktop browser: the web page's home-screen icon
// (assets/icon-180.png), and with --app the iPhone app's icon (1024 px) and its splash screen (2732 px), which only
// reach the phone with a new install of the app.
//   node scripts/icons.cjs [--app]
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const mark = fs.readFileSync(path.join(root, 'assets', 'icon.svg'), 'utf8').replace(/<rect[^>]*\/>/, ''); // (the contours alone)
const square = (px) => `<body style="margin:0;background:#18222a"><svg width="${px}" height="${px}" viewBox="0 0 100 100" style="display:block">${mark.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '')}</svg></body>`;
const font = 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'assets', 'fonts', 'space-grotesk-latin-700-normal.woff2')).toString('base64');
const splash = (px) => `<style>@font-face{font-family:G;font-weight:700;src:url(${font})}</style><body style="margin:0;width:${px}px;height:${px}px;background:#0d1316;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px * 0.02}px">
  <svg width="${px * 0.2}" height="${px * 0.2}" viewBox="0 0 100 100">${mark.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '')}</svg>
  <div style="font:700 ${px * 0.045}px G;color:#e8edf0;letter-spacing:${px * 0.001}px">GEO<span style="color:#5cb8e0">·</span>VR</div></body>`;
(async () => {
  const b = await chromium.launch(), shots = [[square(180), 180, 'assets/icon-180.png']];
  if (process.argv.includes('--app')) {
    const set = 'app/ios/App/App/Assets.xcassets/';
    shots.push([square(1024), 1024, set + 'AppIcon.appiconset/AppIcon-512@2x.png']);
    for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) shots.push([splash(2732), 2732, set + 'Splash.imageset/' + f]);
  }
  for (const [html, px, out] of shots) { const p = await b.newPage({ viewport: { width: px, height: px } }); await p.setContent(html); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(root, out), omitBackground: false }); await p.close(); console.log('drew ' + out); }
  await b.close();
})();
