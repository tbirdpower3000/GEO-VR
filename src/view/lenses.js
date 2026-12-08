// fitting each eye's picture to the viewer's lenses (VR Portal's own, VR-Portal-WebGpu src/draw-worker.js)
// For the Google Cardboard of 2015, with the figures from Google's viewer profile: lenses 63.9 mm apart, 39.3 mm from
// the screen, their centres 35 mm above the edge the phone rests on, and a pincushion stretch of 1 + k1 r^2 + k2 r^4.
// Each eye is drawn flat into a picture of its own, then put on the screen through the opposite of the lens's stretch.
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.178.0/build/three.webgpu.min.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const VIEWER = { lensSep: 63.9, toScreen: 39.3, baseline: 35, k1: 0.33582564, k2: 0.55348791, maxDeg: 45 };
const PT_PER_MM = 460 / 3 / 25.4, BEZEL_MM = 2.8, EYE_CAP = 2200;
const lens = { on: true, size: 100, key: '', eyes: [], fov: null, ew: 0, eh: 0 };
const lensStretch = (r) => r * (1 + VIEWER.k1 * r * r + VIEWER.k2 * r * r * r * r);
let lensScene = null, lensCam = null;
function lensBuild() {
  const { Fn, uniform, uv, vec2, vec3, vec4, float, texture, smoothstep, length, dot, select, positionGeometry } = THREE.TSL;
  lensScene = new THREE.Scene(); lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  lens.eyes = [-1, 1].map((side) => {
    const rt = new THREE.RenderTarget(64, 64, { depthBuffer: true }); rt.depthTexture = new THREE.DepthTexture(64, 64, THREE.FloatType); /* (32-bit depth: a 16-bit one cannot tell 2 m from 20 km apart at full size) */ rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
    const U = { size: uniform(new THREE.Vector2(1, 1)), c: uniform(new THREE.Vector2(0.5, 0.5)), f: uniform(new THREE.Vector4(1, 1, 1, 1)), k: uniform(new THREE.Vector2(VIEWER.k1, VIEWER.k2)), rmax: uniform(1) };
    const map = texture(rt.texture), m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.vertexNode = vec4(positionGeometry.xy, 0, 1);
    m.colorNode = Fn(() => {
      const su = vec2(uv().x.mul(0.5).add(side < 0 ? 0 : 0.5), uv().y);
      const p = su.sub(U.c).mul(U.size), r2 = dot(p, p);
      const v = p.mul(float(1).add(r2.mul(U.k.x)).add(r2.mul(r2).mul(U.k.y)));
      const t = vec2(v.x.add(U.f.x).div(U.f.x.add(U.f.y)), v.y.add(U.f.z).div(U.f.z.add(U.f.w)));
      const shade = float(1).sub(smoothstep(U.rmax.mul(0.87), U.rmax, length(v)));
      const inside = t.x.greaterThanEqual(0).and(t.x.lessThanEqual(1)).and(t.y.greaterThanEqual(0)).and(t.y.lessThanEqual(1));
      return vec4(select(inside, map.sample(vec2(t.x, float(1).sub(t.y))).rgb.mul(shade), vec3(0)), 1);
    })();
    const g = new THREE.PlaneGeometry(1, 2); g.translate(side * 0.5, 0, 0);
    const q = new THREE.Mesh(g, m); q.frustumCulled = false; lensScene.add(q);
    const ec = new THREE.PerspectiveCamera(); ec.matrixAutoUpdate = false;
    return { side, rt, U, cam: ec };
  });
}
function lensFit(w, h) {
  const pr = V.renderer.getPixelRatio(), key = [w, h, pr, lens.size, V.cam.near, V.cam.far, eyesNow()].join(); if (key === lens.key) return; lens.key = key;
  const mm = PT_PER_MM * (lens.size / 100), wmm = w / mm, hmm = h / mm, d = VIEWER.toScreen, cap = Math.tan(VIEWER.maxDeg * V.D);
  const see = (dist) => Math.min(cap, lensStretch(Math.max(0, dist) / d));
  const below = Math.min(hmm * 0.7, Math.max(hmm * 0.3, VIEWER.baseline - BEZEL_MM));
  const outer = see((wmm - VIEWER.lensSep) / 2), inner = see(VIEWER.lensSep / 2), down = see(below), up = see(hmm - below);
  lens.fov = { outer: Math.atan(outer) / V.D, inner: Math.atan(inner) / V.D, up: Math.atan(up) / V.D, down: Math.atan(down) / V.D };
  const perTan = d * mm * pr, k = Math.min(1, EYE_CAP / ((outer + inner) * perTan), EYE_CAP / ((up + down) * perTan)) * eyesNow(); /* (0.8.7: eyes.scale, below; 0.9.6: and the heat's cap) */
  const ew = Math.max(64, Math.round((outer + inner) * perTan * k)), eh = Math.max(64, Math.round((up + down) * perTan * k)); lens.ew = ew; lens.eh = eh;
  const n = V.cam.near, f = V.cam.far;
  lens.eyes.forEach((e) => { const lft = e.side < 0 ? outer : inner, rgt = e.side < 0 ? inner : outer;
    e.U.size.value.set(wmm / d, hmm / d); e.U.rmax.value = cap;
    e.U.c.value.set(0.5 + (e.side * VIEWER.lensSep) / 2 / wmm, below / hmm); e.U.f.value.set(lft, rgt, down, up);
    e.cam.coordinateSystem = V.renderer.coordinateSystem;
    e.cam.projectionMatrix.makePerspective(-lft * n, rgt * n, up * n, -down * n, n, f, V.renderer.coordinateSystem);
    e.cam.projectionMatrixInverse.copy(e.cam.projectionMatrix).invert();
    e.rt.setSize(ew, eh); });
}
const eyeM = new THREE.Matrix4();
// (0.8.7) smooth before sharp: when pictures keep coming late (more than 5% of them, two seconds running, with nothing
// just built or moved, at 15 or more pictures a second, so a hot phone down at 20 to 30 still gets help; a
// software stand-in drawing a few a second is left alone), each eye's picture is made smaller a step at a time (85%, then
// 70% of the pixels across: 72% and 49% of the pixels), and given back a step after 20 s with none late (twice as long
// each time it has to come straight down again, up to 160 s). A phone that has grown hot slows its graphics chip; this
// keeps the head's turn smooth then, and costs nothing while the chip keeps up. ?eyes=full keeps them full size;
// ?eyes=0.85 holds them at that size (for measuring).
const eyes = { scale: 1, from: 1, strained: 0, clean: 0, lastChange: -1e9, lastUp: -1e9, wait: 20, eased: 0, low: 1, steps: 0, fixed: false };
function eyesPace(pics, lateN, now) {
  if (!lens.on || V.mono || eyes.fixed || pics < 15) { eyes.strained = 0; return; }
  if (eyes.scale < 1) eyes.eased++;
  const quiet = now - V.lastEvent.t > 1500; /* (a build, a move or a page away just now explains late pictures by itself) */
  /* (0.9.6) a second with one late picture still counts as clean: at 1% late (Brian's 0.9.2 run, 404 s) not one second in
     twenty came with none late, so the eyes stayed small for 249 s after the strain had passed */
  eyes.strained = lateN / pics > 0.05 && quiet ? eyes.strained + 1 : 0; eyes.clean = lateN <= 1 ? eyes.clean + 1 : 0;
  if (eyes.strained >= 2 && eyes.scale > 0.7 && now - eyes.lastChange > 3000) {
    if (now - eyes.lastUp < 15000) eyes.wait = Math.min(160, eyes.wait * 2);
    eyes.scale = eyes.scale > 0.9 ? 0.85 : 0.7; eyes.low = Math.min(eyes.low, eyes.scale); eyes.steps++; eyes.lastChange = now; eyes.strained = eyes.clean = 0; lens.key = '';
    V.note('making the eyes\' pictures smaller (pictures were late)'); }
  else if (eyes.scale < 1 && eyes.clean >= eyes.wait) {
    eyes.scale = eyes.scale < 0.8 ? 0.85 : 1; eyes.lastChange = eyes.lastUp = now; eyes.clean = 0; lens.key = '';
    V.note('giving the eyes\' pictures back their size'); }
}
// (0.9.6) the phone's heat, from the iPhone app (iOS's own thermal state, read once a second on the page): Brian's 0.9.2
// run went from nominal to fair to serious in under 5 minutes, with the battery down 10%. iOS slows a hot phone and in
// the end dims it, so the load is cut before that, in steps, sharp things first (smooth before sharp):
//   fair:      the look's smoothing of edges off (4 samples a pixel drawn and kept for each eye: about 4.5 times the
//              eye pictures' memory, 70 MB against 16, and a large part of the chip's work)
//   serious:   and each eye at 85% across at most, and the ground on the table drawn with every 2nd point (a quarter of
//              its triangles; full size keeps its near ground: only the far ground is thinned there, as before)
//   critical:  and each eye at 70% across at most
// Each comes back as the phone cools (iOS's own levels already wait before they step down). ?heat=serious tries it.
const HEAT = { nominal: 0, fair: 1, serious: 2, critical: 3 }; let heat = 0; const heatS = [0, 0, 0, 0];
const eyesNow = () => Math.min(eyes.scale, heat >= 3 ? 0.7 : heat >= 2 ? 0.85 : 1);
const samplesNow = () => (heat >= 1 ? 0 : V.looks.samples);
function heatSet(t) { const lv = HEAT[t]; if (lv == null || lv === heat) return; const was = heat; heat = lv; lens.key = '';
  V.note(lv > was ? 'the phone is ' + t + ': less drawn to cool it' : 'the phone is ' + t + ': more drawn again'); V.lodStep(true); }
