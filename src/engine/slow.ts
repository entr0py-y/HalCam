import { canvas, type Pen } from './canvas'

// Slow flash: the shutter stays open while the room smears, and then the flash freezes whoever is close.
// The smear is gathered from the live picture first. Then the light goes on, one sharp picture is taken, and
// only what the light really reached is put over the smear.

const SECONDS = 0.7
/** Even with a steady hand the picture turns a little, in degrees, or nothing would smear. */
const TWIST = 3
const [GW, GH, REACH] = [96, 72, 22] // a tiny grey copy, to see which way the picture is moving

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Brightness from 0 to 255 of a picture made this small, in two steps so nothing is skipped. */
function grey(src: CanvasImageSource, w: number, h: number) {
  const half = canvas(w * 5, h * 5), c = canvas(w, h)
  half.drawImage(src, 0, 0, w * 5, h * 5)
  c.drawImage(half.canvas, 0, 0, w, h)
  const { data } = c.getImageData(0, 0, w, h), out = new Float32Array(w * h)
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
  half.canvas.width = c.canvas.width = 0
  return out
}

/** How far the picture moved between two grey copies, in their pixels. */
function moved(a: Float32Array, b: Float32Array) {
  const off = (dx: number, dy: number, skip = 1) => {
    let sum = 0, n = 0
    for (let y = Math.max(0, dy); y < Math.min(GH, GH + dy); y += skip) for (let x = Math.max(0, dx); x < Math.min(GW, GW + dx); x += skip) { sum += Math.abs(b[y * GW + x] - a[(y - dy) * GW + x - dx]); n++ }
    return sum / n
  }
  let best = Infinity, x = 0, y = 0
  const look = (dx: number, dy: number, skip?: number) => { const s = off(dx, dy, skip); if (s < best) { best = s; x = dx; y = dy } }
  // roughly first, then closely around the best
  for (let dy = -REACH; dy <= REACH; dy += 2) for (let dx = -REACH; dx <= REACH; dx += 2) look(dx, dy, 3)
  const [cx, cy] = [x, y]
  best = Infinity
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) look(cx + dx, cy + dy)
  if (best >= off(0, 0) * 0.85) return { x: 0, y: 0 }
  // the true bottom lies between the pixels: a curve through the best one and its neighbours finds it
  const between = (a: number, b: number) => (a + b > 2 * best ? (a - b) / (a + b - 2 * best) / 2 : 0)
  return { x: x + between(off(x - 1, y), off(x + 1, y)), y: y + between(off(x, y - 1), off(x, y + 1)) }
}

/** Averages any number of pictures without the banding of adding them one by one: pairs, then pairs of pairs, and so on. */
class Average {
  private levels: (Pen | null)[] = []
  private spare: Pen[] = []
  private w: number
  private h: number
  constructor(w: number, h: number) { this.w = w; this.h = h }

  add(src: CanvasImageSource) {
    let c = this.spare.pop() ?? canvas(this.w, this.h)
    c.globalAlpha = 1
    c.drawImage(src, 0, 0)
    for (let i = 0; ; i++) {
      const other = this.levels[i]
      if (!other) { this.levels[i] = c; return }
      other.globalAlpha = 0.5
      other.drawImage(c.canvas, 0, 0)
      this.spare.push(c)
      this.levels[i] = null
      c = other
    }
  }

  /** Everything so far as one picture. Ends the average. */
  done() {
    let out: Pen | null = null, weight = 0
    this.levels.forEach((c, i) => {
      if (!c) return
      if (out) { c.globalAlpha = weight / (weight + 2 ** i); c.drawImage(out.canvas, 0, 0); out.canvas.width = 0 }
      weight += 2 ** i; out = c
    })
    for (const c of this.spare) c.canvas.width = 0
    const last = out as Pen | null
    if (last) last.globalAlpha = 1
    return last ?? canvas(this.w, this.h)
  }
}

/** Drags a picture back over the way it came. Each round doubles how many copies are in it, so five rounds make 32. `bright` keeps the brightest of them instead of the average. */
function drag(c: Pen, extra: Pen, dx: number, dy: number, bright: boolean) {
  for (let part = 0.5; part > 0.03; part /= 2) {
    extra.drawImage(c.canvas, 0, 0)
    if (bright) c.globalCompositeOperation = 'lighten'
    else c.globalAlpha = 0.5
    c.drawImage(extra.canvas, -dx * part, -dy * part)
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1
  }
}

/** The room while the shutter was open, and in grey how it looked just before the flash. */
export type Trail = { room: Pen; before: Float32Array }

