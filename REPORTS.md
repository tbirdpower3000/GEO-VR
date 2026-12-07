# Phone reports

Each row is one report from the owner's phone, copied from the page's own report (Stop, then Copy report). A picture
counts as late when it comes more than 25 ms after the one before. Figures only: no device model, no names, no
position (from 0.6.0 the page leaves any latitude and longitude out of the report itself). "Ran as": Safari on the
site, or the iPhone app (with the page from the site, or its built-in copy).

| Date | Version | Ran as | Doing | Pictures a second | Late | Worst gap | Picks (moved you) | Hand found | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 7 Dec 2026 | 0.2.0 (step 1) | Safari, the site | Grand Canyon, table and full size, 115 s, WebGPU, lens fitted | 61.7 | 0% | 399 ms | 33 (14) | in 6% of looks, 3 pinches | Dim room, so few hands found (the owner). The 399 ms gap led to 0.2.1. |
| 7 Dec 2026 | 0.4.1 (steps 2 and 3) | Safari, the site | Where I am (GPS), 12 detail patches built, 140 s, WebGPU, lens fitted | 55.1 | 7% | 5083 ms | 25 (1) | in 2% of looks, 9 pinches | GPS 8 m across, 94 fixes; compass lined up north (10 degrees at worst, as the phone says); a detail patch in 0.7 s. The 5 s gap and the late pictures led to 0.4.3. |
| 7 Dec 2026 | 0.4.3 | iPhone app, its built-in copy | Grand Canyon, table and full size, 31 s, WebGPU, lens fitted | 62.0 | 0% | 31 ms | 4 (1) | in 3% of looks, 1 pinch | First report from the iPhone app (sideloaded): WebGPU runs inside the app. Barometer: 29 readings, height within 0.4 m of Start, air 99.92 kPa, height above sea level -6 m give or take 12 m (the GPS said 8 m, give or take 10). The app has the whole screen, 852x393 (Safari's page is 852x329), so the lens fit measures from the screen's real edge. Compass lined up north (10 degrees at worst); GPS 9 m across. No detail built. |
| 7 Dec 2026 | 0.6.0 | iPhone app | Where I am (GPS), table and full size, 54 s, WebGPU, lens fitted | 60.7 | 0% | 455 ms | 9 (2) | in 14% of looks, 1 pinch | Where I am in the app. The compass lined up north (10 degrees at worst, as the phone says), corrected from magnetic north. The barometer was read (48 readings, steady to within a metre). GPS 14 m across. Picks: 8 by the viewer's button, 1 pinch. The 455 ms gap came with a move between the table and full size: taking the fog away and back rebuilt the terrain's graphics-chip program on every such move; fixed in 0.6.4. |
| 7 Dec 2026 | 0.6.0 | iPhone app | Mount St. Helens, table and full size, 104 s, WebGPU, lens fitted, Xbox controller | 62.5 | 0% | 39 ms | 13 (5) | in 1% of looks, 0 pinches | The cleanest run yet: no gap over 100 ms. The Xbox controller worked (43 presses; 3 picks by A, the model turned 120 degrees); picks also by the viewer's button 8, pinch 1, rest 1. The report's "39 spoken commands" were the controller's buttons, counted wrongly as spoken (voice was off); fixed in 0.7.2. Compass lined up north (10 degrees at worst, as the phone says). Barometer: 102 readings, within 2.3 m of the start. |

Still to come: a run that builds detail (are the late pictures gone while it builds), an outdoor check that the
ground's north matches real north, and a hand check in good light (the hand was found in 14% of looks, but that counts
every camera picture, hand up or down).
