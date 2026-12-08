// The random wearer (scripts/random-wearer.cjs), in Node, no browser: its runs are made from the controller map, the same
// seed makes the same run, a run reads as a tour with no mistake, it never presses RB or Menu, and every burst ends with
// the check that B gets back to the table. (The run itself is nightly, report only: .github/workflows/random-wearer.yml.)
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ ok, path, root, testsDir }) => {
  const { makeRun } = require(path.join(root, 'scripts', 'random-wearer.cjs')), T = require(path.join(testsDir, 'sim', 'tour.cjs'));
  const m = await import(require('url').pathToFileURL(path.join(root, 'src', 'padmap.js')).href);
  const map = { buttons: m.PAD_MAP.flatMap((p) => p.buttons || []), tools: m.TOOL_GROUPS.flatMap((g) => m.groupTools(g.id).map((t) => t.id)) };
  const a = makeRun(map, 7, 5, 15), b = makeRun(map, 7, 5, 15), c = makeRun(map, 8, 5, 15);
  ok(a === b && a !== c, 'random wearer: the same seed makes the same run, another seed another');
  let steps = [], why = ''; try { steps = T.parse(a); } catch (e) { why = e.message; }
  ok(!why && steps.length > 75, 'random wearer: a run reads as a tour (' + (why || steps.length + ' moves') + ')');
  const all = [1, 2, 3, 4, 5].map((s) => makeRun(map, s, 10, 15)).join('\n');
  ok(!/^(press|hold) (RB|Menu|Start)\b/m.test(all) && /^tool /m.test(all) && /^press A$/m.test(all), 'random wearer: it presses and opens tools from the controller map, never RB or Menu');
  ok((a.match(/^expect mode has table within 20$/gm) || []).length === 5, 'random wearer: every burst ends with the check that B gets back to the table');
};
