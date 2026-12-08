// The looks: how the terrain, the sky and the air round it are drawn. All of them share one terrain shader and one sky
// shader whose numbers (uniforms) are changed, so a change of look builds no new graphics-chip program and the view
// does not pause. Borrowed from VR Portal: its still Sky picture (07-sky.js, painted by the same code as in
// VR-Portal-WebGpu's surroundings.js, so the same stars), used as the backdrop of the Dusk look.
//   plain   as GEO-VR was before 0.7.1: a flat background, a straight-line fog from 4 to 40 km, no smoothing of edges
//   clear   a daylight sky, blue haze that thickens with distance as real air does, edges smoothed (4x multisampling)
//   dusk    VR Portal's Sky colours (deep blue above, a glow along the horizon) round the table and over the land,
//           with sharp stars; the land in cool moonlight, the haze in the horizon's blue
//   survey  as clear, with height lines every 100 m (heavier every 500 m), for reading the shape of the ground
// makeLooks(THREE) -> { names, label(n), apply(n), terrainMaterial(tex, shape), setTexture(mat, tex), setMode(m, far), dome, now, samples }

export const LOOKS = ['plain', 'clear', 'dusk', 'survey'];
const LABEL = { plain: 'Plain', clear: 'Clear day', dusk: 'Dusk', survey: 'Survey lines' };
// colours as linear light (three.js turns them into screen colours on the way out)
const SET = {
  plain: { sky: 0, msaa: 0, hazeKind: 0, haze: 0x9cc0e0, dens: 0, tint: [1, 1, 1], lift: 0, contour: 0, top: 0x1b2430, hor: 0x1b2430, gnd: 0x1b2430, stars: 0, standBg: 0x9cc0e0 },
  clear: { grain: 1, sky: 1, msaa: 4, hazeKind: 1, haze: 0xb4cbe0, dens: 1 / 26000, tint: [1.04, 1.02, 0.98], lift: 0.0, contour: 0, sun: 1, grade: 1, top: 0x2f68b8, hor: 0xcfdde9, gnd: 0x2a2f33, stars: 0, room: [0x1d2a3a, 0x5d7895, 0x1a2029] },
  dusk: { grain: 1, sky: 1, msaa: 4, hazeKind: 1, haze: 0x26395f, dens: 1 / 20000, tint: [0.46, 0.52, 0.74], sat: 0.45, lift: 0.0, contour: 0, top: 0x04070f, hor: 0x2a3f6b, gnd: 0x05080f, stars: 1 },
  survey: { grain: 1, sky: 1, msaa: 4, hazeKind: 1, haze: 0xb4cbe0, dens: 1 / 34000, tint: [1, 1, 1], lift: 0.0, contour: 1, sun: 1, top: 0x3f79c4, hor: 0xc4d6e6, gnd: 0x2a2f33, stars: 0, room: [0x1d2a3a, 0x5d7895, 0x1a2029] },
};

// VR Portal's still sky, painted by its own code (VR-Portal-WebGpu src/surroundings.js, skyTexture): dusk above, a glow
// along the horizon, stars, dark ground. Read here by direction, so it needs no flipping.
function skyPicture(THREE) {
  const c = new OffscreenCanvas(1024, 512), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#04070f'); g.addColorStop(0.38, '#0b1730'); g.addColorStop(0.5, '#2a3f6b'); g.addColorStop(0.56, '#0a1322'); /* (VR Portal's is a sharp edge at 0.505; softened, as the land meets it here) */ g.addColorStop(1, '#05080f');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (0) for (let i = 0; i < 520; i++) { const y = Math.acos(rnd()) / Math.PI * 512 * 0.98, b = 0.35 + rnd() * 0.65; x.fillStyle = `rgba(${220 + (rnd() * 35) | 0},${225 + (rnd() * 30) | 0},255,${b})`; x.fillRect(rnd() * 1024, y, rnd() < 0.12 ? 2 : 1, rnd() < 0.12 ? 2 : 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
}

