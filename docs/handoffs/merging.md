# Merging pull requests in order: handoff (8 Dec 2026)

From the thread "Merge the open GEO-VR pull requests" (7 to 8 Dec 2026). It covers about 85 pull requests merged
(PRs 26 to 116, versions 0.6.5 to 0.11.9), for the next person or AI thread that merges for Brian.

## The job

One thread merges every ready pull request into `main`, one at a time, and gives each the next version number as it
lands. Other threads open pull requests and keep them green, but they don't merge into `main` themselves. After each
merge, post a short note of what landed, without being asked (Brian, 7 Dec: "tell me automatically what has merged
and what hasn't").

Brian's standing approval (7 Dec, 23:42 UTC: "Merge 74 and future ready PRs") covers any pull request its thread calls
ready. A clash in what a change does, as opposed to a text conflict, goes back to him.

## Steps for one pull request

1. Fetch it, then merge `origin/main` into its head on a local branch.
2. Resolve any conflicts. Most are one long line that both sides changed: the view thread's stats message in
   `src/draw-worker.js`, the `m.stats` line and the report in `src/main.js`, and the `TOOLS` list in `src/padmap.js`.
   Keep both sides' additions. Before committing, search for leftover conflict markers. A missed marker in
   `draw-worker.js` once stopped the page from loading at all.
3. Version. The version lives only in `src/main.js` `VERSION` (since PR 89; `sw.js` reads it from its own address).
   If the pull request's number isn't above main's, raise it, and renumber the "(0.x.y)" notes, README and PLAN
   entries the pull request adds, and nothing else.
4. Quick parts. Check that `tests/quick/NN-*.cjs` numbers don't collide. Two pull requests have both taken 24; rename
   the later one.
5. Run the checks: `node tests/corrections.test.cjs`, `node tests/codemap.test.cjs`, a scan that the diff holds no
   real position, and `node tests/quick.test.cjs` (in the cloud, set `THREE_DIR` and `MESHOPT_DIR` to local
   three@0.178.0 and meshoptimizer@1.3.0, because jsDelivr is blocked there).
6. Push to the pull request's branch with `--force-with-lease` against the head you fetched. If the head moved (its
   thread pushed its own catch-up), compare the trees. When they match, merge the thread's head; otherwise start again.
7. Mark it ready, squash-merge with `sha=` set to the tested head, and post what landed.

## Things to watch

- **Stacked pull requests.** A pull request based on another one's branch merges into that branch, not main. Check
  `base.ref` first, and retarget it to `main` once its base has landed.
- **Native changes** (`app/ios/**` and so on) merge only after their own "iPhone app" run is green. Since 0.11.6,
  GitHub's Mac builds only for native changes, every Monday, or by hand. After a native merge, wait for main's build,
  then post the link to the `iphone-app` release (`GEO-VR.ipa`).
- **The app and the site.** App builds 4 and later load the page from the site (`server.url`), so web changes reach the
  phone when the app is reopened. Only native changes need a new `.ipa`.
- **GitHub's test machines** draw the page with a software stand-in at under 2 pictures a second, and the view moves at
  most 0.1 s a picture. Checks that wait a fixed time for movement or pictures fail there. Make them wait for the state
  instead, with a time limit (PRs 103 and 109).
- **No Mac free.** An iPhone build can be cancelled after 15 minutes with "not acquired by a runner" (GitHub's Mac
  capacity). That isn't the code; run it again once.
- **Auto mode** refuses some merges: a pull request Brian never asked for, or merging your own fresh pull request before
  its checks run. Wait for green, or ask Brian on a card.
- **Brian's corrections** are checks in `tests/corrections.test.cjs` (C1 onward, logged in `CORRECTIONS.md`). Keep the
  C numbers unique when two pull requests both add one.

## Open items (8 Dec, 17:00 UTC)

- PR 111 (See-through) and PR 107 (My drones) are with their threads to merge main and renumber.
- PR 113 (F-104) waits until its thread says it's ready.
- Brian asked for lighter checks. The plan: timing lines report-only on GitHub (the real speed tests run on his PC
  bench), corrections stay blocking, and the quick check is split to run side by side.
