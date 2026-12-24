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

# ---- cute shapes to press, stitch and stamp into the materials
def star(n=5, inner=.5, r=1.): return [(r * (inner if i % 2 else 1) * np.sin(i * np.pi / n), -r * (inner if i % 2 else 1) * np.cos(i * np.pi / n)) for i in range(n * 2)]
def shape(kind, size, turn=0):
    """A soft-cornered white shape on black, `size` px across, drawn large and shrunk."""
    k = 6; L = int(size * 1.5) * k; c = L / 2; u = size * k / 2; im = Image.new("L", (L, L), 0); d = ImageDraw.Draw(im)
    dot = lambda x, y, r, f=255: d.ellipse([c + (x - r) * u, c + (y - r) * u, c + (x + r) * u, c + (y + r) * u], fill=f)
    box = lambda x0, y0, x1, y1, r, f=255: d.rounded_rectangle([c + x0 * u, c + y0 * u, c + x1 * u, c + y1 * u], r * u, fill=f)
    poly = lambda p, f=255: d.polygon([(c + x * u, c + y * u) for x, y in p], fill=f)
    if kind == "heart":
        q = np.linspace(0, 2 * np.pi, 80); poly([(np.sin(s) ** 3 * .95, -(13 * np.cos(s) - 5 * np.cos(2 * s) - 2 * np.cos(3 * s) - np.cos(4 * s)) / 17 - .08) for s in q])
    elif kind == "star": poly(star(5, .52, .98))
    elif kind == "spark": poly(star(4, .42, 1.12))
    elif kind == "flower":
        for i in range(5): dot(.56 * np.sin(i * 1.2566), -.56 * np.cos(i * 1.2566), .42)
        dot(0, 0, .27, 0)
    elif kind == "camera":
        box(-.35, -.72, .2, -.3, .1); box(-1, -.5, 1, .68, .2); dot(.05, .1, .44, 0); dot(.05, .1, .27); box(.6, -.34, .82, -.18, .05, 0)
    elif kind == "smile":
        dot(0, 0, .95); dot(-.32, -.2, .13, 0); dot(.32, -.2, .13, 0)
        d.arc([c - .48 * u, c - .4 * u, c + .48 * u, c + .5 * u], 25, 155, fill=0, width=int(.13 * u))
    im = im.filter(ImageFilter.GaussianBlur(u * .05)).point(lambda v: 255 if v > 127 else 0)      # rounds every corner
    return im.rotate(turn, Image.BICUBIC).resize((L // k, L // k), Image.LANCZOS)
def scatter(M, spots):
    """Places (kind, x, y, size, turn) on a tile of M px, wrapping round the edges."""
    out_ = np.zeros((M, M))
    for kind, x, y, size, turn in spots:
        a = np.asarray(shape(kind, size, turn), float) / 255; n = a.shape[0]
        r, c_ = np.ix_((np.arange(n) + int(y * M) - n // 2) % M, (np.arange(n) + int(x * M) - n // 2) % M)
        out_[r, c_] = np.maximum(out_[r, c_], a)
    return out_
def soft(a, s):
    M = a.shape[0]; k = np.fft.fftfreq(M); g = np.exp(-2 * (np.pi * s) ** 2 * (k[:, None] ** 2 + k[None] ** 2)); return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
def press(tone, mask, deep, flat=.45, edge=2.2):
    """Pushes a shape into a surface: shade under the top left lip, light on the bottom right one, flattened inside."""
    h = -soft(mask, edge); lip = np.roll(h, (3, 3), (0, 1)) - np.roll(h, (-3, -3), (0, 1)); lip /= np.abs(lip).max()
    return tone * (1 - flat * mask) - deep * lip - deep * .30 * mask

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
pressed = scatter(1024, [("heart", .13, .16, 104, 14), ("star", .52, .08, 84, -12), ("camera", .84, .27, 118, 9), ("flower", .34, .42, 100, 20), ("spark", .66, .52, 62, 8),
                         ("smile", .10, .69, 96, -10), ("heart", .47, .78, 78, -18), ("star", .87, .74, 98, 16), ("spark", .27, .93, 54, 0)])
save(press(felt(), pressed, 25), (250, 170, 203), "felt.webp", (.72, 1.12, .95), 78)

# scrapbook paper: fine tooth, a few stray hairs and flecks
fleck = wrap_blur((rng.random((N, N)) > .9994).astype(float), 1.1)
embossed = scatter(N, [("flower", .16, .2, 92, 12), ("heart", .66, .13, 74, -14), ("spark", .43, .42, 52, 6), ("camera", .85, .5, 100, -8), ("star", .2, .7, 82, 18), ("smile", .58, .8, 80, 10)])
grain = 2.6 * noise(.9) + 1.8 * noise(3) + 1.3 * fibres(1400, 60, 2, .3) - 1.1 * np.clip(fleck, 0, 6)
save(press(grain, embossed, 17, .3, 1.5), (253, 240, 244), "paper.webp", (1, 1.1, 1), 84)

# blue cotton: threads going over and under, with a quiet gingham check
P = 8; y, x = np.mgrid[0:N, 0:N]; over = ((x // P + y // P) % 2).astype(bool)
warp = np.abs(np.sin(np.pi * (x + .5) / P)); weft = np.abs(np.sin(np.pi * (y + .5) / P))
slub = lambda n: np.repeat(rng.normal(0, 1, n), P)[:N]
thread = np.where(over, warp * 1.0 + .16 * slub(N // P + 1)[None, :], weft * 1.0 + .16 * slub(N // P + 1)[:, None])
check = ((x // 96) % 2).astype(float) + ((y // 96) % 2)
HEART = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."]
SPARK = ["...X...", "...X...", "..XXX..", "XXXXXXX", "..XXX..", "...X...", "...X..."]
threads = np.zeros((N // P, N // P))                                                              # one square per stitch, like a cross-stitch chart
for i in range(4):
    for j in range(4):
        if (i + j) % 2: continue                                                                  # every other pale check, so it stays quiet
        for r_, line in enumerate(HEART if (i + 3 * j) % 4 == 0 else SPARK):
            for c_, on in enumerate(line): threads[j * 24 + 3 + r_, i * 24 + 3 + c_] = on == "X"
stitched = np.repeat(np.repeat(threads, P, 0), P, 1)
cross = np.minimum(np.abs((x % P) - (y % P)), np.abs((x % P) + (y % P) - (P - 1))) < 1.6
weave = 17 * (thread - thread.mean()) + 2.5 * noise(.8) - 9 * (check - 1)
save(weave * (1 - .5 * stitched) + stitched * np.where(cross, 34, 9) - 10 * np.clip(np.roll(soft(stitched, 1.2), (3, 3), (0, 1)) - stitched, 0, 1), (184, 221, 248), "cotton.webp", (1.0, .8, .35), 80)

# yellow notepaper with a faint dot grid
dots = np.zeros((N, N)); dots[24::48, 24::48] = 1; dots = wrap_blur(dots, 1.7); dots /= dots.max()
stamped = scatter(N, [("star", .2, .2, 92, -12), ("smile", .68, .16, 88, 10), ("heart", .44, .5, 84, 14), ("camera", .87, .56, 104, -9), ("flower", .17, .78, 90, 8), ("spark", .63, .84, 56, 0)])
patchy = np.clip(.72 + .30 * noise(1.1) + .16 * noise(9), .12, 1)                                       # a rubber stamp never inks evenly
save(2.6 * noise(.8) + 1.8 * noise(4) + 1.2 * fibres(900, 50, 2, .3) - 30 * np.clip(dots, 0, 1) - 15 * stamped * patchy, (255, 238, 156), "note.webp", (.42, .95, 1.5), 84)
