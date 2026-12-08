// (0.11.0) The start page and Settings with the game controller, the way a console's home screen works (Brian, 8 Dec:
// "I want the ui to feel like I am on a gaming system"). Once a controller button is pressed on the page, a sandstone
// focus frame appears on a tile or button and moves with the D-pad or the left stick to the nearest one that way; A
// presses it (a switch flips, a list steps to its next choice), B closes the open sheet, the right stick scrolls, View
// opens Settings and Menu starts. A strip of button prompts along the foot says so. Each move ticks (src/sound.js) and,
// where the browser can, the controller gives a faint tap. Touch works as before; the first touch hides the frame.
// While the viewer runs the page's own controller code (src/main.js) has the controller, and this stays out of its way.
import { sfx } from './sound.js';
const $ = (id) => document.getElementById(id);
const CSS = `
.padfocus { outline: none !important; position: relative; box-shadow: 0 0 0 3px #C9854A, 0 0 0 7px rgba(201,133,74,0.28), 0 10px 28px rgba(0,0,0,0.45) !important; transform: scale(1.025); transition: transform 0.14s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.14s ease-out; z-index: 2; }
.padfocus::after { content: ''; position: absolute; inset: -9px; pointer-events: none; border-radius: inherit;
  background: linear-gradient(#E2AD7E, #E2AD7E) top left / 14px 3px no-repeat, linear-gradient(#E2AD7E, #E2AD7E) top left / 3px 14px no-repeat,
    linear-gradient(#E2AD7E, #E2AD7E) top right / 14px 3px no-repeat, linear-gradient(#E2AD7E, #E2AD7E) top right / 3px 14px no-repeat,
    linear-gradient(#E2AD7E, #E2AD7E) bottom left / 14px 3px no-repeat, linear-gradient(#E2AD7E, #E2AD7E) bottom left / 3px 14px no-repeat,
    linear-gradient(#E2AD7E, #E2AD7E) bottom right / 14px 3px no-repeat, linear-gradient(#E2AD7E, #E2AD7E) bottom right / 3px 14px no-repeat;
  animation: padIn 0.16s ease-out; }
@keyframes padIn { from { inset: -16px; opacity: 0; } to { inset: -9px; opacity: 1; } }
#padBar { position: fixed; right: calc(env(safe-area-inset-right, 0px) + 12px); bottom: calc(env(safe-area-inset-bottom, 0px) + 10px); transform: translateY(10px); opacity: 0; z-index: 60; display: flex; gap: 14px; align-items: center;
  padding: 6px 12px; border-radius: 999px; background: linear-gradient(rgba(58,49,40,0.92), rgba(26,22,18,0.92)); border: 1px solid rgba(255,255,255,0.18); box-shadow: 0 8px 24px rgba(0,0,0,0.45);
  font: 600 13px system-ui, -apple-system, sans-serif; color: #F0EBE4; pointer-events: none; transition: opacity 0.2s ease-out, transform 0.2s ease-out; white-space: nowrap; }
#padBar.on { opacity: 1; transform: none; }
#padBar span { display: inline-flex; align-items: center; gap: 7px; }
#padBar b { display: inline-grid; place-items: center; min-width: 22px; height: 22px; border-radius: 50%; font-size: 12px; font-weight: 800; background: linear-gradient(#463b30, #1e1914); border: 2px solid rgba(240,235,228,0.75); color: #F0EBE4; padding: 0 2px; box-sizing: border-box; }
#padBar b.a { background: linear-gradient(#E2AD7E, #C9854A); border-color: rgba(255,240,225,0.7); color: #1C1008; }
#padBar b.b { border-color: #F08466; }
#padBar b.w { border-radius: 8px; min-width: 30px; }
@media (prefers-reduced-motion: reduce) { .padfocus, #padBar { transition: none; transform: none; } .padfocus::after { animation: none; } }`;
const FOCUSABLE = 'button, a[href], input, select, summary, [tabindex]:not([tabindex="-1"])';
let barT = 0, cur = null, was = [], raf = 0, active = false, stickAt = 0, bar = null; const state = { moves: 0, presses: 0 };
window.__padNav = state; /* (for the checks) */
function scope() { for (const id of ['intro', 'detail', 'settings']) { const e = $(id); if (e && !e.hidden && !e.classList.contains('leaving')) return e; } return $('panel'); }
const shown = (e) => { if (!e || e.disabled) return false; if (e.closest('[hidden], [inert]')) return false; const r = e.getClientRects(); if (!r.length) return false; const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; };
const host = (e) => (e.matches('input[type=checkbox], input[type=radio]') ? e.closest('label') || e : e); /* (a switch's whole row is what you aim at) */
function items() { const sc = scope(); if (!sc || sc.hidden) return []; const seen = new Set(), out = [];
  for (const e of sc.querySelectorAll(FOCUSABLE)) { const h = host(e); if (seen.has(h) || !shown(h)) continue; if (e.type === 'hidden') continue; seen.add(h); out.push({ el: e, h }); } return out; }
