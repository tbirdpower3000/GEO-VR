# Working in GEO-VR

Read `docs/CODEMAP.md` first: where each thing lives, which files a change needs, and how to keep clashes with
other open pull requests small. A new file in `src/` gets a line there (`node tests/codemap.test.cjs` checks it).

- The owner is not a programmer: plain words, few questions, working results.
- Public text (README, pages) is plain, accurate and professional; no claims of testing that did not happen.
- Never claim something was tried on a phone: the test rig is a desktop browser.
- Smooth comes before sharp; the head comes before the hand.
- The plan is PLAN.md; each step is measured on the phone before the next.
- three.js r178 from jsDelivr (pinned), no build step. Workers cannot use import maps: import by full address.
- Before a push: `node tests/quick.test.cjs` (a desktop browser, a made-up head and hand; about 15 s). Where jsDelivr
  is blocked, set THREE_DIR to a local copy of three@0.178.0. Also `node tests/corrections.test.cjs` and `node tests/codemap.test.cjs` (under a second each).
- When Brian corrects something, log it in CORRECTIONS.md and, where it can be tested, add a check to
  `tests/corrections.test.cjs` (it runs in the "checks" job, so the same mistake fails the checks).
- `src/hand-worker.js` and `wasm/portal_core.wasm` are VR-Portal-WebGpu's own, copied; change them there first.
