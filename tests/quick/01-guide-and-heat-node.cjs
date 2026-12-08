// (0.9.6) in Node: a second guide in one visit counts only its own steps (Brian's 0.9.2 report: "8 of 5 steps done"), and
// the ground's thinning on a hot phone (minL) draws every 2nd point even where every point would be drawn
// (A part of the quick check: tests/quick.test.cjs runs every file here, in order of their numbers.)
module.exports = async ({ ok, path, root }) => {
  const { makeGuide, GUIDE_STEPS } = await import(require('url').pathToFileURL(path.join(root, 'src', 'guide.js')).href);
  const g = makeGuide(); let t = 0; const s = { turned: 0, mode: 'table', walked: 0, tableMoved: 0 };
  for (let run = 0; run < 2; run++) { g.begin(t, s); for (let k = 0; k < 20 && g.active; k++) { t += 21000; g.tick(t, s); } }
  ok(g.out.done + g.out.timedOut <= GUIDE_STEPS.length, 'the guide shown twice in one visit counts only the second showing\'s steps (' + g.line() + ')');
  const { makeGridLod } = await import(require('url').pathToFileURL(path.join(root, 'src', 'lod.js')).href);
  const M = 65, geo = { index: { array: new Uint32Array((M - 1) * (M - 1) * 6) }, attributes: { position: { array: new Float32Array(M * M * 3) } }, setDrawRange() {} }, base = new Float32Array(M * M);
  const lod = makeGridLod(M, 32), o = { ex: 0, ez: 0, x0: 0, z0: 0, cell: 1, maxL: 1, full: true };
  lod.update(o); const all = lod.apply(geo, base); lod.update({ ...o, minL: 1 }); const hot = lod.apply(geo, base); lod.update({ ...o, minL: 1, keep: (i, j) => i === 0 && j === 0 }); const kept = lod.apply(geo, base);
  ok(all === (M - 1) * (M - 1) * 2 && hot === all / 4 && kept === all / 4 + (all / 4) * 3 / 4, 'on a hot phone the table\'s ground is drawn with every 2nd point, a quarter of the triangles, but a chunk kept whole stays whole (' + all + ', ' + hot + ', ' + kept + ')');
};