function show(it) { if (cur && cur.h !== (it && it.h)) cur.h.classList.remove('padfocus'); cur = it; if (!it) return; it.h.classList.add('padfocus');
  try { it.el.focus({ preventScroll: true }); } catch (e) {} it.h.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
function tap() { try { const g = [...navigator.getGamepads()].filter(Boolean)[0], v = g && g.vibrationActuator; if (v && v.playEffect) { const r = v.playEffect('dual-rumble', { duration: 16, strongMagnitude: 0, weakMagnitude: 0.14 }); if (r && r.catch) r.catch(() => {}); } } catch (e) {} }
// the nearest one that way: along the way counts once, across it twice (so a move goes straight before it goes sideways)
function move(dx, dy) { const all = items(); if (!all.length) return; if (!cur || !all.some((i) => i.h === cur.h)) { show(all[0]); sfx('move'); return; }
  const a = cur.h.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best = null, bs = Infinity;
  for (const it of all) { if (it.h === cur.h) continue; const b = it.h.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, along = (bx - ax) * dx + (by - ay) * dy;
    if (along <= 4) continue; const across = Math.abs((bx - ax) * dy) + Math.abs((by - ay) * dx), sc = along + 2 * across; if (sc < bs) { bs = sc; best = it; } }
  if (best) { show(best); state.moves++; sfx('move'); tap(); } }
function press() { if (!cur) return; const e = cur.el; state.presses++;
  if (e.tagName === 'SELECT') { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); sfx('move'); return; }
  sfx('pick'); e.click(); setTimeout(() => { if (cur && !shown(cur.h)) { cur.h.classList.remove('padfocus'); cur = null; move(0, 1); } }, 320); } /* (a press that opens or closes a sheet: the focus goes to the first thing in what is now in front) */
function back() { const sc = scope(); if (sc === $('panel')) return; sfx('back'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  setTimeout(() => { if (cur) cur.h.classList.remove('padfocus'); cur = null; move(0, 1); }, 320); }
function wake() { if (!bar) { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    bar = document.createElement('div'); bar.id = 'padBar'; bar.setAttribute('aria-hidden', 'true'); bar.innerHTML = '<span><b class="a">A</b>Select</span><span><b class="b">B</b>Back</span><span><b>&#9776;</b>Start</span><span><b class="w">&#10697;</b>Settings</span>'; document.body.appendChild(bar); }
  active = true; bar.classList.add('on'); clearTimeout(barT); barT = setTimeout(() => bar.classList.remove('on'), 5000); } /* (the prompts show for 5 s after each press, then step out of the way) */
function sleep() { active = false; if (bar) bar.classList.remove('on'); if (cur) cur.h.classList.remove('padfocus'); cur = null; }
addEventListener('pointerdown', () => { if (active) sleep(); }, true);
function read() { raf = requestAnimationFrame(read); const pg = $('panel'); if (!pg || pg.hidden || document.body.dataset.native) { /* (0.11.4: or the app's native view has it, src/native-view.js) */ if (active) sleep(); was = []; return; } /* (the viewer is running: src/main.js has the controller) */
  const g = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean)[0] : null; if (!g) return;
  const bt = g.buttons || [], ax = g.axes || [], down = (i) => !!(bt[i] && (bt[i].pressed || bt[i].value > 0.5)), hit = (i) => down(i) && !was[i];
  const lx = ax[0] || 0, ly = ax[1] || 0, now = performance.now(), st = Math.hypot(lx, ly) > 0.6;
  let dx = hit(14) ? -1 : hit(15) ? 1 : 0, dy = hit(12) ? -1 : hit(13) ? 1 : 0;
  if (st && now > stickAt) { if (Math.abs(lx) > Math.abs(ly)) dx = Math.sign(lx); else dy = Math.sign(ly); stickAt = now + (stickAt && now - stickAt < 400 ? 140 : 320); } else if (!st) stickAt = 0; /* (held: repeats, quicker after the first) */
  const any = dx || dy || [0, 1, 8, 9].some(hit); if (any && !active) { wake(); was = bt.map((b, k) => down(k)); if (!cur) move(0, 1); return; } /* (the first press only wakes the frame) */
  if (any) wake();
  if (dx || dy) move(dx, dy);
  if (hit(0)) press(); if (hit(1)) back();
  if (hit(8) && scope() === pg) { sfx('open'); $('openSettings') && $('openSettings').click(); setTimeout(() => { cur = null; move(0, 1); }, 320); }
  if (hit(9) && scope() === pg && $('go')) { sfx('pick'); $('go').click(); }
  const ry = ax[3] || 0; if (Math.abs(ry) > 0.2) { const sc = scope(), box = sc === pg ? document.scrollingElement : sc.querySelector('.sheet') || sc; if (box) box.scrollTop += ry * 14; }
  was = bt.map((b, k) => down(k)); }
addEventListener('gamepadconnected', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(read); });
if (navigator.getGamepads && [...navigator.getGamepads()].some(Boolean)) raf = requestAnimationFrame(read);
