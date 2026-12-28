import { canvas, turned, type Pen, type Sheet } from './canvas'
import type { Turn } from './develop'
import { getEngine } from './engine'
import { RECIPES, type Recipe } from './recipes'

/** The first half of a double exposure, untouched, waiting for the second. */
export type First = { frame: ImageBitmap; turn: Turn; /** Brightness in stops the engine still has to add */ ev: number }

/** Fills the canvas with a picture, turned about its middle. */
function cover(c: Pen, src: ImageBitmap | Sheet, turn = 0) {
  const { width: W, height: H } = c.canvas, side = turn % 180 !== 0
  const s = Math.max(W / (side ? src.height : src.width), H / (side ? src.width : src.height)), w = src.width * s, h = src.height * s
  turned(c, turn, () => c.drawImage(src, -w / 2, -h / 2, w, h))
}

/** Both pictures as one original, the way up of the second. The brightness of each is in it. */
export function combine(first: First, second: First): Pen {
  const { width, height } = second.frame, fit = Math.min(1, 1920 / Math.max(width, height)), w = Math.round(width * fit), h = Math.round(height * fit)
  const lit = ({ frame, turn, ev }: First) => {
    const c = canvas(w, h)
    cover(c, frame, turn - second.turn)
    if (Math.abs(ev) < 0.01) return c
    const engine = getEngine()
    engine.load(c.canvas)
    engine.draw(c, { ...RECIPES[0], width: 1440 }, w, h, { strength: 0, ev, ratio: Math.max(w, h) / Math.min(w, h) }) // no film yet, only the brightness
    return c
  }
  const out = lit(first), top = lit(second)
  // Just over half the light of each, added up like on film. That comes out flat, so then deepen it with itself.
  out.fillStyle = 'rgba(0,0,0,.45)'; out.fillRect(0, 0, w, h)
  out.globalCompositeOperation = 'lighter'; out.globalAlpha = 0.55
  out.drawImage(top.canvas, 0, 0)
  top.drawImage(out.canvas, 0, 0)
  out.globalCompositeOperation = 'overlay'; out.globalAlpha = 0.4
  out.drawImage(top.canvas, 0, 0)
  top.canvas.width = 0
  return out
}

type View = { r: Recipe; /** Size of the camera's own picture */ w: number; h: number; ratio: number; mirror: boolean; turn: Turn }
/** Shows the first picture through the live one, so the second can be lined up with it. Its film is only worked out again when something changed. */
export class Ghost {
  private sheet?: Pen
  private of?: View & { first: First }

  /** Call after drawing the live picture, and before loading the next. */
  over(screen: Pen, first: First, v: View) {
    const { width, height } = screen.canvas, now = { ...v, first }
    if (!this.sheet || !this.of || this.sheet.canvas.width !== width || this.sheet.canvas.height !== height || (Object.keys(now) as (keyof typeof now)[]).some(k => now[k] !== this.of![k])) {
      this.sheet ??= canvas(width, height)
      Object.assign(this.sheet.canvas, { width, height })
      const small = Math.min(1, 1280 / Math.max(v.w, v.h)), plain = canvas(Math.round(v.w * small), Math.round(v.h * small))
      cover(plain, first.frame, first.turn - v.turn)
      const engine = getEngine()
      engine.load(plain.canvas)
      engine.draw(this.sheet, v.r, v.w, v.h, { mirror: v.mirror, maxWidth: Math.min(960, width * 0.75), ratio: v.ratio, ev: first.ev })
      plain.canvas.width = 0
      this.of = now
    }
    screen.globalAlpha = 0.5 // half of each is close to the real thing, and quick
    screen.drawImage(this.sheet.canvas, 0, 0)
    screen.globalAlpha = 1
  }
}
