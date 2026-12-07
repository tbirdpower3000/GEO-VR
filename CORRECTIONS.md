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
| C1 | 7 Dec 2026 | He doesn't like the amber/yellow accent; he picked Glacier blue to replace it. Then, of the markers in the 3D picture: "I don't like that yellow". | No amber or yellow anywhere: not in the interface, not in the 3D picture. Glacier blue is the accent (ember for what is urgent, such as today's quakes) and the slate `#18222a` stays. | Test C1: every colour in the pages, CSS files and `src/*.js` (`#rrggbb`, `0xrrggbb`, `rgb()`) is checked for an orange-yellow hue; `--accent` must be blue; `--s2` must be `#18222a`. One exception, marked in the code: the controller help card shows the Xbox buttons in their printed colours (Y is yellow on the pad). |
| C2 | 7 Dec 2026 | Controller presses were counted as spoken commands in the report. | A controller press is never counted as a spoken command. | The quick test has checked this since PR 28 ("the controller's buttons are not counted as spoken commands"). Test C2 fails if that check is removed. |
| C3 | 7 Dec 2026 | His location must never be in the repository. | No real coordinates, addresses or recordings with positions in code, tests, fixtures, notes or commit messages. | Test C3: no recording or scan files are tracked; no coordinate pair with 4 or more decimals in any tracked text file unless it lies in a public demo place (`demo/sites/sites.json`); on a pull request, the same for its commit messages. |
| C4 | 7 Dec 2026 | Reports said web changes reach the installed app. | Never say a web change reaches the installed iPhone app without qualifying it: the sideloaded 0.6.0 build does not live-update, and iPhone builds are on hold until Brian says otherwise. | No (a rule about how we write). |
| C5 | 7 Dec 2026 | Version numbers on main must go up in order. | `VERSION` in `src/main.js` never goes down. | Test C5: a pull request's version is not lower than main's (the main it is merged with on GitHub), and along main's history the version never goes down. |
