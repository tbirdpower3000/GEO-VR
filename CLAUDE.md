# Working in GEO-VR

- The owner is not a programmer: plain words, few questions, working results.
- Public text (README, pages) is plain, accurate and professional; no claims of testing that did not happen.
- Never claim something was tried on a phone: the test rig is a desktop browser.
- Smooth comes before sharp; the head comes before the hand.
- The plan is PLAN.md; each step is measured on the phone before the next.
- three.js r178 from jsDelivr (pinned), no build step. Workers cannot use import maps: import by full address.
- Before a push: `node tests/quick.test.cjs` (a desktop browser, a made-up head and hand; about 15 s). Where jsDelivr
  is blocked, set THREE_DIR to a local copy of three@0.178.0.
- `src/hand-worker.js` and `wasm/portal_core.wasm` are VR-Portal-WebGpu's own, copied; change them there first.
