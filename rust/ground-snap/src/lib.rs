//! GEO-VR's ground snap (LiDAR step 3), compiled to WebAssembly and run in the view's thread. Plain exported functions
//! (no glue library): numbers in, numbers out through buffers the page fills.
//!
//! The iPhone's LiDAR sees the ground round you, out to about 5 m. The elevation map says where the ground should be.
//! This slides and turns the LiDAR's points (a little, around where the GPS and ARKit put you) until they sit best on
//! the map's ground, as the terrain demo's snap() does (demo/index.html):
//! - each point's height off the map is measured, and the middle value (the median) is the height correction, so a
//!   rock, a bush or a hole under part of the view does not move it
//! - the score adds each point's miss (capped, so a new mound or pit cannot pull it) and how far the answer strays from
//!   where the GPS and the compass put you; coarse steps first, then fine
//! - standing far higher or lower than the map (a bridge, a roof): that is a change underfoot, so nothing is changed
//! With LiDAR's short reach the height is what it mostly fixes; sideways it can only help on steep ground.
//!
//!   pts_ptr(n)     room for n points (x, y, z as f32): each point's offset from the eye, in the map's frame (y up)
//!   grid_ptr(g)    room for a g by g grid of map heights (f32, row by row in z, NaN where the map has none)
//!   snap(n, g, cell, gx0, gz0, ex, ey, ez, sig) -> 0: nothing to go on (too few points, or a change underfoot);
//!                  1: the height only; 2: the height, and sideways too (the fit clearly beats where you are)
//!                  the grid's first cell is at (gx0, gz0), cells `cell` metres apart; the eye is at (ex, ey, ez);
//!                  sig is how far off the GPS may be (metres). Writes out_ptr()[0..6]:
//!                  dx, dz (metres), dyaw (degrees), dy (metres: how far to move the eye to sit on the map),
//!                  the score where you are, the best score

static mut PTS: Vec<f32> = Vec::new();
static mut GRID: Vec<f32> = Vec::new();
static mut OUT: [f64; 6] = [0.0; 6];

