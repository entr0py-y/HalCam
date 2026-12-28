import { ios } from '../ios'
import { canvas, turned, type Pen, type Sheet } from './canvas'
import { toJpeg } from './encode'
import { getEngine, type Source } from './engine'
import { recipeOf } from './films'
import { border, camcorder, CAMCORDER, BORDER, ORANGE } from './frames'
import { qualityOf, tuned } from './recipes'
import { stampText } from '../settings'

/** Clockwise turn needed so the photo is upright. */
export type Turn = 0 | 90 | -90

/** Everything needed to make the photo again from its original. */
export type Look = { camera: string; strength: number; quality: number; date: number | null; turn: Turn; /** Long over short side, 4/3 if missing */ ratio?: number; /** Brightness in stops */ ev?: number; /** The original is four shots, made into a photobooth strip */ strip?: boolean; /** What is drawn on and around it, see frames.ts */ frame?: number }

/** Turn an original into a finished photo: recipe, real low-quality JPEG, enlarge. */
export async function develop(src: Source, w: number, h: number, look: Look) {
  if (look.strip) return developStrip(src, w, h, look)
  let c = await picture(src, w, h, look, qualityOf(look.quality).out)
  if ((look.frame ?? 0) & BORDER) c = border(c, { date: look.date, words: [recipeOf(look.camera).name, qualityOf(look.quality).name, (look.ratio ?? 4 / 3) > 1.5 ? '16:9' : '4:3'] })
  return toJpeg(c.canvas, 0.92)
}

/** `size` is the short side of the picture if it were 4:3. */
async function picture(src: Source, w: number, h: number, look: Look, size: number) {
  const r = tuned(recipeOf(look.camera), look.quality), wide = w > h, engine = getEngine(), ratio = look.ratio ?? 4 / 3
  const shape = (short: number) => { const long = Math.round((short * 4) / 3), other = Math.round(long / ratio); return wide ? [long, other] : [other, long] }
  const small = canvas(...(shape(r.width) as [number, number])), [W, H] = shape(size)
  engine.load(src)
  engine.draw(small, r, w, h, { strength: look.strength, ev: look.ev, ratio, stamp: look.date === null || look.frame ? null : stampLayer(wide, ratio, look.turn, new Date(look.date), r.width) })
  const crushed = await createImageBitmap(await toJpeg(small.canvas, r.jpeg))

  const out = look.turn ? canvas(H, W) : canvas(W, H)
  out.imageSmoothingQuality = 'high'
  turned(out, look.turn, () => out.drawImage(crushed, -W / 2, -H / 2, W, H))
  crushed.close()
  if ((look.frame ?? 0) & CAMCORDER) camcorder(out, out.canvas.width, out.canvas.height, { date: look.date, film: recipeOf(look.camera).name, quality: qualityOf(look.quality).name })
  return out
}

// ---- photobooth strips
export const SHOTS = 4
/** Adds one shot to the tall sheet that is a strip's original: the untouched 4:3 pictures, stacked. Pass null for the first one. */
export function addShot(sheet: Pen | null, i: number, src: ImageBitmap): Pen {
  const wide = src.width > src.height, W = wide ? 960 : 720, H = wide ? 720 : 960, s = Math.max(W / src.width, H / src.height)
  sheet ??= canvas(W, H * SHOTS)
  sheet.save()
  sheet.beginPath(); sheet.rect(0, i * H, W, H); sheet.clip()
  sheet.drawImage(src, (W - src.width * s) / 2, i * H + (H - src.height * s) / 2, src.width * s, src.height * s)
  sheet.restore()
  return sheet
}

/** Four pictures down a slip of paper, with the date under them instead of in them. */
async function developStrip(sheet: Source, w: number, h: number, look: Look) {
  const tall = h / SHOTS, edge = 44, gap = 24, foot = 118, dark = (look.frame ?? 0) & BORDER // the border turns the paper black
  let paper: Pen | undefined, W = 0, H = 0
  for (let i = 0; i < SHOTS; i++) {
    const one = canvas(w, tall)
    one.drawImage(sheet, 0, i * tall, w, tall, 0, 0, w, tall)
    const shot = await picture(one.canvas, w, tall, { ...look, date: null }, 630)
    one.canvas.width = 0
    if (!paper) {
      W = shot.canvas.width; H = shot.canvas.height
      paper = canvas(W + edge * 2, edge + SHOTS * (H + gap) - gap + foot)
      paper.fillStyle = dark ? '#070504' : '#f6f3ea'; paper.fillRect(0, 0, paper.canvas.width, paper.canvas.height)
    }
    paper.drawImage(shot.canvas, edge, edge + i * (H + gap))
    shot.canvas.width = 0
  }
  const line = paper!.canvas.height - foot / 2 + 4
  paper!.fillStyle = dark ? ORANGE : '#2b2623'; paper!.textBaseline = 'middle'
  paper!.font = "24px Michroma, sans-serif"; paper!.textAlign = 'right'; paper!.fillText('HalCam', edge + W, line)
  if (look.date !== null) { paper!.font = "46px DotGothic16, monospace"; paper!.textAlign = 'left'; paper!.fillText(stampText(look.date), edge, line) }
  return toJpeg(paper!.canvas, 0.92)
}

