# Handoff: seamless loading

The owner asked on 8 Dec 2026: "I want the views to load in seemlessly". This paper covers what was built, where it lives, how it was measured, and what is still open.

## Versions and pull requests
| PR | Version | What |
|---|---|---|
| 91 | 0.10.10 | Detail patches glide in; tiles kept, retried and fetched ahead; load bench; first-patch pause removed |
| 106 | 0.11.5 | No freeze as a detail patch goes in (528 ms on the phone in 0.11.4); a check on the "Graphics chip" report line |

## What it does
- **Glide-in, not pop.** New ground comes in over 0.7 s. The picture cross-fades and the heights ease from the shape shown before. This covers a detail patch, the late USGS lidar map that sharpens it, a layer switched on or off, and a picture redone after missing tiles. Where you stand, your eye height eases with the ground.
- **Work spread over pictures.** In order: the picture goes to the graphics chip, its program is made, then the patch is shown, each in a different picture. Only patches that changed are rewritten. When pictures already come more than 100 ms apart, as on GitHub's test machines, the steps run at once.
- **Programs made at Start.** The detail patches' materials (a pool of 4) and the edge-flash material are drawn at Start, for both eyes and both looks. They are drawn with the same shape (an index) and the same two pictures as a real patch, because three.js counts both in the program's key. A new patch therefore builds no program. If one has to be made anyway, `compileAsDrawn` makes it inside the table's clipping group, for each eye's camera and picture.
- **Tiles** (tile thread):
  - Tiles are kept for the run, up to 32 MB.
  - Two asks for the same address share one download.
  - A tile with no answer gets one more try.
  - A tile the service does not have (404, 400, 403 or 410) is remembered and not asked for again.
  - A picture with tiles still missing is redone up to twice, 20 s apart.
- **Fetched ahead:**
  - Resting the ring on the table for 0.6 s fetches that spot's detail tiles.
  - Picking a spot adds its lidar map.
  - The places at your feet fetch the tiles round your GPS position.
  - `?ahead=0` turns this off.
- **Report:**
  - The `Loading:` line counts pieces glided in, tiles fetched ahead and pictures redone.
  - The `Photos:` line says how many missing tiles are not offered there.
  - The `Graphics chip` line says whether any picture was counted when it shows 0 draws.

## Files
- `src/looks.js`: `terrainMaterial(tex, shape)`. The `from` picture, `uvA`, the `grow` uniform and the `fromY` attribute do the glide.
- `src/draw-worker.js`, in the "seamless loading" section:
  - `nextFrame`, `glideStart`/`glideStep`, `eyeFrom`, `refillLater`
  - `matGet`/`matFree` (the pool), `compileAsDrawn`, `warmDetail`/`warmHere`/`warmStep`
  - `warm()`, which makes the pool and the flash material at Start
  - `buildPatch` and `sharpen`
- `src/tile-worker.js`: `mem`/`memPut`/`memGet`, `inflight`, `getBlob`, `fetchTile`, `warm`, and the `{warm}` and `{forget}` messages.
- `scripts/load-bench.cjs`: builds a patch while the lidar map is late, then prints the frame-by-frame gaps and the biggest piece of work in each slow picture. Options:
  - `--chrome` uses the installed Chrome with WebGPU.
  - `--two` builds two patches.
  - `--fail` makes some tiles answer 503; `--none` makes some answer 404.
  - `--out` and `--label` name the run.
  - `--lidar-ms` sets how late the lidar map is.
- Tests (`tests/quick/`):
  - `03-detail`: patches glide in, the sharpened patch is right, and placing a patch builds no new program (`loading.pipes`).
  - `12-photos`: resting the ring fetches ahead.
  - Checks that count tiles use `&ahead=0`; checks that need a fresh download send `{forgetTiles}`.

## How it was measured
- **PC bench:** RTX 3060, installed Chrome, WebGPU, through Remote Control.
  - The worst gap while placing detail fell from 107 ms to 80 ms, then to 27 ms. This holds with both eyes too.
  - A Dawn GPU trace found the 80 ms pause: the same shader built twice, the second time on the GPU thread.
  - After 0.11.5, no GEO-VR pipeline is created after the pinch.
- **Cloud:** a software renderer at about 13 pictures a second, so its frame timings are not meaningful. A logger on three.js's pipeline cache shows that no program or pipeline is built after Start.
- **Phone:**
  - The 0.11.4 run (Yosemite, photos on) had one 528 ms gap "while placing the detail", and the owner reported a freeze as he started walking. That was the cause fixed in 0.11.5.
  - 0.11.5 itself is not yet tried on the phone.

## Open
- A phone run on 0.11.5: walk for a minute with detail building by itself, then read the worst gap and its note.
- The tile thread reads each picture back with `getImageData`, which holds the GPU thread for 30 to 60 ms on the PC. It has not yet caused a gap; a `createImageBitmap` path would avoid it.
- "Graphics chip: 0 draws" on two phone runs after the Swift view was tried. It could not be reproduced on the PC (33 to 49 draws throughout). The report now says whether pictures were counted.
- When the oldest of 3 patches is dropped, it pops back to the plain ground instead of fading.
- How much mobile data the fetch-ahead uses: about 1.5 MB per rest on the table, plus 2 to 4 MB of lidar map per pick.
- Not done: a shared quadtree for the ground (an idea from the design review), and loading work for Under the ground and the Tools ring.
- GitHub's test machines draw about one picture a second. Main itself sometimes fails "pictures are drawn" and the slow-lidar check there, and a rerun has passed.
