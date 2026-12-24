import io, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

src, out = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)
OUT = (540, 720)
base = Image.open(src).convert("RGB")
# the source frame has grain baked in, soften it before re-processing
base = base.resize(OUT, Image.LANCZOS).filter(ImageFilter.MedianFilter(3))

arr = lambda im: np.asarray(im, dtype=np.float32) / 255
img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
luma = lambda a: (a @ np.array([.299, .587, .114], dtype=np.float32))[..., None]
sat = lambda a, s: luma(a) + (a - luma(a)) * s
con = lambda a, c, p=.5: (a - p) * c + p
def curve(a, *chs):
    xs = np.linspace(0, 1, 5)
    return np.stack([np.interp(a[..., i], xs, chs[i]) for i in range(3)], -1).astype(np.float32)
def bloom(a, amt, r, thr=.7, tint=(1, 1, 1)):
    hi = np.clip((a - thr) / (1 - thr), 0, 1) * np.array(tint, dtype=np.float32)
    b = arr(img(hi).filter(ImageFilter.GaussianBlur(r)))
    return 1 - (1 - np.clip(a, 0, 1)) * (1 - b * amt)
def small(a, w): return arr(img(a).resize((w, w * 4 // 3), Image.BILINEAR))
def noise(a, amt, mono=False):
    n = rng.normal(0, amt, a.shape[:2] + ((1,) if mono else (3,)))
    return a + n * (1.15 - luma(np.clip(a, 0, 1)))
def sharpen(a, p, r=1.2): return arr(img(a).filter(ImageFilter.UnsharpMask(r, p, 0)))
def jpeg(a, q):
    b = io.BytesIO(); img(a).save(b, "JPEG", quality=q, subsampling=2); return arr(Image.open(b).convert("RGB"))
def vig(a, amt):
    h, w = a.shape[:2]; y, x = np.mgrid[-1:1:h*1j, -1:1:w*1j]
    return a * (1 - amt * np.clip((x**2 + y**2) / 2, 0, 1) ** 1.3)[..., None]
def up(a, mode=Image.BICUBIC): return img(a).resize(OUT, mode)

def silver(a):   # early-2000s CCD point and shoot
    a = con(sat(a, .92), 1.16, .42) + .05
    a = curve(a, [0, .23, .52, .82, 1], [.02, .27, .57, .86, 1], [.06, .33, .62, .9, 1])
    a = bloom(a, .5, 16, .68, (.92, .98, 1))
    return up(jpeg(sharpen(noise(small(a, 480), .018), 130), 72))
def vga(a):     # VGA flip phone
    a = con(sat(a, .62), 1.3, .45) + .05
    a = curve(a, [.07, .3, .56, .86, 1], [.03, .24, .52, .84, .98], [.11, .33, .56, .8, .93])
    return up(jpeg(sharpen(noise(small(a, 220), .045), 190), 26), Image.BILINEAR)
def pocket(a):   # first-wave smartphone
    a = con(sat(a, 1.02), 1.02) + .07
    a = curve(a, [.1, .34, .62, .88, 1], [.07, .29, .56, .83, .97], [.09, .25, .46, .7, .86])
    return up(jpeg(noise(small(bloom(a, .65, 24, .6, (1, .93, .8)), 420), .02), 66))
def tape(a):     # MiniDV: chroma bleed plus interlace
    a = small(con(sat(a, 1.25), 1.08) + .02, 400)
    y = luma(a); c = arr(img((a - y) / 2 + .5).filter(ImageFilter.BoxBlur(5))) * 2 - 1
    a = y + np.roll(c, 4, 1)
    a = curve(a, [.03, .24, .5, .78, .96], [.05, .28, .55, .82, .97], [.08, .32, .58, .82, .96])
    a[1::2] *= .84; a[1::2] = np.roll(a[1::2], 1, 1)
    return up(jpeg(noise(a, .02), 70))
def sunburn(a):  # gold sky, red shadows
    a = con(sat(a, 1.05), 1.12) + .1
    a = curve(a, [.3, .6, .86, 1, 1], [.1, .3, .62, .92, 1], [.26, .34, .44, .58, .74])
    return up(jpeg(noise(small(bloom(a, .45, 22, .7, (1, .95, .6)), 480), .03, True), 80))
def lilac(a):    # 2014 reblog fade
    a = con(sat(a, .72), .86) + .05
    a = curve(a, [.2, .38, .58, .78, .93], [.14, .3, .52, .75, .9], [.32, .45, .58, .7, .8])
    return up(jpeg(noise(small(a, 480), .035, True), 80))
def bleach(a):   # bleach bypass
    y = luma(a); a = sat(a, .34)
    a = np.where(y < .5, 2 * a * y, 1 - 2 * (1 - a) * (1 - y)) * .8 + a * .2
    a = curve(a, [0, .2, .48, .8, 1], [.01, .22, .51, .83, 1], [.05, .28, .56, .85, 1])
    return up(jpeg(noise(small(vig(a, .45), 480), .03, True), 80))
def noir(a):     # clamped black and white
    y = np.clip((luma(a) - .2) / .52, 0, 1) ** 1.1
    return up(jpeg(noise(np.repeat(small(np.repeat(vig(y, .3), 3, 2), 480)[..., :1], 3, 2), .045, True), 74))

SEG = {"0":"abcdef","1":"bc","2":"abged","3":"abgcd","4":"fgbc","5":"afgcd","6":"afgedc","7":"abc","8":"abcdefg","9":"abcdfg"}
def stamp(im, text, size=30):
    lay = Image.new("RGB", im.size); d = ImageDraw.Draw(lay)
    w, h, t = size * .52, size, max(3, size // 8); adv = w + size * .24
    x = im.width - 34 - sum(adv if c != " " else adv * .7 for c in text); y = im.height - 34 - h
    col = (255, 122, 24)
    for c in text:
        if c == " ": x += adv * .7; continue
        if c == "'": d.rectangle([x + w - t, y, x + w, y + h * .28], fill=col); x += adv; continue
        s = {"a":[x+t,y,x+w-t,y+t],"g":[x+t,y+h/2-t/2,x+w-t,y+h/2+t/2],"d":[x+t,y+h-t,x+w-t,y+h],
             "f":[x,y+t,x+t,y+h/2-1],"b":[x+w-t,y+t,x+w,y+h/2-1],"e":[x,y+h/2+1,x+t,y+h-t],"c":[x+w-t,y+h/2+1,x+w,y+h-t]}
        for k in SEG[c]: d.rectangle(s[k], fill=col)
        x += adv
    g = arr(lay.filter(ImageFilter.GaussianBlur(5))) * .8; l = arr(lay.filter(ImageFilter.GaussianBlur(.7)))
    a = arr(im); return img(1 - (1 - a) * (1 - np.clip(g + l, 0, 1)))

a0 = arr(base)
for f in (silver, vga, pocket, tape, sunburn, lilac, bleach, noir):
    r = f(a0.copy()); r.save(f"{out}/{f.__name__}.jpg", quality=86)
    if f is silver: stamp(r, "'26 12 24").save(f"{out}/stamped.jpg", quality=88)
names = ["silver","vga","pocket","tape","sunburn","lilac","bleach","noir"]
sheet = Image.new("RGB", (270 * 8, 360))
for i, n in enumerate(names): sheet.paste(Image.open(f"{out}/{n}.jpg").resize((270, 360)), (270 * i, 0))
sheet.save(f"{out}/_sheet.png")
