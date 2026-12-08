# Corrections

Every time Brian corrects something, it is written here, and wherever it can be tested a check is added to
`tests/corrections.test.cjs`. That file runs in the "checks" job on GitHub for every pull request and every push to
main, so the same mistake fails the checks instead of coming back. Run it by hand with
`node tests/corrections.test.cjs` (plain Node and git, no browser, under a second).

To add one: give it the next number, add a row below, and add a block with the same number to the test file. A
correction about how we talk or work, rather than about the code, is logged here with "No (a rule)" and kept as a rule
in the project's notes.

| No. | Date | What Brian said | The rule | How it is checked |
|---|---|---|---|---|
| C1 | 7 Dec 2026 | He doesn't like the amber/yellow accent; then, of the markers in the 3D picture: "I don't like that yellow". (At 20:42 he chose sandstone, `#C9854A`, on warm surfaces as the accent, in place of glacier blue.) | No amber or yellow anywhere: not in the interface, not in the 3D picture. Sandstone (an orange-brown, not a yellow) is allowed, and it is the accent. | Test C1: every colour in the pages, CSS files and `src/*.js` (`#rrggbb`, `0xrrggbb`, `rgb()`) is checked for a strong amber or yellow hue (34 to 65 degrees; the old amber `#f5a524` is 37, sandstone is 28); no colour may be named amber, yellow or gold. One exception, marked in the code: the controller help card shows the Xbox buttons in their printed colours (Y is yellow on the pad). The accent itself is checked by the sandstone change. |
| C2 | 7 Dec 2026 | Controller presses were counted as spoken commands in the report. | A controller press is never counted as a spoken command. | The quick test has checked this since PR 28 ("the controller's buttons are not counted as spoken commands"). Test C2 fails if that check is removed. |
| C3 | 7 Dec 2026 | His location must never be in the repository. | No real coordinates, addresses or recordings with positions in code, tests, fixtures, notes or commit messages. | Test C3: no recording or scan files are tracked; no coordinate pair with 4 or more decimals in any tracked text file unless it lies in a public demo place (`demo/sites/sites.json`); on a pull request, the same for its commit messages. |
| C4 | 7 Dec 2026 | Reports said web changes reach the installed app. | Never say a web change reaches the installed iPhone app without qualifying it: the sideloaded 0.6.0 build does not live-update, and iPhone builds are on hold until Brian says otherwise. | No (a rule about how we write). |
| C5 | 7 Dec 2026 | Version numbers on main must go up in order. | `VERSION` in `src/main.js` never goes down. | Test C5: a pull request's version is not lower than main's (the main it is merged with on GitHub), and along main's history the version never goes down. |
| C6 | 7 Dec 2026 | "my rb doesn't work lets do y and lt", "make sure we map the button out"; then (8 Dec) "maybe add a menu for the different functions so we can avoid conflicts". | Nothing needs the controller's right bumper (RB, button 5). Each button has one job, all listed in `src/padmap.js`; functions beyond the core moves go in the Tools ring (LB), not on new buttons. The button card is drawn from the map. | Test C6: in `src/padmap.js` no button has two actions and none uses button 5; `src/main.js` reads no press of button 5; the card is drawn from the map. |
| C7 | 8 Dec 2026 | "lets not have field notes mapped to y the button layout sucks now" | Field notes are never on Y. They are a tool in the Tools ring (LB, then A; hold A for a voice memo), and Y is Where I am, as it was. | Test C7: Y's action in `src/padmap.js` is Where I am, no button's action is the field note, and the Tools list has it. |
