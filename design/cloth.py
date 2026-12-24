"""Makes the page's felt, paper and cotton in site/static/cloth. Run: python3 design/cloth.py"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = Path(__file__).parent.parent / "site/static/cloth"
rng = np.random.default_rng(11)
N = 768  # shown at half size, so it stays fine on sharp screens

def wrap_blur(a, s):
    f = np.fft.fft2(a); k = np.fft.fftfreq(N)
    g = np.exp(-2 * (np.pi * s) ** 2 * (k[:, None] ** 2 + k[None] ** 2))
    b = np.real(np.fft.ifft2(f * g)); return b / b.std()

def fibres(count, length, width, bend):
    """Loose curved hairs, light and dark, wrapping round the edges so the tile has no seam."""
    im = Image.new("L", (N * 2, N * 2), 128); d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y = rng.random(2) * N * 2; a = rng.random() * 6.283; turn = rng.normal(0, bend); pts = []
        for _ in range(7):
            pts.append((x, y)); x += np.cos(a) * length / 7; y += np.sin(a) * length / 7; a += turn
        d.line(pts, fill=int(np.clip(rng.normal(128, 62), 0, 255)), width=width, joint="curve")
    v = np.asarray(im.filter(ImageFilter.GaussianBlur(.7)), float) - 128
    q = [v[:N, :N], v[:N, N:], v[N:, :N], v[N:, N:]]
    r = np.linspace(0, 1, N); wx, wy = r[None], r[:, None]          # cross-fade copies into one another
    s = lambda t: t * t * (3 - 2 * t)
    a, b = s(np.abs(wx * 2 - 1)), s(np.abs(wy * 2 - 1))
    roll = np.roll(q[0], (N // 2, N // 2), (0, 1))
    m = np.maximum(a, b) ** 3
    t = q[0] * (1 - m) + roll * m
    return t / t.std()

def save(tone, colour, name, tint=(1, 1, 1), q=72):
    rgb = np.array(colour, float)[None, None] + tone[..., None] * np.array(tint)[None, None]
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(out / name, "WEBP", quality=q, method=6)

noise = lambda s: wrap_blur(rng.normal(size=(N, N)), s)

# pink wool felt: many thin layers of short matted hairs, then lit from the top left like a real surface
def felt(M=1024):
    pad = 48; size = M + pad * 2; height = np.zeros((M, M))
    for layer in range(9):
        im = Image.new("L", (size * 2, size * 2), 0); d = ImageDraw.Draw(im)  # drawn double size, so hairs are finer than a pixel
        for _ in range(5200):
            x0, y0 = rng.random(2) * M * 2; a = rng.random() * 6.283; turn = rng.normal(0, .3); n = 6; step = rng.uniform(7, 17); g = int(rng.uniform(90, 255)); pts = []
            x = y = 0.
            for _ in range(n):
                pts.append((x, y)); x += np.cos(a) * step; y += np.sin(a) * step; a += turn + rng.normal(0, .12)
            for ox in (0, M * 2) if x0 < 200 else (0, -M * 2) if x0 > M * 2 - 200 else (0,):      # repeat at the edges: no seam
                for oy in (0, M * 2) if y0 < 200 else (0, -M * 2) if y0 > M * 2 - 200 else (0,):
                    d.line([(px + x0 + ox + pad * 2, py + y0 + oy + pad * 2) for px, py in pts], fill=g, width=2)
        v = np.asarray(im.resize((size, size), Image.LANCZOS), float)[pad:-pad, pad:-pad] / 255
        height = height * .82 + v                                                                  # newer layers lie on top
    def blur(a, s):
        k = np.fft.fftfreq(M); g = np.exp(-2 * (np.pi * s) ** 2 * (k[:, None] ** 2 + k[None] ** 2)); return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    h = blur(height, .55)
    light = (h - np.roll(h, (2, 2), (0, 1))); light /= light.std()
    hollow = blur(height, 3); hollow = (hollow - hollow.mean()) / hollow.std()                      # thin patches sit in shade
    nap = blur(rng.normal(size=(M, M)), 26); nap /= nap.std()                                       # where a hand has brushed it
    return 6.2 * np.clip(light, -2.6, 2.6) + 3.4 * hollow + 2.0 * nap
save(felt(), (250, 170, 203), "felt.webp", (.72, 1.12, .95), 74)

# scrapbook paper: fine tooth, a few stray hairs and flecks
fleck = wrap_blur((rng.random((N, N)) > .9994).astype(float), 1.1)
save(2.6 * noise(.9) + 1.8 * noise(3) + 1.3 * fibres(1400, 60, 2, .3) - 1.1 * np.clip(fleck, 0, 6), (253, 240, 244), "paper.webp", (1, 1.1, 1), 80)

# blue cotton: threads going over and under, with a quiet gingham check
P = 8; y, x = np.mgrid[0:N, 0:N]; over = ((x // P + y // P) % 2).astype(bool)
warp = np.abs(np.sin(np.pi * (x + .5) / P)); weft = np.abs(np.sin(np.pi * (y + .5) / P))
slub = lambda n: np.repeat(rng.normal(0, 1, n), P)[:N]
thread = np.where(over, warp * 1.0 + .16 * slub(N // P + 1)[None, :], weft * 1.0 + .16 * slub(N // P + 1)[:, None])
check = ((x // 96) % 2).astype(float) + ((y // 96) % 2)
save(17 * (thread - thread.mean()) + 2.5 * noise(.8) - 9 * (check - 1), (184, 221, 248), "cotton.webp", (1.25, .8, .35))

# yellow notepaper with a faint dot grid
dots = np.zeros((N, N)); dots[24::48, 24::48] = 1; dots = wrap_blur(dots, 1.7); dots /= dots.max()
save(2.6 * noise(.8) + 1.8 * noise(4) + 1.2 * fibres(900, 50, 2, .3) - 30 * np.clip(dots, 0, 1), (255, 238, 156), "note.webp", (.55, .8, 1.3), 80)
