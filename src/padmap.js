// The game controller's buttons, in one place: what each one does. The page reads the controller with it
// (src/main.js), the button card in the viewer is drawn from it (src/draw-worker.js), and a check makes sure no two
// actions share a button and nothing needs the right bumper (tests/corrections.test.cjs, C6).
// Button numbers are the standard gamepad's: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 left stick
// press, 11 right stick press, 12 to 15 the D-pad (up, down, left, right), 16 the Xbox button, 17 Share (the upload
// arrow, on newer Xbox controllers).
// Share: Chrome reads it as button 17; Safari (on the iPhone too) does not read it at all (WebKit bug 288840), so a
// note can also be dropped with Y there. The right bumper (5) is left free: Brian's does not work (7 Dec 2026, C6).
// Sticks and triggers are axes or held values, read as they are: listed here for the card and the check.
export const PAD_MAP = [
  { act: 'pick', buttons: [0], badge: 'A', name: 'Pick', what: 'what the ring is on' },
  { act: 'back', buttons: [1], badge: 'B', name: 'Back', what: 'to the table' },
  { act: 'walk', axes: [0, 1], badge: 'LS', name: 'Left stick', what: 'walk, or slide the table' },
  { act: 'detail', buttons: [2], badge: 'X', name: 'Build detail', what: 'where the ring is' },
  { act: 'turn', axes: [2, 3], badge: 'RS', name: 'Right stick', what: 'turn the table' },
  { act: 'here', buttons: [10], badge: 'LS', name: 'Press left stick', what: 'go to Where I am' },
  { act: 'zoom', buttons: [6, 7], badge: 'T', name: 'Triggers', what: 'zoom out, zoom in' },
  { act: 'step', buttons: [12, 13, 14, 15], badge: 'D', name: 'D-pad', what: 'up, down: places; sides: turn' },
  { act: 'scan', buttons: [4], badge: 'LB', name: 'Left bumper', what: 'scan with LiDAR; again: finish' },
  { act: 'note', buttons: [17, 3], badge: 'S', name: 'Share, or Y', what: 'drop a note; hold: voice memo' },
  { act: 'card', buttons: [8], badge: 'V', name: 'View', what: 'this card' },
  { act: 'stop', buttons: [9], badge: 'M', name: 'Menu', what: 'stop, back to the page' },
];
// each button's name, for the report's count of presses
export const PAD_NAMES = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 10: 'left stick press', 11: 'right stick press', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 16: 'Xbox', 17: 'Share' };
// the buttons of one action
export const padButtons = (act) => (PAD_MAP.find((p) => p.act === act) || { buttons: [] }).buttons || [];