/** Keeps the shutter open for a moment. `crop` is how much of the zoom is done by cropping. */
export async function smear(video: HTMLVideoElement, crop: number): Promise<Trail> {
  const { videoWidth: vw, videoHeight: vh } = video, s = 960 / Math.max(vw, vh), w = Math.round(vw * s), h = Math.round(vh * s)
  const now = canvas(w, h), step = canvas(w, h), lamps = canvas(w, h), extra = canvas(w, h), all = new Average(w, h)
  const way = Math.random() < 0.5 ? -1 : 1, began = performance.now()
  let was: Float32Array | null = null
  for (let p = 0; p < 1;) {
    p = Math.min(1, (performance.now() - began) / SECONDS / 1000)
    now.drawImage(video, (vw - vw / crop) / 2, (vh - vh / crop) / 2, vw / crop, vh / crop, 0, 0, w, h)
    const is = grey(now.canvas, GW, GH), by = was ? moved(was, is) : { x: 0, y: 0 }, dx = (by.x * w * 1.1) / GW, dy = (by.y * h * 1.1) / GH
    was = is
    const turn = (way * (1 - p) * TWIST * Math.PI) / 180, a = Math.abs(turn), fill = Math.cos(a) + (Math.max(w, h) / Math.min(w, h)) * Math.sin(a)
    step.save()
    step.translate(w / 2, h / 2); step.rotate(turn); step.scale(fill, fill)
    step.drawImage(now.canvas, -w / 2, -h / 2)
    step.restore()
    // A dark room gives few pictures a second. Filling in the way back to the last one makes it one smear instead of many ghosts. A bit further than that, so the pieces overlap.
    now.drawImage(step.canvas, 0, 0)
    if (dx || dy) { drag(step, extra, dx, dy, false); drag(now, extra, dx, dy, true) }
    all.add(step.canvas)
    lamps.globalCompositeOperation = 'lighten'
    lamps.drawImage(now.canvas, 0, 0)
    await new Promise(r => setTimeout(r, 30))
  }
  // Lamps are far brighter than a picture can show, so their trails glow where the average would lose them.
  // Multiplied by itself twice, only what was really bright is left of the brightest copy, and that is added on top.
  // In daylight everything is bright and nothing should glow.
  const day = smooth(50, 105, was!.reduce((sum, v) => sum + v, 0) / was!.length)
  const out = all.done()
  out.globalAlpha = 0.25
  out.drawImage(lamps.canvas, 0, 0)
  lamps.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 2; i++) { extra.drawImage(lamps.canvas, 0, 0); lamps.drawImage(extra.canvas, 0, 0) }
  out.globalCompositeOperation = 'lighter'; out.globalAlpha = 0.8 * (1 - day)
  out.drawImage(lamps.canvas, 0, 0)
  out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1
  for (const c of [now, step, lamps, extra]) c.canvas.width = 0
  return { room: out, before: was! }
}

/**
 * Whether the light did anything at all, 0 to 1. It pulls the bright and the dark parts of a picture apart.
 * This only looks at how much of each brightness there is, so a picture that merely moved doesn't count.
 */
function worked(lit: Float32Array, before: Float32Array) {
  const [a, b] = [lit, before].map(g => [...g].sort((x, y) => x - y)), change = [0.1, 0.25, 0.5, 0.75, 0.9].map(p => { const i = Math.floor(p * a.length); return Math.log2((a[i] + 10) / (b[i] + 10)) })
  return smooth(0.3, 0.8, Math.max(...change) - Math.min(...change))
}

/** How much of each spot the flash froze, 0 to 1: where the light made it brighter than the rest. If it did nothing, the middle. */
function reached(lit: Float32Array, dark: Float32Array, w: number, h: number, sure: number) {
  const gain = lit.map((v, i) => Math.log2((v + 10) / (dark[i] + 10))), far = [...gain].sort((a, b) => a - b)[Math.floor(gain.length / 4)]
  let out = gain.map((g, i) => {
    const x = (i % w) - (w - 1) / 2, y = Math.floor(i / w) - (h - 1) / 2, middle = 1 - smooth(0.26, 0.6, Math.hypot(x, y) / Math.min(w, h))
    return sure * smooth(0.3, 0.95, g - far) + (1 - sure) * middle
  })
  for (let pass = 0; pass < 2; pass++) out = out.map((_, i) => {
    const x = i % w, y = Math.floor(i / w)
    let sum = 0, n = 0
    for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { sum += out[b * w + a]; n++ }
    return sum / n
  })
  return out
}

/** The smear with the flash picture frozen into it, the size of the flash picture. Uses both up. */
export async function freezeInto({ room, before }: Trail, sharp: ImageBitmap): Promise<ImageBitmap> {
  const { width: w, height: h } = sharp, wide = w > h, mw = wide ? 64 : 48, mh = wide ? 48 : 64
  const keep = reached(grey(sharp, mw, mh), grey(room.canvas, mw, mh), mw, mh, worked(grey(sharp, GW, GH), before)), mask = canvas(mw, mh), dots = mask.createImageData(mw, mh)
  keep.forEach((v, i) => { dots.data[i * 4 + 3] = v * 255 })
  mask.putImageData(dots, 0, 0)
  const top = canvas(w, h), out = canvas(w, h)
  top.imageSmoothingQuality = out.imageSmoothingQuality = 'high'
  top.drawImage(mask.canvas, 0, 0, w, h)
  top.globalCompositeOperation = 'source-in'
  top.drawImage(sharp, 0, 0)
  out.drawImage(room.canvas, 0, 0, w, h)
  out.fillStyle = 'rgba(0,0,0,.14)'; out.fillRect(0, 0, w, h) // the room a little darker than the people in it
  out.drawImage(top.canvas, 0, 0)
  sharp.close()
  const photo = await createImageBitmap(out.canvas)
  for (const c of [room, mask, top, out]) c.canvas.width = 0
  return photo
}
