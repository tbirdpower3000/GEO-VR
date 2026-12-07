// Turns a GEO-VR run report (Copy report, pasted into a file) into a draft REPORTS.md row.
//   node scripts/report-row.cjs report.txt        (or: node scripts/report-row.cjs < report.txt)
// From 0.8.11 the report ends with a "For the log:" line that this reads; older reports are read from their lines.
// The Notes column starts from the report's "In short" summary: a person still writes what the run showed.
// Nothing that looks like a latitude and longitude is let through, and no device model or names are added.
const fs = require('fs');
const text = (process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : fs.readFileSync(0, 'utf8')).replace(/\r/g, '');
const noPos = (t) => String(t).replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '(position left out)').replace(/\|/g, '/');
const line = (label) => ((new RegExp('^' + label + ': (.*)$', 'm').exec(text) || [])[1] || '');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const head = /^GEO-VR ([\d.]+)([^,]*), (\d{4})-(\d\d)-(\d\d) [\d:]+, (\d+) s/m.exec(text);
if (!head) { console.error('This does not look like a GEO-VR report (its first line starts "GEO-VR" and a version).'); process.exit(1); }
let j = null; try { j = JSON.parse(line('For the log')); } catch (e) {}
const pics = /^Pictures a second: ([\d.]+); late[^:]*: (\d+)%; worst gap after the first 2 s: (\d+) ms/m.exec(text) || [];
const picks = /^Picks: (\d+), of which (\d+) moved you/m.exec(text) || [];
const hand = /^Hand: [^;]*; found in (\d+)% of \d+ looks[^\n]*?(\d+) pinches/m.exec(text);
const r = j || { v: head[1], s: +head[6], gpu: line('Drawn with').split(' ')[0], fps: +pics[1], late: +pics[2], gap: +pics[3], picks: +picks[1], moved: +picks[2],
  place: line('Place').split(';')[0], ended: (/ended (.*)$/.exec(line('Place')) || [])[1] || '', lens: /^fitted/.test(line('Lens')), look: line('Look').split(',')[0],
  with: /hands/.test(line('Control with')) ? 'hands' : 'controller', hand: hand ? { found: +hand[1], pinches: +hand[2] } : null, detail: +((/^(\d+) patches/.exec(line('Detail on demand')) || [])[1] || 0),
  ran: /app/.test(head[2]) ? 'app' : /Home Screen/.test(line('Screen')) ? 'home screen' : 'safari' };
const ran = { app: 'iPhone app', 'home screen': 'Safari, from the Home Screen', safari: 'Safari, the site' }[r.ran] || r.ran;
const doing = [r.place, r.ended, r.detail ? r.detail + ' detail patches built' : '', r.s + ' s', r.gpu, r.lens ? 'lens fitted' : 'lens off', r.look && r.look !== 'clear' ? r.look + ' look' : '', r.with === 'controller' ? 'Xbox controller' : 'hands'].filter(Boolean).join(', ');
const notes = line('In short').replace(/^(smooth|mostly smooth|not smooth) \([^)]*\)\.\s*/, '');
const cells = [+head[5] + ' ' + MONTHS[+head[4] - 1] + ' ' + head[3], r.v, ran, doing, Number(r.fps).toFixed(1), r.late + '%', r.gap + ' ms', r.picks + ' (' + r.moved + ')',
  r.hand ? 'in ' + r.hand.found + '% of looks, ' + r.hand.pinches + (r.hand.pinches === 1 ? ' pinch' : ' pinches') : 'off (controller)', notes];
console.log('| ' + cells.map(noPos).join(' | ') + ' |');
