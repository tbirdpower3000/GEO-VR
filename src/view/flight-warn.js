// (0.11.9) Jet flight's warnings in the headset (Brian, 8 Dec: "I want it to bleed in turns, stall and have cockpit
// warnings"; C11): the most urgent of STALL, PULL UP, SPEED, OVER G and OVERSPEED (src/flight.js decides which), on one
// small glass card held just below the middle of your view, ember for PULL UP and STALL, sandstone for the others. It
// fades in and out and pulses while it lasts; a new warning gives one rumble on a controller that can. No sound (C10).
//   warnMake(THREE, cam)            once, when the scene is built
//   warnStep(text, dt, now)         each picture: text from fl.warn.text ('' for none); returns true when a new one began
import { cardMesh, C, fadeStep } from '../hud-kit.js';
let card = null, shown = '', fade = { a: 0 }, last = '';
const URGENT = { 'PULL UP': true, STALL: true };
export function warnMake(THREE, cam) {
  card = cardMesh(THREE, 0.42, 512, 128, () => {}); card.position.set(0, -0.2, -1.3); card.renderOrder = 60; card.visible = false; card.material.opacity = 0; cam.add(card);
}
function paint(text) { card.userData.repaint((k, W, H) => { const hot = URGENT[text]; k.panel(8, 8, W - 16, H - 16, { tone: hot ? 'alert' : 'base' });
  k.text('display', text, W / 2, H / 2 + 2, hot ? C.white : C.accentHi, { align: 'center', max: W - 48 }); }); shown = text; }
export function warnStep(text, dt, now) {
  if (!card) return false; const began = !!text && text !== last; last = text || '';
  if (text && text !== shown) paint(text);
  const a = fadeStep(fade, !!text, dt); card.visible = a > 0.001;
  if (card.visible) card.material.opacity = a * (URGENT[shown] ? 0.75 + 0.25 * Math.sin(now / 90) : 1); /* (the urgent ones pulse) */
  return began;
}
// (0.11.10) drawn once, faintly, before Start (the view's warm), so its programs are ready before the first warning
export function warnWarm(on) { if (!card) return; if (on) paint('STALL'); card.visible = on; card.material.opacity = on ? 0.01 : 0; if (!on) { fade.a = 0; shown = ''; } }
export const warnShown = () => (card && card.visible ? shown : '');
