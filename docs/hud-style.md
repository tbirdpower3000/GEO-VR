# The headset's visual style (0.11.0)

Every card, label, legend and readout in the viewer is drawn with one kit, `src/hud-kit.js`, so they read as one
system and feel like a game console's interface. Anything new in the headset (the planned flight HUD included) should
use it rather than draw its own.

- **Colour.** Warm browns; the sandstone accent `#C9854A` (light `#E2AD7E`) for the main action and the focus; ember
  `#F08466` only for "needs you" (weather alerts, quakes of the last day); blue only for a live sensor. Never amber or
  yellow (CORRECTIONS.md, C1).
- **Type.** Sizes are set in metres at the card (kicker 17 mm, caption 21, body 25, label 28, figures 36, title 40,
  display 54, at about 1.3 m) and turned into pixels by each card's own density, so a caption is the same size in the
  eye on every card.
- **Space.** One 8-unit grid; one corner radius.
- **Panels.** One glass: lit along the top, shaded below, a thin bright rim and a soft dark halo so words read over
  bright ground. `tone`: base, clear (labels over the land), alert (ember), accent.
- **Focus.** What the controller or the ring is on gets a sandstone rim, four corner brackets, and lifts 5% with a
  small overshoot in 0.14 s; a pick presses it in. Each move of the focus ticks (sound) and, where the controller can,
  gives a faint tap.
- **Button prompts.** Our own drawings of the buttons: A filled sandstone (the main action), B ember-ringed (back),
  the others chalk-ringed; shoulders, triggers, sticks, D-pad, View and Menu. `k.prompts([['A', 'Use'], ['B', 'Close']])`.
- **Data cards.** Kicker (what kind of thing), title, figures with units, words, a legend when colours mean something,
  and the source line (CORRECTIONS.md, C8): `hint(title, line, { kicker, stats, legend, source: srcLine(id) })` (both in `src/view/hud.js`).
- **Motion.** Fade and settle in (0.18 s in, 0.24 s out, a slight lift); nothing pops.
- **Sound.** `src/sound.js`: move, pick, back, open, close, card, miss, alert; made on the spot, quiet, Settings > Sounds.

The start page and Settings take the controller the same way (`src/pad-nav.js`): the D-pad or left stick moves the
focus frame, A presses, B closes, View opens Settings, Menu starts.
