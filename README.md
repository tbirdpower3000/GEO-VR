# GEO-VR

On-demand 3D models of the ground around you, built in a phone VR headset from cloud data and the phone's own sensors.

## Status

Early work in progress. Nothing here has been tried on a phone yet.

`demo/` is the first browser terrain demo: real elevation tiles turned into a 3D model in a background thread,
drawn with three.js (WebGPU, with WebGL 2 where WebGPU is missing). Open `demo/index.html` over HTTP:

```
python3 -m http.server 8000
# then visit http://localhost:8000/demo/
```

## Related work

- [VR-Portal-WebGpu](https://github.com/tbirdpower3000/VR-Portal-WebGpu): the phone VR home this borrows its lens fitting,
  hand pinch and drawing thread from.
- [Waves-and-Particles](https://github.com/tbirdpower3000/Waves-and-Particles): a browser wave and radio lab, a later
  source of simulated sensors.
