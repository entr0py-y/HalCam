"""Makes the steel textures in src/ui/metal. Run: python3 design/metal.py"""
import numpy as np
from pathlib import Path
from PIL import Image

out = Path(__file__).parent.parent / "src/ui/metal"
rng = np.random.default_rng(4)

def smear(n, length, axis):
    """Blur along one axis with wrap-around, so noise becomes brush strokes."""
    f = np.fft.rfft(n, axis=axis); k = np.fft.rfftfreq(n.shape[axis])
    shape = [1, 1]; shape[axis] = -1
    s = np.fft.irfft(f * np.exp(-2 * (np.pi * k * length) ** 2).reshape(shape), n=n.shape[axis], axis=axis)
    return s / s.std()

def grain(h, w, axis, lengths, weights):
    return sum(k * smear(rng.normal(size=(h, w)), l, axis) for l, k in zip(lengths, weights))

def save(v, name, q=88):
    rgb = np.stack([v - 1.5, v, v + 2.5], -1)  # steel leans slightly blue
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(out / name, "WEBP", quality=q)

# body: brushed side to side, with the soft bands of light that brushing gives
W, H = 900, 1980
y, x = np.mgrid[0:1:H * 1j, 0:1:W * 1j]
light = 201 + 20 * np.exp(-((y - .03) / .10) ** 2) - 9 * y + 12 * np.exp(-((y - .80) / .09) ** 2) - 9 * np.exp(-((y - .97) / .06) ** 2)
light += 7 * np.exp(-((x - .30) / .20) ** 2) - 7 * np.abs(x - .5) ** 2 * 4
g = grain(H, W, 1, (260, 70, 14), (2.9, 2.3, 1.3))
scratches = smear((rng.random((H, W)) > .99985).astype(float), 45, 1)
save(light + g + 1.1 * scratches.clip(0, 5), "body.webp")

# discs: turned on a lathe, so the grain runs in circles and light forms wedges
N = 640
yy, xx = np.mgrid[-1:1:N * 1j, -1:1:N * 1j]
r, a = np.hypot(xx, yy), np.arctan2(yy, xx)
polar = grain(700, 1440, 1, (170, 40), (4.2, 2.2))
ring = polar[np.clip((r * 490).astype(int), 0, 699), ((a / (2 * np.pi) + .5) * 1439).astype(int)]
wedge = lambda at, wide: np.exp(-(np.angle(np.exp(1j * (a - at))) / wide) ** 2)
shine = 188 + 50 * wedge(-2.2, .42) + 40 * wedge(.95, .38) + 14 * wedge(-.6, .3) + 12 * wedge(2.5, .3) - 16 * wedge(-1.35, .3) - 14 * wedge(1.8, .3)
fade = np.clip(r / .12, 0, 1)  # calm the very centre, where wedges would pinch
save((shine * fade + 200 * (1 - fade)) + ring * np.clip(r / .25, .3, 1), "disc.webp", 90)