#[no_mangle]
pub extern "C" fn pts_ptr(n: u32) -> *mut f32 { unsafe { let v = &mut *core::ptr::addr_of_mut!(PTS); v.resize(n as usize * 3, 0.0); v.as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn grid_ptr(g: u32) -> *mut f32 { unsafe { let v = &mut *core::ptr::addr_of_mut!(GRID); v.resize((g * g) as usize, f32::NAN); v.as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn out_ptr() -> *const f64 { core::ptr::addr_of!(OUT) as *const f64 }

#[no_mangle]
pub extern "C" fn snap(n: u32, g: u32, cell: f64, gx0: f64, gz0: f64, ex: f64, ey: f64, ez: f64, sig: f64) -> i32 {
    unsafe {
        let pts = &*core::ptr::addr_of!(PTS); let grid = &*core::ptr::addr_of!(GRID);
        let n = (n as usize).min(pts.len() / 3);
        let m = Map { h: grid, g: g as usize, cell, x0: gx0, z0: gz0 };
        let r = fit(&pts[..n * 3], &m, [ex, ey, ez], sig);
        *core::ptr::addr_of_mut!(OUT) = [r.dx, r.dz, r.dyaw, r.dy, r.c0, r.best];
        if !r.used { 0 } else if r.ok { 2 } else { 1 }
    }
}

/// the map's heights round you, bilinear between the cells
pub struct Map<'a> { pub h: &'a [f32], pub g: usize, pub cell: f64, pub x0: f64, pub z0: f64 }
impl Map<'_> {
    pub fn at(&self, x: f64, z: f64) -> f64 {
        let fx = (x - self.x0) / self.cell; let fz = (z - self.z0) / self.cell;
        if !(fx >= 0.0 && fz >= 0.0) { return f64::NAN; }
        let (i, j) = (fx as usize, fz as usize); if i + 1 >= self.g || j + 1 >= self.g { return f64::NAN; }
        let (u, v) = (fx - i as f64, fz - j as f64); let k = j * self.g + i;
        let (a, b, c, d) = (self.h[k] as f64, self.h[k + 1] as f64, self.h[k + self.g] as f64, self.h[k + self.g + 1] as f64);
        a * (1.0 - u) * (1.0 - v) + b * u * (1.0 - v) + c * (1.0 - u) * v + d * u * v
    }
}

pub struct Fit { pub dx: f64, pub dz: f64, pub dyaw: f64, pub dy: f64, pub c0: f64, pub best: f64, pub ok: bool, pub used: bool }

/// the fit itself (also used by the Rust tests): pts are offsets from the eye e, in the map's frame
pub fn fit(pts: &[f32], m: &Map, e: [f64; 3], sig: f64) -> Fit {
    let n = pts.len() / 3; let k = n.min(400); let none = Fit { dx: 0.0, dz: 0.0, dyaw: 0.0, dy: 0.0, c0: 0.0, best: 0.0, ok: false, used: false };
    if k < 30 { return none; }
    // up to 400 points, spread evenly through the scan
    let mut sub = Vec::with_capacity(k * 3);
    for q in 0..k { let i = q * n / k; sub.extend_from_slice(&[pts[i * 3] as f64, pts[i * 3 + 1] as f64, pts[i * 3 + 2] as f64]); }
    let sg = sig.max(1.0); let sv = 1.5 * sg; let sy = 10.0;
    let mut r = vec![0.0f64; k]; let mut rs = vec![0.0f64; k];
    let mut cost = |dx: f64, dz: f64, dyaw: f64| -> (f64, f64, f64) {
        let (s, c) = (dyaw.to_radians()).sin_cos(); let mut cnt = 0;
        for q in 0..k { let (ox, oy, oz) = (sub[q * 3], sub[q * 3 + 1], sub[q * 3 + 2]);
            let h = m.at(e[0] + dx + ox * c - oz * s, e[2] + dz + ox * s + oz * c);
            r[q] = e[1] + oy - h; if !r[q].is_nan() { rs[cnt] = r[q]; cnt += 1; } }
        if cnt * 2 < k { return (1e9, 0.0, 1e9); }
        let mid = cnt / 2; rs[..cnt].select_nth_unstable_by(mid, |a, b| a.partial_cmp(b).unwrap()); let med = rs[mid];
        let mut err = 0.0; for q in 0..k { if !r[q].is_nan() { let d = r[q] - med; err += (d * d).min(0.09) * 100.0; } } /* (a 30 cm miss counts as 9, the most) */
        (err + (dx * dx + dz * dz) / (sg * sg) + dyaw * dyaw / (sy * sy) + med * med / (sv * sv), -med, err / cnt as f64)
    };
    let (c0, dy0, _) = cost(0.0, 0.0, 0.0);
    if c0 >= 1e9 { return none; }
    if dy0.abs() > 3.0 * sv { return Fit { dy: dy0, c0, best: c0, ..none }; }
    let (mut best, mut bc, mut be) = ([0.0, 0.0, 0.0, dy0], c0, 1e9);
    let r0 = (sg * 1.5).clamp(2.0, 8.0);
    for (ya, ys, xa, xs) in [(8.0, 2.0, r0, r0 / 5.0), (2.0, 1.0, r0 / 5.0, r0 / 20.0)] {
        let b0 = best; let mut a = -ya;
        while a <= ya + 1e-9 { let mut i = -xa;
            while i <= xa + 1e-9 { let mut j = -xa;
                while j <= xa + 1e-9 { let (c, dy, e) = cost(b0[0] + i, b0[1] + j, b0[2] + a); if c < bc { bc = c; be = e; best = [b0[0] + i, b0[1] + j, b0[2] + a, dy]; } j += xs; }
                i += xs; }
            a += ys; }
    }
    // sideways only on clear evidence: the best place fits well (its points within about 10 cm of the map, as a root
    // mean square) and far better than where you are (half the score or less). On a plain slope a slide and a lift look
    // the same, and where the LiDAR's ground is not the map's shape anywhere (a coarse map, a new cut), the height alone.
    let ok = bc < c0 - 4.0 && bc < 0.5 * c0 && be < 1.0;
    if ok { Fit { dx: best[0], dz: best[1], dyaw: best[2], dy: best[3], c0, best: bc, ok, used: true } } else { Fit { dy: dy0, c0, best: c0, used: true, ..none } }
}

#[cfg(test)]
mod tests {
    use super::*;
    // a slope with a ridge, 0.5 m cells; the eye told 1.2 m too high and 1.5 m off to the east
    fn ground(x: f64, z: f64) -> f64 { 0.3 * x + 2.0 * (-(z * z) / 8.0).exp() + 1.5 * (-((x - 1.0) * (x - 1.0)) / 3.0).exp() }
    #[test]
    fn finds_the_height_and_some_of_the_side() {
        let g = 81; let cell = 0.5; let (x0, z0) = (-20.0, -20.0);
        let h: Vec<f32> = (0..g * g).map(|k| ground(x0 + (k % g) as f64 * cell, z0 + (k / g) as f64 * cell) as f32).collect();
        let m = Map { h: &h, g, cell, x0, z0 };
        let truth = [0.0, ground(0.0, 0.0) + 1.6, 0.0]; let told = [1.5, truth[1] + 1.2, 0.0];
        let mut pts = vec![]; for i in 0..30 { for j in 0..30 { let (x, z) = (-4.0 + i as f64 * 0.27, -4.0 + j as f64 * 0.27); pts.extend_from_slice(&[(x - truth[0]) as f32, (ground(x, z) - truth[1]) as f32, (z - truth[2]) as f32]); } }
        let f = fit(&pts, &m, told, 3.0);
        assert!(f.ok, "should beat where it was told");
        assert!((f.dy + 1.2).abs() < 0.1, "height {}", f.dy);
        assert!((told[0] + f.dx - truth[0]).abs() < 0.6, "east {}", f.dx);
    }
    #[test]
    fn a_plain_slope_gives_the_height_only() {
        let g = 81; let cell = 0.5; let h: Vec<f32> = (0..g * g).map(|k| (0.3 * (-20.0 + (k % g) as f64 * cell)) as f32).collect();
        let m = Map { h: &h, g, cell, x0: -20.0, z0: -20.0 };
        let mut pts = vec![]; for i in 0..400 { let (x, z) = ((i % 20) as f64 * 0.3 - 3.0, (i / 20) as f64 * 0.3 - 3.0); pts.extend_from_slice(&[x as f32, (0.3 * x - 1.6) as f32, z as f32]); }
        let f = fit(&pts, &m, [0.0, 2.6, 0.0], 3.0); /* (the eye told 1 m too high) */
        assert!(f.used && !f.ok && (f.dy + 1.0).abs() < 0.05 && f.dx == 0.0, "{} {} {}", f.ok, f.dy, f.dx);
    }
    #[test]
    fn holds_on_a_roof() {
        let g = 41; let h = vec![0.0f32; g * g]; let m = Map { h: &h, g, cell: 1.0, x0: -20.0, z0: -20.0 };
        let mut pts = vec![]; for i in 0..400 { pts.extend_from_slice(&[(i % 20) as f32 * 0.2 - 2.0, -1.6, (i / 20) as f32 * 0.2 - 2.0]); }
        let f = fit(&pts, &m, [0.0, 30.0, 0.0], 2.0); assert!(!f.used && f.dx == 0.0 && f.dz == 0.0);
    }
}
