# Makes tests/fixtures/3dep-lzw.tif, a stand-in for what the US lidar service really sends (phone report, 0.8.7):
# the same made-up hill as 3dep-tile.tif, 128 x 128 heights (32-bit decimals), LZW-packed strips (TIFF compression 5)
# with predictor 3. Written by tifffile (libtiff's own LZW), so the page's reader is checked against another program's.
#   pip install tifffile imagecodecs numpy && python3 tests/fixtures/make-lzw.py
import numpy as np, tifffile, os
y, x = np.mgrid[0:128, 0:128].astype(np.float64)
h = 1200 + 280 * np.exp(-(((x - 64) / 40) ** 2 + ((y - 64) / 40) ** 2)) + 20 * np.exp(-(((x - 30) / 25) ** 2 + ((y - 100) / 25) ** 2)) + 0.5 * np.sin(x * 1.3) + 0.5 * np.sin(y * 1.7)
tifffile.imwrite(os.path.join(os.path.dirname(__file__), '3dep-lzw.tif'), h.astype(np.float32), compression='lzw', predictor=3, rowsperstrip=16)
