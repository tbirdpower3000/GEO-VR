// (0.9.0) Far ground drawn with fewer triangles. A terrain grid (M x M points) is cut into square chunks of C cells. Each
// chunk is drawn with every point, every 2nd or every 4th, by how far it is from your eyes: a chunk is drawn coarser only
// once its triangles would still be under about 1.4 degrees across (STEP_AT below), so ridgelines keep their shape. Where
// a finer chunk meets a coarser one, the finer one's edge points are laid on the coarser edge's straight line, so there
// is never a crack to see the sky through. On the table, and with ?lod=0, every chunk keeps every point (0.9.6: on the
// table on a hot phone, minL 1: every 2nd point, but never in a chunk kept whole).
// The heights used to pick and to stand on (hAt in src/draw-worker.js) are never touched: only what is drawn.
//   const lod = makeGridLod(M, C);
//   lod.update({ ex, ez, ey, x0, z0, cell, maxL, full, keep(ci, cj), hide(ci, cj) }) -> true when the chunks' steps changed
//   lod.apply(geometry, baseY, skip) -> triangles drawn (writes the index and the heights, sets the draw range); skip(i, j):
//     a cell (by the grid point at its middle, in cells) left out
export const STEP_AT = 80; /* (a chunk goes to every 2nd point past 80 cells from the eye, every 4th past 160) */

export function makeGridLod(M, C) {
  const n = (M - 1) / C; if (n !== Math.floor(n)) throw new Error('The grid does not split into chunks of ' + C);
  const level = new Int8Array(n * n), want = new Int8Array(n * n); /* (-1: not drawn; 0, 1, 2: every 1st, 2nd, 4th point) */
  const api = { n, C, level, tris: 0,
    update(o) {
      let changed = false;
      for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) { const k = cj * n + ci;
        let L = 0;
        if (o.hide && o.hide(ci, cj)) L = -1;
        else if (!(o.keep && o.keep(ci, cj))) if (o.full) L = Math.min(o.minL || 0, o.maxL); else {
          // the distance across the ground from the eye to the nearest edge of the chunk, in cells
          const cx = o.x0 + (ci + 0.5) * C * o.cell, cz = o.z0 + (cj + 0.5) * C * o.cell, half = (C * o.cell) / 2;
          // (0.11.14) and the eye's height over the ground (o.ey, metres; flying), so from the air the ground below is drawn
          // as coarse as it looks: a chunk 2 km below is as far as one 2 km away
          const d = Math.hypot(Math.max(0, Math.abs(o.ex - cx) - half), Math.max(0, Math.abs(o.ez - cz) - half), o.ey || 0) / o.cell;
          // a little either way of each step is left alone, so walking along a boundary does not flick it back and forth
          const was = level[k], up = (l) => STEP_AT * 2 ** (l - 1); L = 0;
          while (L < o.maxL && d > up(L + 1) * (was > L ? 0.9 : 1.1)) L++;
          L = Math.max(L, Math.min(o.minL || 0, o.maxL));
        }
        want[k] = L; if (L !== level[k]) changed = true; }
      if (changed || api.tris === 0) level.set(want);
      return changed || api.tris === 0;
    },
    apply(geometry, baseY, skip) {
      const idx = geometry.index.array, pos = geometry.attributes.position.array; let c = 0;
      for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) { const L = level[cj * n + ci]; if (L < 0) continue; const s = 1 << L;
        for (let j = cj * C; j < (cj + 1) * C; j += s) for (let i = ci * C; i < (ci + 1) * C; i += s) { const a = j * M + i, b = a + s, c2 = a + s * M, d = c2 + s;
          if (skip && skip(i + s / 2, j + s / 2)) continue; /* (0.9.9: a cell left out, the hole under the ring, src/under.js) */
          idx[c] = a; idx[c + 1] = c2; idx[c + 2] = b; idx[c + 3] = b; idx[c + 4] = c2; idx[c + 5] = d; c += 6; } }
      for (let q = 0; q < M * M; q++) pos[q * 3 + 1] = baseY[q];
      // the edges between chunks of different steps: the finer side's in-between points laid on the coarser side's line
      const lay = (first, along, s) => { for (let t = 1; t < C; t++) { if (t % s === 0) continue; const a = Math.floor(t / s) * s, f = (t - a) / s;
        pos[(first + t * along) * 3 + 1] = baseY[first + a * along] * (1 - f) + baseY[first + (a + s) * along] * f; } };
      for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) { const L = level[cj * n + ci]; if (L < 0) continue;
        if (ci + 1 < n) { const R = level[cj * n + ci + 1]; if (R >= 0 && R !== L) lay(cj * C * M + (ci + 1) * C, M, 1 << Math.max(L, R)); } /* (the shared column) */
        if (cj + 1 < n) { const B = level[(cj + 1) * n + ci]; if (B >= 0 && B !== L) lay((cj + 1) * C * M + ci * C, 1, 1 << Math.max(L, B)); } } /* (the shared row) */
      geometry.index.needsUpdate = true; geometry.attributes.position.needsUpdate = true; geometry.setDrawRange(0, c);
      api.tris = c / 3; return api.tris;
    },
  };
  level.fill(0); return api;
}
