// (0.11.0) Sound cues, the console way (Brian, 8 Dec: "I want the ui to feel like I am on a gaming system"): a soft tick
// when the focus moves, a bright two-note chirp to pick, a falling one to go back, a short swell when a card or menu
// opens, a low double note when nothing happened, and a three-note chime for a weather alert. All made on the spot with
// the Web Audio API (no sound files, nothing fetched), quiet, and under 0.3 s each. Settings > Sounds turns them off
// (localStorage geoSound = 'off'). iOS only lets a page make sound after a touch, so the first Start (or any tap) wakes it.
//   import { sfx, soundOn, soundWake } from './sound.js'
//   sfx('move' | 'pick' | 'back' | 'open' | 'close' | 'card' | 'miss' | 'alert')
let ac = null, bus = null, played = 0, last = {};
export const sounds = { played: 0, by: {} };
export function soundOn() { try { return localStorage.getItem('geoSound') !== 'off'; } catch (e) { return true; } }
export function soundWake() { if (!soundOn()) return; try { if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); bus = ac.createGain(); bus.gain.value = 0.16; bus.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; } }
// one note: a start and end pitch (Hz), when (s from now), how long (s), loudness, and its wave
function tone(f0, f1, at, dur, vol = 1, type = 'sine') { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02); }
const CUES = {
  move: () => tone(1900, 1700, 0, 0.035, 0.35, 'triangle'),
  pick: () => { tone(660, 660, 0, 0.06, 0.6, 'triangle'); tone(990, 990, 0.055, 0.09, 0.55, 'triangle'); },
  back: () => { tone(880, 880, 0, 0.05, 0.5, 'triangle'); tone(587, 587, 0.045, 0.08, 0.45, 'triangle'); },
  open: () => { tone(392, 784, 0, 0.14, 0.4, 'sine'); tone(1175, 1175, 0.07, 0.08, 0.2, 'triangle'); },
  close: () => tone(784, 392, 0, 0.12, 0.35, 'sine'),
  card: () => tone(1320, 1320, 0, 0.05, 0.18, 'sine'),
  miss: () => { tone(220, 200, 0, 0.07, 0.5, 'square'); tone(196, 180, 0.08, 0.08, 0.4, 'square'); },
  alert: () => { tone(740, 740, 0, 0.1, 0.5, 'triangle'); tone(988, 988, 0.11, 0.1, 0.5, 'triangle'); tone(740, 740, 0.22, 0.14, 0.45, 'triangle'); },
};
// played at most once every 40 ms per cue (a stick swept fast through the Tools ring still ticks, but never buzzes)
export function sfx(kind) { const f = CUES[kind]; if (!f || !soundOn()) return; const now = performance.now(); if (now - (last[kind] || 0) < 40) return; last[kind] = now;
  sounds.played++; sounds.by[kind] = (sounds.by[kind] || 0) + 1; if (!ac) soundWake(); if (!ac || ac.state !== 'running') return; try { f(); } catch (e) {} }