export function makeLooks(THREE) {
  const T = THREE.TSL, { Fn, uniform, texture, vec3, vec2, float, positionLocal, positionWorld, cameraPosition, length, exp, clamp, mix, smoothstep, abs, fract, fwidth, min, max, atan, asin, normalize, floor, dot, pow, mx_noise_float, mx_cell_noise_float, dFdx, dFdy, cross } = T;
  const col = (h) => new THREE.Color(h);
  const U = { hazeOn: uniform(0), hazeKind: uniform(0), haze: uniform(col(0x9cc0e0)), dens: uniform(0), tint: uniform(new THREE.Vector3(1, 1, 1)), lift: uniform(0), sat: uniform(1), grain: uniform(0), contour: uniform(0), base: uniform(0),
    top: uniform(col(0x1b2430)), hor: uniform(col(0x1b2430)), gnd: uniform(col(0x1b2430)), stars: uniform(0),
    sun: uniform(0), sunDir: uniform(new THREE.Vector3(-0.54, 0.64, -0.54).normalize()), grade: uniform(0), rings: uniform(0), ringAt: uniform(new THREE.Vector2()) }; /* (0.9.0: the sun, the light's colour, the distance rings) */

  // the terrain: its picture (height bands, hill shading), graded, with height lines, then the air between it and you
  const terrainColor = (tn) => Fn(() => {
    let c = tn.rgb; c = mix(vec3(c.r.mul(0.2126).add(c.g.mul(0.7152)).add(c.b.mul(0.0722))), c, U.sat).mul(U.tint).add(U.lift); /* (sat: colour kept; night takes most of it away) */
    // ground grain: the elevation pictures hold one colour every 25 to 40 m, so the ground at your feet is a smooth
    // smear; two layers of soft noise (about 30 m and 6 m across) give it a surface. Each layer fades out where it
    // would be finer than about two pixels (on the table, and far off), so it never shimmers.
    const gx = positionLocal.xz, n1 = mx_noise_float(gx.div(30)), n2 = mx_noise_float(gx.div(6));
    const f1 = float(1).sub(smoothstep(0.25, 0.6, length(fwidth(gx.div(30))))), f2 = float(1).sub(smoothstep(0.25, 0.6, length(fwidth(gx.div(6)))));
    c = c.mul(float(1).add(n1.mul(0.16).mul(f1).add(n2.mul(0.10).mul(f2)).mul(U.grain)));
    // height lines: h in metres above the sea; a line where h crosses a whole 100 m, drawn one pixel wide whatever the
    // distance (fwidth), and faded out where the lines would crowd closer than about three pixels (no shimmer)
    const h = positionLocal.y.add(U.base), a = h.div(100), w = fwidth(a), d = abs(fract(a.add(0.5)).sub(0.5)).div(max(w, 1e-5));
    const crowd = float(1).sub(smoothstep(0.18, 0.4, w)), minor = float(1).sub(min(d, 1)).mul(crowd).mul(0.45);
    const b = h.div(500), wb = fwidth(b), db = abs(fract(b.add(0.5)).sub(0.5)).div(max(wb.mul(1.6), 1e-5)), major = float(1).sub(min(db, 1)).mul(float(1).sub(smoothstep(0.25, 0.5, wb))).mul(0.8);
    c = mix(c, c.mul(0.28), max(minor, major).mul(U.contour));
    // (0.9.0) Clear day's light: the pictures' own light and shade is graded a little, sunlit ground a touch warm and the
    // shaded side a touch cool (lit by the blue sky), as it looks outdoors
    const lum = c.r.mul(0.2126).add(c.g.mul(0.7152)).add(c.b.mul(0.0722));
    c = mix(c, c.mul(mix(vec3(0.9, 0.96, 1.1), vec3(1.06, 1.01, 0.93), smoothstep(0.06, 0.35, lum))), U.grade);
    // (0.9.0) distance rings round where you stand, at 1, 2, 5 and 10 km: drawn on the ground itself, so they follow its
    // shape, about two pixels wide at any distance, in chalk
    const rd = length(positionLocal.xz.sub(U.ringAt)), rw = max(fwidth(rd), 0.01);
    let ring = float(0); for (const R of [1000, 2000, 5000, 10000]) ring = max(ring, float(1).sub(smoothstep(rw.mul(0.4), rw.mul(1.3), abs(rd.sub(R)))));
    // (0.9.0) only where the ground faces you: seen edge-on (far flat ground, the top of a ridge) a ring was a thin pale
    // line along the skyline that read as a crack (the RTX 3060 shots, 7 Dec); on slopes turned toward you it stays
    const fn = normalize(cross(dFdx(positionWorld), dFdy(positionWorld))), facing = abs(dot(fn, normalize(cameraPosition.sub(positionWorld))));
    ring = ring.mul(smoothstep(0.08, 0.25, facing));
    c = mix(c, vec3(0.87, 0.83, 0.78), ring.mul(0.7).mul(U.rings)); /* (chalk, which reads on photos and on the relief alike) */
    // the air: plain's straight-line fog (4 to 40 km), or real air's thickening with distance (1 - e^-d/L)
    const toP = positionWorld.sub(cameraPosition), dist = length(toP);
    // (0.9.0) the air is thicker low down: its thickness is taken at the height halfway between you and the ground seen
    // (metres above the place's lowest point), thinning by about half every 2 km up; and toward the sun the haze is
    // brighter and warmer, as sunlit air is
    const mid = positionLocal.y.sub(toP.y.mul(0.5)), thick = exp(mid.div(-2900)).mul(mix(float(1), float(1.5), U.grade));
    const lin = clamp(dist.sub(4000).div(36000), 0, 1), ex = float(1).sub(exp(dist.mul(U.dens).mul(mix(float(1), thick, U.sun)).negate()));
    const glow = pow(max(dot(toP.div(max(dist, 1e-3)), U.sunDir), 0), 5).mul(U.sun);
    const air = mix(U.haze, vec3(1.0, 0.93, 0.8), glow.mul(0.45));
    return mix(c, air, mix(lin, ex, U.hazeKind).mul(U.hazeOn));
  })();
  // (0.10.10, seamless loading) every piece of ground can glide from what was shown to what is new: its picture is
  // cross-faded from an earlier one (u.from, read at u.uvA: scale x, y, then offset x, y, so a detail patch can start
  // from the place's own picture under it) and, with shape on, each point eases from its height before (the 'fromY'
  // attribute) to its new one, as u.grow goes from 0 to 1. At 1 it draws exactly as before. A picture or a height is
  // never swapped in one frame: that was the pop when a detail patch or the USGS lidar map came in.
  const terrainMaterial = (tex, shape) => { const tn = texture(tex), m = new THREE.MeshBasicNodeMaterial({ fog: false });
    const uvA = uniform(new THREE.Vector4(1, 1, 0, 0)), grow = uniform(1), from = texture(tex, T.uv().mul(uvA.xy).add(uvA.zw));
    m.colorNode = terrainColor(mix(from, tn, grow));
    if (shape) m.positionNode = vec3(T.positionGeometry.x, mix(T.attribute('fromY', 'float'), T.positionGeometry.y, grow), T.positionGeometry.z);
    m.userData.tex = tn; m.userData.from = from; m.userData.uvA = uvA; m.userData.grow = grow; return m; };
  const setTexture = (m, tex) => { m.userData.tex.value = tex; };

  // the sky: a ball round the eye, drawn first, behind everything; top, horizon and ground colours, and VR Portal's
  // picture mixed in for the Dusk look
  const pic = skyPicture(THREE), skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  skyMat.colorNode = Fn(() => {
    const dir = normalize(positionLocal), y = dir.y;
    const up = smoothstep(-0.05, 0.6, y), down = smoothstep(0.0, -0.3, y);
    const grad = mix(mix(U.hor, U.top, up), U.gnd, down);
    const uvp = vec2(atan(dir.x, dir.z).div(Math.PI * 2).add(0.5), asin(clamp(y, -1, 1)).div(Math.PI).add(0.5));
    // stars, drawn by the shader so each stays a sharp point one to two pixels across at any picture size (VR Portal's
    // are painted into its 1024-wide picture, and spread to soft blobs this close): one chance in about 250 for each
    // cell of a grid round you, placed at random in its cell, of random brightness, fading out toward the horizon
    const p = dir.mul(170), id = floor(p), h = mx_cell_noise_float(id);
    const at = vec3(mx_cell_noise_float(id.add(17.1)), mx_cell_noise_float(id.add(31.7)), mx_cell_noise_float(id.add(5.3))).mul(0.6).add(0.2);
    const r = max(length(fwidth(p)).mul(0.9), 0.05), dd = length(p.sub(id).sub(at));
    const lit = float(1).sub(smoothstep(r.mul(0.35), r, dd)).mul(smoothstep(0.996, 1.0, h).mul(3).add(smoothstep(0.9955, 0.996, h).mul(0.35))).mul(smoothstep(0.03, 0.2, y));
    // (0.9.0) the sun, where the ground's shading says it is: a bright disc about half a degree across, a soft glow round
    // it, and the sky paler toward it near the horizon
    const sd = max(dot(dir, U.sunDir), 0), sunLit = smoothstep(0.99996, 0.99999, sd).mul(6).add(pow(sd, 400).mul(0.6)).add(pow(sd, 12).mul(0.22));
    const near = pow(sd, 3).mul(float(1).sub(up)).mul(0.25);
    return mix(grad, texture(pic, uvp).rgb, U.stars).add(vec3(0.8, 0.86, 1).mul(lit).mul(U.stars)).add(vec3(1, 0.95, 0.85).mul(sunLit.add(near)).mul(U.sun).mul(smoothstep(-0.02, 0.02, y)));
  })();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat); dome.frustumCulled = false; dome.renderOrder = -10; dome.visible = false;

  const api = { names: LOOKS, label: (n) => LABEL[n] || n, now: 'plain', samples: 0, dome, U, terrainMaterial, setTexture, mode: 'table',
    apply(n) { const s = SET[n] || SET.plain; api.now = SET[n] ? n : 'plain'; api.samples = s.msaa;
      U.hazeKind.value = s.hazeKind; U.haze.value.set(s.haze); U.dens.value = s.dens; U.tint.value.set(...s.tint); U.lift.value = s.lift; U.sat.value = s.sat != null ? s.sat : 1; U.grain.value = s.grain || 0; U.contour.value = s.contour;
      U.top.value.set(s.top); U.hor.value.set(s.hor); U.gnd.value.set(s.gnd); U.stars.value = s.stars; U.grade.value = s.grade || 0; api.setMode(api.mode, api.far); return api.now; },
    // mode: 'table' (the model in a room) or 'stand' (full size); far: the camera's far distance, the sky kept inside it
    setMode(m, far, bg) { api.mode = m; api.far = far || 60; const s = SET[api.now]; U.hazeOn.value = m === 'stand' ? 1 : 0; U.sun.value = m === 'stand' ? s.sun || 0 : 0; U.rings.value = m === 'stand' && api.ringsOn ? 1 : 0;
      dome.visible = !!s.sky; dome.scale.setScalar(api.far * 0.8);
      U.gnd.value.set(m === 'stand' ? s.haze : s.room ? s.room[2] : s.gnd); if (s.room) { U.top.value.set(m === 'stand' ? s.top : s.room[0]); U.hor.value.set(m === 'stand' ? s.hor : s.room[1]); } /* (round the table: a dim room in the sky's colours, not a bright sky) */ /* (at full size, below the horizon past the land's edge: the haze, as if the land went on) */
      if (bg) bg.set(s.sky ? s.hor : m === 'stand' ? s.standBg : s.top); },
    follow(cam) { dome.position.setFromMatrixPosition(cam.matrixWorld); },
    // (0.9.0) the sun turned with the land: the shading in the pictures is lit from the map's north-west, 40 degrees up
    // (src/tile-worker.js), so the sun is put there, turned as the terrain is turned to the compass
    sunTurn(yaw) { const x = -0.54, z = -0.54, c = Math.cos(yaw), s = Math.sin(yaw); U.sunDir.value.set(c * x + s * z, 0.64, -s * x + c * z).normalize(); },
    ringsOn: true, ringsAt(x, z) { U.ringAt.value.set(x, z); },
  };
  return api;
}
