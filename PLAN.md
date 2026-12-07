# Plan

The headset is a phone in a Cardboard viewer, as in VR Portal. Each step is measured on the phone before the next starts.

| # | Step | Measured by |
|---|---|---|
| 1 | The terrain as a scene seen through the lenses, opened and moved with a pinch | Pictures a second, the share late and the worst gap on the phone |
| 2 | The phone as the sensor pack: GPS and compass place the terrain around where you stand; the camera picture of the room can blend with it | How far the terrain sits from where it should, outdoors |
| 3 | On demand: look at an area and pinch, and that patch is fetched and built live | Time from pinch to a finished patch |
| 4 | Phone report and a short demo | The report |

Decided along the way:
- Its own repository (the owner, 7 Dec 2026), borrowing from VR-Portal-WebGpu rather than living inside it.
- three.js r178 from jsDelivr, no build step, heavy work in background threads, as in VR-Portal-WebGpu.