/** Any picture trimmed to 4:3 (or 3:4 if tall), kept to redo the look later. */
export async function toOriginal(src: ImageBitmap | Sheet): Promise<Blob> {
  const wide = src.width > src.height, long = Math.max(src.width, src.height), short = Math.min(src.width, src.height)
  const s = Math.round(Math.min(1440, short, long * 0.75) / 3) * 3, W = wide ? (s * 4) / 3 : s, H = wide ? s : (s * 4) / 3, out = canvas(W, H)
  const scale = Math.max(W / src.width, H / src.height), w = src.width * scale, h = src.height * scale
  out.drawImage(src, (W - w) / 2, (H - h) / 2, w, h)
  return toJpeg(out.canvas, 0.93)
}

/** Small square picture for the roll. Of a strip, the top of it. */
export async function thumbnail(src: ImageBitmap | Sheet, turn: Turn = 0) {
  const c = canvas(240, 240), s = 240 / Math.min(src.width, src.height)
  turned(c, turn, () => c.drawImage(src, (-src.width * s) / 2, src.height > src.width * 2 ? -120 : (-src.height * s) / 2, src.width * s, src.height * s))
  return toJpeg(c.canvas, 0.75)
}

/** The date on a clear layer the shape of the picture, turned to suit a sideways shot. The engine burns it into the picture. */
export function stampLayer(wide: boolean, ratio: number, turn: Turn, date: Date, sensorWidth: number) {
  const other = Math.round(1280 / ratio), w = wide ? 1280 : other, h = wide ? other : 1280, upright = turn ? canvas(h, w) : canvas(w, h), out = canvas(w, h)
  stamp(upright, date, sensorWidth)
  turned(out, -turn, () => out.drawImage(upright.canvas, -upright.canvas.width / 2, -upright.canvas.height / 2))
  return out.canvas
}

const SEGMENTS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }

function stamp(c: Pen, d: Date, sensorWidth: number) {
  const day = (n: number) => String(n).padStart(2, ' ') // date backs left the zero off
  const text = `'${String(d.getFullYear() % 100).padStart(2, '0')} ${day(d.getMonth() + 1)} ${day(d.getDate())}`
  // Small, but never fewer than about 11 sensor pixels tall, or a VGA phone could not show it.
  const h = Math.min(86, Math.max(36, (11 * 960) / sensorWidth)), w = h * 0.5, t = h * 0.135, step = w + h * 0.27, edge = 62
  const gap = (ch: string, i: number) => (ch === ' ' && text[i - 1] !== ' ' ? step * 0.75 : step)
  let x = c.canvas.width - edge - [...text].reduce((s, ch, i) => s + gap(ch, i), 0)
  const y = c.canvas.height - edge - h, path = new Path2D()
  // One lit segment: a bar with pointed ends and a hairline gap at the joints.
  const bar = (x1: number, y1: number, x2: number, y2: number) => {
    const n = t / 2, g = t * 0.16, flat = y1 === y2
    const p = flat
      ? [[x1 + g, y1], [x1 + g + n, y1 - n], [x2 - g - n, y1 - n], [x2 - g, y1], [x2 - g - n, y1 + n], [x1 + g + n, y1 + n]]
      : [[x1, y1 + g], [x1 + n, y1 + g + n], [x1 + n, y2 - g - n], [x1, y2 - g], [x1 - n, y2 - g - n], [x1 - n, y1 + g + n]]
    p.forEach(([px, py], i) => (i ? path.lineTo(px, py) : path.moveTo(px, py)))
    path.closePath()
  }
  ;[...text].forEach((ch, i) => {
    const m = y + h / 2, b = y + h, r = x + w
    if (ch === "'") bar(r, y - t * 0.3, r, y + h * 0.36)
    const seg: Record<string, [number, number, number, number]> = { a: [x, y, r, y], g: [x, m, r, m], d: [x, b, r, b], f: [x, y, x, m], b: [r, y, r, m], e: [x, m, x, b], c: [r, m, r, b] }
    for (const s of SEGMENTS[ch] ?? '') bar(...seg[s])
    x += gap(ch, i)
  })
  c.save()
  // light spreading in the film: a faint red halo, then a soft-edged core that is not evenly bright
  const core = c.createLinearGradient(0, y, c.canvas.width * 0.04, y + h)
  core.addColorStop(0, '#fb7c1e'); core.addColorStop(0.5, '#ff8d2c'); core.addColorStop(1, '#f26a16')
  if (ios) {
    // Safari can't blur what it draws, only shadows. So draw off the edge and keep just the shadow.
    const glow = (blur: number, colour: string) => { c.shadowBlur = blur * 2; c.shadowColor = colour; c.shadowOffsetX = 4000; c.save(); c.translate(-4000, 0); c.fill(path); c.restore() }
    glow(h * 0.028, '#ff8d2c')
    c.shadowColor = 'transparent'; c.globalCompositeOperation = 'source-atop'; c.fillStyle = core; c.fillRect(0, 0, c.canvas.width, c.canvas.height)
    c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#000'
    glow(h * 0.16, 'rgba(224, 58, 12, .5)')
  } else {
    c.filter = `blur(${h * 0.16}px)`; c.fillStyle = 'rgba(224, 58, 12, .5)'; c.fill(path)
    c.filter = `blur(${h * 0.028}px)`; c.fillStyle = core; c.fill(path)
  }
  c.restore()
}
