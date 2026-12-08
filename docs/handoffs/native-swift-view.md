---
title: Native Swift headset view (handoff)
thread: Swift view, ARKit head, build rule
date: 8 Dec 2026
status: on hold (Brian, 8 Dec 15:52 UTC: "lets not create the swift version just yet")
---

# Native Swift headset view

## What it is
A trial of GEO-VR's table view, drawn by the iPhone app's own Swift code (Metal) instead of the web page. It runs on the
same phone so the two can be compared for smoothness, heat and battery. It's not a rewrite: it shows terrain only, with
no photos, layers, cards or Tools. Brian asked for it on 8 Dec ("can we make it in swift and run it").

## Pull requests (all merged into main)
| PR | Version | App | What |
|---|---|---|---|
| 102 | 0.11.4 | 6 | First Swift view: Metal table, CoreMotion head, Xbox controller, figures on close |
| 105 | 0.11.6 | 7 | ARKit head with position; ARKit + gyro mix (default); orientation lock (no flip looking down); late pictures timed when shown on screen; Mac build rule + Xcode cache |
| 108 | (docs) | - | REPORTS.md rows for the app 7 runs (Swift and web) |
| 110 | 0.11.8 | (7) | End battery re-read after closing (page side); Swift reads end battery at close (rides with next app build) |

## Files
- `app/ios/App/App/NativeView.swift`: everything native (NativeViewPlugin jsName "NativeView": `available`, `open{names,tiles,sizes,start}` resolves with figures on close). Shader compiled from a string at runtime.
- `app/ios/App/App/CapacitorView.swift`: registers the plugin.
- `src/native-view.js`: start-page button "Try the native view (Swift, trial)" (app 6 or later), and the report text `nativeText()`.
- `src/pad-nav.js`: ignores the controller while `body.dataset.native` is set.
- `.github/workflows/ios-app.yml`: build rule (below).

## Head modes (D-pad up cycles)
1. ARKit + gyro (default): ARKit for position, the gyro's newest reading for which way you face, guessed ahead by the reading's age plus 25 ms (capped at 60 ms).
2. ARKit alone.
3. Motion sensors alone.

## Controls
- Left stick: move. Right stick: turn and zoom.
- A: stand. B: back or close.
- D-pad left/right: change place. D-pad up: head mode.
- X: 60 or 120 fps. Y: full or two-thirds sharpness.
- Left-stick press: recentre. Menu or a double tap: close.
- RB is not used (Brian's is broken).

## When GitHub's Mac builds the app (from 0.11.6)
- A pull request or main push that changes `app/ios/**`, `app/capacitor.config.json`, `app/package*.json`, `app/copy-web.cjs` or the workflow.
- Every Monday at 10:00 UTC (fresh copy for the 7-day Sideloadly refresh).
- By hand (workflow_dispatch).
- Page-only changes need no new app. irgaly/xcode-cache keeps DerivedData between builds; one cached build took about 2 minutes.

## Phone figures so far (REPORTS.md)
| Run | Where | Length | fps | Late | Worst gap | Chip per picture | Heat | Battery |
|---|---|---|---|---|---|---|---|---|
| Swift, app 6 | Grand Canyon, 2/3 sharp | 214 s | 59.9 | 20.5% (draw-start timing jitter) | 26 ms | 1.97 ms | nominal 199 s, fair 15 s | 70 to 70 |
| Web, app 6 | Yosemite | 78 s | 62.4 | 0% | 528 ms (detail patch; fixed in 0.11.5) | - | nominal | 70 to 65 |
| Swift, app 7 | St Helens, full sharp | 82 s | 60.0 | 1 of 4894 | 33 ms | 1.98 ms | nominal | 60 to 60 |
| Swift, app 7 | St Helens | 6 s | 59.7 | 1 of 359 | 33 ms | 2.50 ms | nominal | 60 to 60 |
| Web, app 7 | Grand Canyon | 42 s | 62.4 | 0% | 44 ms | 1.1 ms (draw) | nominal | 65 to 65 |

The Swift battery line said 60% while the phone showed 45%. iOS gives apps the battery in 5% steps and can lag the icon,
so PR 110 adds a fresh reading after closing. For fair tests, note the icon's figure before and after each run.

## Fair test plan (not done yet)
Same place (Mount St. Helens), app, unplugged, full sharpness, 5 minutes each, with a 10-minute cool-down in between.
Swift wins if it halves the late share, reaches "fair" heat later, or uses a third less battery. A tie keeps the web.
Plan doc: https://claude.ai/artifact/1fZMKexEuW1E8xX3aESEq9 (paths A web only / B mix: Swift draws, page fetches data / C all Swift).

## On hold, and open items
- No porting of web features into Swift until Brian says so (8 Dec 15:52 UTC).
- Next app build should carry two pieces from "Add camera pass-through view": camera behind the terrain in NativeView (ARFrame.capturedImage), and ARKit camera frames passed to the page for See-through. Both need Brian's go-ahead.
- Swift end-battery read (PR 110) ships with that next build.
- main's Checks: two controller-distance checks fail on CI only (8 m / 0.1 km there, 28 m / 0.4 km locally), reported to the coordinator.
- Never tried: the ARKit-alone and motion-only head modes on a phone.
