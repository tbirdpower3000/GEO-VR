// hand moves (0.7.7): the moves that ranked easiest in the hand control training games
// A short pinch picks; pinch, hold and move turns the table (side to side, about 90 degrees a hand-length) and zooms
// it (up in, down out); an open hand held still for 0.6 s goes back to the table, or on the table sets its turn and
// zoom back. The hand's points are turned into the view's frame (x right, y up) as they are drawn (placeHand).
// (Moved out of src/draw-worker.js, the view's thread, which imports it. What it needs from there comes through V.)
import { makeHandMoves } from '../gestures.js';
import { camQi, hp } from './hand.js';
import { makePanels } from './panels.js';
import { hint } from './hud.js';
import { V } from './state.js'; /* (what this part reads from the view's thread: src/draw-worker.js fills it) */
const moves2 = makeHandMoves(), hv = new Float32Array(63);  /* (handFresh: a hand picture not yet read by the hand moves) */
const handTurn = { turned: 0, zoomed: 1 };
function handView() {
  if (!V.handNow) return null;
  if (V.handRel) { camQi.copy(V.cam.quaternion).invert(); /* (the iPhone app: ARKit's hand in metres, turned into the camera's own frame) */
    for (let i = 0; i < 21; i++) { hp.set(V.handRel[i * 3], V.handRel[i * 3 + 1], V.handRel[i * 3 + 2]).applyQuaternion(camQi); hv[i * 3] = hp.x; hv[i * 3 + 1] = hp.y; hv[i * 3 + 2] = hp.z; }
    return hv; }
  if (!V.handPtsIn) return null;
  const c = Math.cos(V.rot * V.D), sn = Math.sin(V.rot * V.D);
  for (let i = 0; i < 21; i++) { const px = V.handPtsIn[i * 3] - 0.5, py = (0.5 - V.handPtsIn[i * 3 + 1]) * V.picAspect; hv[i * 3] = px * c - py * sn; hv[i * 3 + 1] = px * sn + py * c; hv[i * 3 + 2] = 0; }
  return hv;
}
function handMoves(now) {
  if (V.handNow && !V.handFresh) return; V.handFresh = false; /* (once for each hand picture: the hand finder runs slower than the screen) */
  for (const e of moves2.update(now, handView(), V.pinch)) {
    if (e.type === 'tap') V.pick('pinch');
    else if (e.type === 'dragStart') V.note('a hand drag');
    else if (e.type === 'drag' && V.mode === 'globe' && !V.menuOn && !V.fadeAct) { if (e.dx) V.globe.spinBy(e.dx * 120 * V.D / V.globe.view.zoom); if (e.dy) V.globe.tiltBy(e.dy * 90 * V.D / V.globe.view.zoom); } /* (0.10.0: a pinch that moves spins and tips the globe) */
    else if (e.type === 'drag' && V.mode === 'table' && !V.menuOn && !V.fadeAct) {
      if (e.dx) { V.tv.yaw += e.dx * 90 * V.D; handTurn.turned += e.dx * 90; V.setMode('table'); }
      if (e.dy) { const f = Math.pow(2, e.dy); handTurn.zoomed *= f; V.zoomTable(f); } }
    else if (e.type === 'palm') { V.note('an open hand');
      if (V.mode !== 'table') V.blink(() => { V.following = false; V.setMode('table'); makePanels(); hint(V.site.name, 'Back at the table. Pinch and move to turn or zoom it.'); });
      else if (V.tv.yaw || V.tv.zoom !== 1 || V.tv.cx || V.tv.cz) { Object.assign(V.tv, { yaw: 0, zoom: 1, cx: 0, cz: 0 }); V.setMode('table'); hint(V.site.name, 'Table set straight again.'); } }
  }
}

export { handMoves, moves2, handTurn };