function lensRender() {
  lensFit(V.W, V.H); const half = V.stereo.eyeSep / 2;
  lens.eyes.forEach((e) => { const sm = samplesNow(); if (e.rt.samples !== sm) { e.rt.samples = sm; e.dt = e.dt || e.rt.depthTexture; e.rt.depthTexture = sm ? null : e.dt; e.rt.dispose(); } /* (the look's smoothing of edges: 4 samples a pixel, or none. With 4, the depth is the chip's own 24-bit kind: a 32-bit depth picture with 4 samples drew nothing at all in a desktop browser, 7 Dec 2026) */
    e.cam.matrix.copy(V.cam.matrixWorld).multiply(eyeM.makeTranslation(e.side * half, 0, 0)); e.cam.matrixWorld.copy(e.cam.matrix); e.cam.matrixWorldInverse.copy(e.cam.matrixWorld).invert();
    V.renderer.setRenderTarget(e.rt); V.renderer.clear(); V.renderer.render(V.scene, e.cam); });
  V.renderer.setRenderTarget(null); V.renderer.setScissorTest(false); V.renderer.setViewport(0, 0, V.W, V.H); V.renderer.render(lensScene, lensCam);
}
function plainRender() { // each eye's plain view, side by side, when the lens fitting is switched off
  if (V.mono) { if (V.cam.aspect !== V.W / V.H) { V.cam.aspect = V.W / V.H; V.cam.fov = 70; V.cam.updateProjectionMatrix(); } V.renderer.setScissorTest(false); V.renderer.setViewport(0, 0, V.W, V.H); V.renderer.render(V.scene, V.cam); return; } /* (?mono=1: one picture, for showing on a screen) */
  V.cam.updateMatrixWorld(); V.stereo.update(V.cam); V.renderer.setScissorTest(true);
  [[V.stereo.cameraL, 0], [V.stereo.cameraR, V.W / 2]].forEach(([c, x]) => { V.renderer.setScissor(x, 0, V.W / 2, V.H); V.renderer.setViewport(x, 0, V.W / 2, V.H); V.renderer.render(V.scene, c); });
  V.renderer.setScissorTest(false);
}

export { lens, heat, lensBuild, lensRender, plainRender, eyesPace, heatS, eyes, heatSet };
