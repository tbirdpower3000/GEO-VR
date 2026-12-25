// What GEO-VR is running on (Brian, 24 Dec 2026: "have some sense in code so it knows what device it is running on and
// switch to its main controls"). Two questions, answered apart:
// - deviceOf(): the device, from what the browser says of itself. It is used for words, for the start page and for how much
//   to draw. Meta says the browser's own line cannot tell a Quest 3 from a 3S, and not to use it to guess what works.
// - the controls: watched as they are used, never guessed. On a headset src/xr.js looks at what is in your hands (Touch
//   controllers, bare hands, or an Xbox controller) and SCHEMES below says what each one's main controls are.
// Plain sums with nothing from the page, so a check can run them in Node.
export function deviceOf({ ua = '', touch = 0, app = false } = {}) {
  if (/OculusBrowser|\bQuest\b/i.test(ua)) { const m = (ua.match(/Quest(?: (Pro|\d+S?))?/i) || [])[1] || '';
    return { kind: 'quest', name: m === '3' ? 'Meta Quest 3 or 3S' : m ? 'Meta Quest ' + m : 'Meta Quest', slow: !m || m === '2', main: 'touch' }; } /* (slow: the older chips, which get the lighter edges of the picture) */
  if (/iPhone|iPod/.test(ua)) return { kind: 'iphone', name: app ? 'iPhone (the app)' : 'iPhone', main: 'pad' };
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return { kind: 'ipad', name: 'iPad', main: 'pad' };
  if (/Android/.test(ua)) return { kind: 'android', name: 'Android phone or tablet', main: 'pad' };
  return { kind: 'computer', name: 'a computer', main: 'pad' }; }
// the ways of controlling, in the report's words
export const SCHEMES = { touch: 'Touch controllers', hands: 'hands', pad: 'game controller' };
// what a headset's hands hold, from the names the controllers give themselves (the WebXR Input Profiles list)
export function controllerName(profiles = []) { const p = profiles[0] || '';
  return /touch-plus/.test(p) ? 'Touch Plus (Quest 3, 3S)' : /touch-pro/.test(p) ? 'Touch Pro' : /touch-v3/.test(p) ? 'Touch (Quest 2)' : /touch-v2/.test(p) ? 'Touch (Quest)' : /hand/.test(p) ? 'hands' : p || 'unknown'; }
